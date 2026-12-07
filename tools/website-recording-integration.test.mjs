import assert from "node:assert/strict";
import http from "node:http";
import net from "node:net";
import test from "node:test";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import {
  createRecordingProxy,
  isPublicRecordingAddress,
} from "./website-recording-proxy.mjs";
import {
  createRecordingRunner,
  isolationHealth,
} from "./website-recording-runner.mjs";
import { remoteCapabilities } from "./website-recording-service.mjs";
import { captureWebsite, runCommand } from "./website-recording-capture.mjs";

const listen = (server) =>
  new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => resolve(server.address().port));
  });
const close = (server) =>
  new Promise((resolve) => {
    server.closeAllRecordingConnections?.();
    server.closeAllConnections?.();
    server.close(resolve);
  });
const through = (port, target) =>
  new Promise((resolve, reject) => {
    const req = http.get(
      { hostname: "127.0.0.1", port, path: target, agent: false },
      (res) => {
        let body = "";
        res.setEncoding("utf8");
        res.on("data", (chunk) => {
          body += chunk;
        });
        res.on("end", () =>
          resolve({ status: res.statusCode, headers: res.headers, body }),
        );
      },
    );
    req.setTimeout(2000, () =>
      req.destroy(new Error("Proxy response timeout")),
    );
    req.on("error", reject);
  });
const tunnel = (port, target) =>
  new Promise((resolve, reject) => {
    const client = net.connect({ host: "127.0.0.1", port }, () => {
      client.write(
        `CONNECT ${target} HTTP/1.1\r\nHost: ${target}\r\nConnection: close\r\n\r\n`,
      );
    });
    let response = "";
    client.setEncoding("utf8");
    client.on("data", (chunk) => {
      response += chunk;
    });
    client.on("end", () => resolve(response));
    client.on("error", reject);
    client.setTimeout(2000, () =>
      client.destroy(new Error("CONNECT response timeout")),
    );
  });

test("a completed media command leaves no delayed timeout that can crash the worker", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  t.after(() => t.mock.timers.reset());
  const output = await runCommand(process.execPath, [
    "-e",
    "process.stdout.write('done')",
  ]);
  assert.equal(output.toString(), "done");
  assert.doesNotThrow(() => t.mock.timers.tick(90000));
});

test("cancellation during browser or context startup closes late-created resources before navigation", async (t) => {
  for (const stage of ["browser", "context"]) {
    await t.test(stage, async () => {
      let release;
      let entered;
      const gate = new Promise((resolve) => {
        release = resolve;
      });
      const started = new Promise((resolve) => {
        entered = resolve;
      });
      let browserClosed = 0;
      let contextClosed = 0;
      let routed = 0;
      const context = {
        close: async () => {
          contextClosed += 1;
        },
        route: async () => {
          routed += 1;
        },
      };
      const browser = {
        close: async () => {
          browserClosed += 1;
        },
        newContext: async () => {
          if (stage === "context") {
            entered();
            await gate;
          }
          return context;
        },
      };
      const chromium = {
        executablePath: () => process.execPath,
        launch: async () => {
          if (stage === "browser") {
            entered();
            await gate;
          }
          return browser;
        },
      };
      const controller = new AbortController();
      const reason = Object.assign(
        new Error("Cancelled while startup was unresolved"),
        { code: "CANCELLED" },
      );
      const pending = captureWebsite(
        {
          productUrl: "https://fixture.example/",
          viewportPreset: "mobile",
          durationSeconds: 12,
        },
        { chromium, signal: controller.signal },
      );
      await started;
      controller.abort(reason);
      release();
      await assert.rejects(pending, (error) => error === reason);
      assert.ok(browserClosed >= 1);
      assert.equal(contextClosed, stage === "context" ? 1 : 0);
      assert.equal(routed, 0);
    });
  }
});

test("recording egress denies private, encoded and rebound targets before a real endpoint receives a connection", async (t) => {
  let forbiddenConnections = 0;
  const forbidden = http.createServer((_req, res) =>
    res.end("must never be reachable"),
  );
  forbidden.on("connection", () => {
    forbiddenConnections += 1;
  });
  const forbiddenPort = await listen(forbidden);
  t.after(() => close(forbidden));
  let connectorCalls = 0;
  const proxy = createRecordingProxy({
    lookup: async () => [{ address: "127.0.0.1", family: 4 }],
    // An unsafe gateway decision would connect to the observable forbidden endpoint.
    connect: () => {
      connectorCalls += 1;
      return net.connect({ host: "127.0.0.1", port: forbiddenPort });
    },
  });
  const port = await listen(proxy);
  t.after(() => close(proxy));
  for (const target of [
    "http://127.0.0.1/",
    "http://2130706433/",
    "http://0x7f000001/",
    "http://0177.0.0.1/",
    "http://[::1]/",
    "http://[::ffff:127.0.0.1]/",
    "http://169.254.169.254/latest/meta-data/",
    "http://10.0.0.1/",
    "http://192.168.1.1/",
    "http://172.16.0.1/",
    "http://private-via-dns.example/",
    "http://user:secret@public.example/",
    "http://public.example:8080/",
    "file:///etc/passwd",
  ])
    assert.equal((await through(port, target)).status, 403, target);
  for (const target of [
    "127.0.0.1:443",
    "[::1]:443",
    "[::ffff:127.0.0.1]:443",
    "private-via-dns.example:443",
    "public.example:22",
  ]) {
    assert.match(await tunnel(port, target), /^HTTP\/1\.1 403/, target);
  }
  assert.equal(connectorCalls, 0);
  assert.equal(forbiddenConnections, 0);
});

test("each redirect or subresource request resolves again and pins only a checked public IP", async (t) => {
  let forbiddenConnections = 0;
  const forbidden = http.createServer((_req, res) => res.end("forbidden"));
  forbidden.on("connection", () => {
    forbiddenConnections += 1;
  });
  const forbiddenPort = await listen(forbidden);
  t.after(() => close(forbidden));
  let sourceRequests = 0;
  const source = http.createServer((_req, res) => {
    sourceRequests += 1;
    res.writeHead(302, { location: "http://rebound.example/private" });
    res.end("redirect");
  });
  const sourcePort = await listen(source);
  t.after(() => close(source));
  let resolutions = 0;
  const connected = [];
  const proxy = createRecordingProxy({
    lookup: async () => [
      { address: ++resolutions === 1 ? "1.1.1.1" : "127.0.0.1", family: 4 },
    ],
    connect: (options) => {
      connected.push(options);
      return net.connect({
        host: "127.0.0.1",
        port: options.host === "1.1.1.1" ? sourcePort : forbiddenPort,
      });
    },
  });
  const port = await listen(proxy);
  t.after(() => close(proxy));
  const first = await through(port, "http://rebound.example/");
  assert.equal(first.status, 302);
  assert.equal((await through(port, first.headers.location)).status, 403);
  assert.equal(
    (await through(port, "http://rebound.example/iframe-or-fetch")).status,
    403,
  );
  assert.equal(sourceRequests, 1);
  assert.deepEqual(connected, [{ host: "1.1.1.1", port: 80, family: 4 }]);
  assert.equal(resolutions, 3);
  assert.equal(forbiddenConnections, 0);
});

test("mixed DNS answers cannot choose a public address while hiding a private address", async (t) => {
  let connected = false;
  const proxy = createRecordingProxy({
    lookup: async () => [
      { address: "1.1.1.1", family: 4 },
      { address: "fd00::1", family: 6 },
    ],
    connect: () => {
      connected = true;
      throw new Error("Must not connect");
    },
  });
  const port = await listen(proxy);
  t.after(() => close(proxy));
  assert.equal((await through(port, "http://mixed.example/")).status, 403);
  assert.equal(connected, false);
  for (const address of [
    "0.0.0.0",
    "100.64.0.1",
    "198.18.0.1",
    "224.0.0.1",
    "::",
    "fe80::1",
    "ff02::1",
    "2001:db8::1",
    "::ffff:8.8.8.8",
  ]) {
    assert.equal(isPublicRecordingAddress(address), false, address);
  }
});

test("runner fails closed without verified isolation and never invokes capture for an unavailable worker", async (t) => {
  assert.equal((await isolationHealth({})).enabled, false);
  assert.equal((await remoteCapabilities({})).enabled, false);
  const token = "controlled-fixture-token-at-least-24-chars";
  let captures = 0;
  const env = { WEBSITE_RECORDING_RUNNER_TOKEN: token };
  const runner = createRecordingRunner({
    env,
    health: async () => ({
      enabled: false,
      reason: "Isolation fixture intentionally unavailable",
    }),
    capture: async () => {
      captures += 1;
      throw new Error("Must never record without isolation");
    },
  });
  const port = await listen(runner);
  t.after(() => close(runner));
  const base = `http://127.0.0.1:${port}`;
  assert.equal((await fetch(`${base}/health`)).status, 401);
  assert.equal(
    (
      await fetch(`${base}/health`, {
        headers: { authorization: `Bearer ${token}` },
      })
    ).status,
    503,
  );
  assert.equal(
    (await remoteCapabilities({ ...env, WEBSITE_RECORDING_RUNNER_URL: base }))
      .enabled,
    false,
  );
  const response = await fetch(`${base}/capture`, {
    method: "POST",
    headers: {
      authorization: `Bearer ${token}`,
      "content-type": "application/json",
    },
    body: JSON.stringify({
      productUrl: "https://example.com/",
      durationSeconds: 12,
      viewportPreset: "mobile",
    }),
  });
  assert.equal(response.status, 503);
  assert.equal(captures, 0);
});

// Opt in when matching Playwright Chromium + FFmpeg are installed. This exercises
// real browser/video mechanics against fixture pages; it does not claim that the
// host test process has the production container's kernel egress confinement.
test(
  "real controlled website capture excludes loading/marker frames, scrolls and preserves exact media timing",
  {
    skip: process.env.WEBSITE_RECORDING_CAPTURE_TEST !== "1",
    timeout: 180000,
  },
  async (t) => {
    let forbiddenConnections = 0;
    const forbidden = http.createServer((_req, res) => res.end("forbidden"));
    forbidden.on("connection", () => {
      forbiddenConnections += 1;
    });
    const forbiddenPort = await listen(forbidden);
    t.after(() => close(forbidden));
    let upgrades = 0;
    const source = http.createServer((req, res) => {
      if (req.url === "/delayed.svg") {
        const timer = setTimeout(() => {
          res.writeHead(200, { "content-type": "image/svg+xml" });
          res.end(
            '<svg xmlns="http://www.w3.org/2000/svg" width="40" height="40"><rect width="40" height="40" fill="green"/></svg>',
          );
        }, 1500);
        res.on("close", () => clearTimeout(timer));
        return;
      }
      const short =
        new URL(req.url, "http://fixture.example").searchParams.get("short") ===
        "1";
      res.writeHead(200, { "content-type": "text/html" });
      res.end(`<!doctype html><html><head><title>Controlled product capture</title>
      <style>html{scroll-behavior:smooth}body{margin:0;font:24px sans-serif;background:#123456}header{height:180px;background:rgb(12,34,56);color:white;padding:20px;box-sizing:border-box}.card{height:${short ? 180 : 850}px;padding:20px;box-sizing:border-box}.card:nth-child(even){background:#64b564}.card:nth-child(odd){background:#5993c4}#loading{position:fixed;inset:0;z-index:999;background:red;color:white}</style></head>
      <body><div id="loading">LOADING FIXTURE DO NOT PUBLISH</div><header>Product website ready for demonstration</header>
      <img src="/delayed.svg" onload="document.getElementById('loading').remove()" alt="Ready image">
      <main>${Array.from({ length: short ? 1 : 6 }, (_, i) => `<section class="card">Product section ${i + 1}. Useful product information and examples.</section>`).join("")}</main>
      <script>fetch('http://private-fixture.example/secret').catch(()=>{});new WebSocket('ws://capture-fixture.example/socket');</script></body></html>`);
    });
    source.on("upgrade", (_req, socket) => {
      upgrades += 1;
      socket.destroy();
    });
    const sourcePort = await listen(source);
    t.after(() => close(source));
    const proxy = createRecordingProxy({
      lookup: async (hostname) => {
        if (hostname === "private-fixture.example")
          return [{ address: "127.0.0.1", family: 4 }];
        if (hostname === "capture-fixture.example")
          return [{ address: "1.1.1.1", family: 4 }];
        throw new Error(
          "External browser background traffic not part of fixture",
        );
      },
      connect: (options) =>
        net.connect({
          host: "127.0.0.1",
          port: options.host === "1.1.1.1" ? sourcePort : forbiddenPort,
        }),
    });
    const proxyPort = await listen(proxy);
    t.after(() => close(proxy));
    const dir = await mkdtemp(path.join(os.tmpdir(), "recording-capture-e2e-"));
    t.after(() => rm(dir, { recursive: true, force: true }));
    const durations = (
      process.env.WEBSITE_RECORDING_CAPTURE_DURATIONS || "12,16,20"
    )
      .split(",")
      .map(Number);
    const scenarios =
      process.env.WEBSITE_RECORDING_CAPTURE_SHORT_ONLY === "1"
        ? [{ durationSeconds: 12, short: true }]
        : [
            ...durations.map((durationSeconds) => ({
              durationSeconds,
              short: false,
            })),
            { durationSeconds: 12, short: true },
          ];
    for (const { durationSeconds, short } of scenarios) {
      await t.test(
        `${durationSeconds} second ${short ? "short static page" : "scrolling page"} capture`,
        async () => {
          const viewportPreset = durationSeconds === 16 ? "desktop" : "mobile";
          const dimensions =
            viewportPreset === "desktop"
              ? { width: 1440, height: 900 }
              : { width: 390, height: 844 };
          const phases = [];
          const result = await captureWebsite(
            {
              productUrl: `http://capture-fixture.example/${short ? "?short=1" : ""}`,
              viewportPreset,
              durationSeconds,
            },
            {
              proxy: `http://127.0.0.1:${proxyPort}`,
              signal: AbortSignal.timeout(75000),
              onPhase: async (phase) => phases.push(phase),
            },
          );
          const file = path.join(dir, `${durationSeconds}.mp4`);
          await writeFile(file, Buffer.from(result.videoBase64, "base64"));
          assert.deepEqual(phases, ["preparing", "recording", "transcoding"]);
          const probe = JSON.parse(
            (
              await runCommand("ffprobe", [
                "-v",
                "error",
                "-show_streams",
                "-show_format",
                "-of",
                "json",
                file,
              ])
            ).toString(),
          );
          const video = probe.streams.find(
            (stream) => stream.codec_type === "video",
          );
          assert.equal(video.codec_name, "h264");
          assert.equal(video.width, dimensions.width);
          assert.equal(video.height, dimensions.height);
          assert.equal(video.avg_frame_rate, "30/1");
          assert.equal(video.pix_fmt, "yuv420p");
          assert.equal(
            probe.streams.some((stream) => stream.codec_type === "audio"),
            false,
          );
          assert.ok(
            Math.abs(Number(probe.format.duration) - durationSeconds) <= 1 / 30,
          );
          const pixel = async (at) =>
            runCommand("ffmpeg", [
              "-v",
              "error",
              "-ss",
              String(at),
              "-i",
              file,
              "-frames:v",
              "1",
              "-vf",
              "crop=2:2:2:2,scale=1:1",
              "-f",
              "rawvideo",
              "-pix_fmt",
              "rgb24",
              "pipe:1",
            ]);
          const first = await pixel(0);
          assert.equal(first.length, 3);
          assert.ok(
            first[0] < 50 && first[1] < 70 && first[2] < 95,
            `First frame should be ready navy header, got ${[...first]}`,
          );
          const last = await pixel(durationSeconds - 1);
          if (short)
            assert.deepEqual(
              [...last],
              [...first],
              "Short pages should remain still when there is nowhere to scroll",
            );
          else
            assert.notDeepEqual(
              [...last],
              [...first],
              "Scrolling should reach another section",
            );
          if (process.env.WEBSITE_RECORDING_CAPTURE_OUTPUT) {
            const suffix = `${durationSeconds}${short ? "-short" : ""}`;
            await writeFile(
              `${process.env.WEBSITE_RECORDING_CAPTURE_OUTPUT}-${suffix}.mp4`,
              await readFile(file),
            );
            await writeFile(
              `${process.env.WEBSITE_RECORDING_CAPTURE_OUTPUT}-${suffix}.jpg`,
              Buffer.from(result.posterBase64, "base64"),
            );
          }
        },
      );
    }
    assert.equal(forbiddenConnections, 0);
    assert.equal(upgrades, 0);
  },
);
