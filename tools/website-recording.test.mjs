import { runCommand } from "./website-recording-capture.mjs";
import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import { createServer } from "node:http";
import {
  RecordingStore,
  recordingCacheKey,
  normalizeProductUrl,
  VIEWPORTS,
} from "./website-recording-store.mjs";
import { createWebsiteRecordingService } from "./website-recording-service.mjs";
import {
  isolationHealth,
  createRecordingRunner,
} from "./website-recording-runner.mjs";

const tick = () => new Promise((resolve) => setTimeout(resolve, 5));
const wait = async (check) => {
  for (let n = 0; n < 200; n++) {
    if (check()) return;
    await tick();
  }
  assert.fail("task did not settle");
};
const captureResult = (item) => ({
  videoBase64: Buffer.from("fixture-video").toString("base64"),
  posterBase64: Buffer.from("fixture-poster").toString("base64"),
  metadata: {
    ...VIEWPORTS[item.viewportPreset],
    durationMs: item.durationSeconds * 1000,
    fps: 30,
    codec: "h264",
    muted: true,
  },
});
const jobInput = (url = "https://example.com/", options = {}) => ({
  issueId: "zh:156",
  items: [{ caseId: "case-1", sourceRevision: "source-1", productUrl: url }],
  ...options,
});
const fixture = async (options = {}) => {
  const root = await mkdtemp(path.join(os.tmpdir(), "recording-service-test-"));
  const service = await createWebsiteRecordingService(root, {
    capabilities: async () => ({ enabled: true }),
    capture: async (item) => captureResult(item),
    ...options,
  });
  return {
    root,
    service,
    close: async () => {
      await service.close();
      await tick();
      await rm(root, { recursive: true, force: true });
    },
  };
};

test("stable cache keys normalize URL fragments without inserting current time", () => {
  assert.equal(
    normalizeProductUrl("https://EXAMPLE.com:443/product?q=1#feature"),
    "https://example.com/product?q=1",
  );
  assert.equal(
    recordingCacheKey("https://example.com/#a", {}),
    recordingCacheKey("https://example.com/#b", {}),
  );
  assert.notEqual(
    recordingCacheKey("https://example.com/", {}),
    recordingCacheKey("https://example.com/", { viewportPreset: "mobile" }),
  );
  for (const url of [
    "file:///etc/passwd",
    "https://user:pass@example.com",
    "http://example.com:8080/",
    " https://example.com",
    "https://example.com\n",
  ])
    assert.throws(() => normalizeProductUrl(url));
});

test("deduplicated subscribers cancel independently, then reuse immutable cache and force a revision", async () => {
  let count = 0,
    release;
  const blocked = new Promise((resolve) => {
    release = resolve;
  });
  const f = await fixture({
    capture: async (item) => {
      count++;
      await blocked;
      return captureResult(item);
    },
  });
  try {
    const first = await f.service.create(jobInput());
    const second = await f.service.create(jobInput());
    await wait(() => count === 1);
    await f.service.cancel(first.jobId);
    release();
    await wait(() => second.items[0].status === "ready");
    assert.equal(first.items[0].status, "cancelled");
    assert.equal(count, 1);
    const cached = await f.service.create(jobInput());
    assert.equal(cached.items[0].asset.assetId, second.items[0].asset.assetId);
    assert.equal(count, 1);
    const forced = await f.service.create(jobInput(undefined, { force: true }));
    await wait(() => forced.items[0].status === "ready");
    assert.equal(count, 2);
    assert.notEqual(
      forced.items[0].asset.assetId,
      cached.items[0].asset.assetId,
    );
    assert.equal(forced.items[0].asset.revision, 2);
  } finally {
    release();
    await f.close();
  }
});

test("cancelled queued key can be recreated while an unrelated capture occupies the worker", async () => {
  let release;
  const blocker = new Promise((resolve) => {
    release = resolve;
  });
  const f = await fixture({
    capture: async (item) => {
      if (item.productUrl.includes("first")) await blocker;
      return captureResult(item);
    },
  });
  try {
    const first = await f.service.create(
      jobInput("https://first.example.com/"),
    );
    await wait(() => first.items[0].status === "preparing");
    const old = await f.service.create(jobInput("https://second.example.com/"));
    await f.service.cancel(old.jobId);
    const recreated = await f.service.create(
      jobInput("https://second.example.com/"),
    );
    release();
    await wait(() => recreated.items[0].status === "ready");
    assert.equal(old.items[0].status, "cancelled");
  } finally {
    release();
    await f.close();
  }
});

test("queue expiry is bounded while a different website is still recording", async () => {
  let release;
  const blocker = new Promise((resolve) => {
    release = resolve;
  });
  const f = await fixture({
    queueTimeoutMs: 30,
    capture: async (item) => {
      if (item.productUrl.includes("first")) await blocker;
      return captureResult(item);
    },
  });
  try {
    await f.service.create(jobInput("https://first.example.com/"));
    const queued = await f.service.create(
      jobInput("https://second.example.com/"),
    );
    await wait(() => queued.items[0].status === "failed");
    assert.equal(queued.items[0].error.code, "QUEUE_TIMEOUT");
  } finally {
    release();
    await f.close();
  }
});

test("asset pins survive TTL and corruption is rejected before rendering", async () => {
  let now = Date.now();
  const f = await fixture({ now: () => now, ttlMs: 1000 });
  try {
    const job = await f.service.create(jobInput());
    await wait(() => job.items[0].status === "ready");
    const asset = job.items[0].asset;
    await f.service.store.pin("project:test", [asset]);
    now += 300000;
    await f.service.store.sweep();
    assert.ok(await f.service.store.resolve(asset));
    assert.equal(
      await f.service.store.cache(job.items[0].cacheKey),
      null,
      "expired pinned asset is usable but not a fresh cache hit",
    );
    await writeFile(
      f.service.store.assetPath(asset.assetId, "clip.mp4"),
      "changed",
    );
    await assert.rejects(
      f.service.prepareProps(
        {
          cases: [
            {
              productUrl: "https://example.com/",
              visualMode: "recording",
              recording: asset,
            },
          ],
        },
        { render: true },
      ),
      /损坏/,
    );
    await f.service.store.unpin("project:test");
    await f.service.store.sweep();
    await assert.rejects(f.service.store.resolve(asset), /无效/);
  } finally {
    await f.close();
  }
});

test("prepareProps rejects missing/cross-product references and canonicalizes playback paths", async () => {
  const f = await fixture();
  try {
    const job = await f.service.create(jobInput());
    await wait(() => job.items[0].status === "ready");
    const recording = job.items[0].asset;
    await assert.rejects(
      f.service.prepareProps({ cases: [{ visualMode: "recording" }] }),
      /引用缺失/,
    );
    await assert.rejects(
      f.service.prepareProps({
        cases: [
          {
            productUrl: "https://other.example.com/",
            visualMode: "recording",
            recording,
          },
        ],
      }),
      /不属于/,
    );
    const prepared = await f.service.prepareProps(
      {
        cases: [
          {
            productUrl: "https://example.com/",
            visualMode: "recording",
            recording: {
              ...recording,
              src: "https://untrusted.example/video.mp4",
            },
          },
        ],
      },
      { render: true },
    );
    assert.equal(prepared.props.cases[0].recording.src, recording.renderSrc);
    await prepared.release();
  } finally {
    await f.close();
  }
});

test("restart interrupts active tasks but preserves queued work identity", async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), "recording-restart-"));
  try {
    const store = new RecordingStore(root);
    await store.load();
    await store.saveJob({
      jobId: "job",
      items: [
        { taskId: "active", status: "recording" },
        { taskId: "queued", status: "queued" },
      ],
    });
    const recovered = new RecordingStore(root);
    await recovered.load();
    assert.equal(recovered.jobs.get("job").items[0].status, "interrupted");
    assert.equal(recovered.jobs.get("job").items[1].status, "queued");
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("asset endpoint supports byte ranges and HEAD while rejecting traversal", async () => {
  const f = await fixture();
  const server = createServer((req, res) =>
    f.service.handle(req, res, new URL(req.url, "http://localhost")),
  );
  try {
    const job = await f.service.create(jobInput());
    await wait(() => job.items[0].status === "ready");
    await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
    const base = `http://127.0.0.1:${server.address().port}`;
    const response = await fetch(base + job.items[0].asset.src, {
      headers: { range: "bytes=2-5" },
    });
    assert.equal(response.status, 206);
    assert.equal(await response.text(), "xtur");
    assert.match(response.headers.get("content-range"), /^bytes 2-5/);
    const head = await fetch(base + job.items[0].asset.src, { method: "HEAD" });
    assert.equal(head.status, 200);
    assert.equal(await head.text(), "");
    assert.equal(head.headers.get("content-type"), "video/mp4");
    const invalid = await fetch(base + job.items[0].asset.src, {
      headers: { range: "bytes=999-" },
    });
    assert.equal(invalid.status, 416);
    assert.throws(() => f.service.store.assetPath("../outside", "clip.mp4"));
  } finally {
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
    await f.close();
  }
});

test("default capabilities fail closed without isolated runner configuration", async () => {
  const health = await isolationHealth({
    WEBSITE_RECORDING_ISOLATION: "container-v1",
    WEBSITE_RECORDING_PROXY: "http://172.30.0.2:3128",
    WEBSITE_RECORDING_RUNNER_TOKEN: "long-enough-token-for-test",
  });
  assert.equal(health.enabled, false);
  const server = createRecordingRunner({
    env: { WEBSITE_RECORDING_RUNNER_TOKEN: "secret" },
    health: async () => ({ enabled: false, reason: "isolation unavailable" }),
  });
  try {
    await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
    const base = `http://127.0.0.1:${server.address().port}`;
    assert.equal((await fetch(base + "/health")).status, 401);
    assert.equal(
      (
        await fetch(base + "/capture", {
          method: "POST",
          headers: { authorization: "Bearer secret" },
        })
      ).status,
      503,
    );
  } finally {
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
  }
});

test("malformed durations never publish a ready recording", async () => {
  const f = await fixture();
  try {
    for (const durationMs of [undefined, NaN, "16000", 0, -1, Infinity]) {
      const item = {
        productUrl: "https://example.com/",
        viewportPreset: "desktop",
        durationSeconds: 16,
        cacheKey: recordingCacheKey("https://example.com/", {}),
      };
      const result = captureResult(item);
      result.metadata.durationMs = durationMs;
      await assert.rejects(f.service.store.publish(result, item), /校验失败/);
    }
    assert.equal(f.service.store.assets.size, 0);
  } finally {
    await f.close();
  }
});

test("disk quota rejects new capture without deleting a selected recording", async () => {
  const f = await fixture();
  try {
    f.service.store.diskLimit = 50;
    const first = await f.service.create(jobInput());
    await wait(() => first.items[0].status === "ready");
    await f.service.store.pin("project:protected", [first.items[0].asset]);
    const second = await f.service.create(jobInput(undefined, { force: true }));
    await wait(() => second.items[0].status === "failed");
    assert.equal(second.items[0].error.code, "DISK_FULL");
    assert.ok(
      await f.service.store.resolve(first.items[0].asset, { integrity: true }),
    );
  } finally {
    await f.close();
  }
});

test("completed media commands release every timeout instead of leaving delayed callbacks", async () => {
  const schedule = globalThis.setTimeout;
  const clear = globalThis.clearTimeout;
  const pending = new Set();
  globalThis.setTimeout = (...args) => {
    const timer = schedule(...args);
    pending.add(timer);
    return timer;
  };
  globalThis.clearTimeout = (timer) => {
    pending.delete(timer);
    return clear(timer);
  };
  try {
    const output = await runCommand(
      process.execPath,
      ["-e", 'process.stdout.write("done")'],
      { timeoutMs: 1000 },
    );
    assert.equal(output.toString(), "done");
    assert.equal(
      pending.size,
      0,
      "successful command must clear all scheduled timeout callbacks",
    );
    await assert.rejects(
      runCommand(process.execPath, ["-e", "process.exit(1)"], {
        timeoutMs: 1000,
      }),
    );
    assert.equal(pending.size, 0, "failed command must also clear its timeout");
  } finally {
    globalThis.setTimeout = schedule;
    globalThis.clearTimeout = clear;
    for (const timer of pending) clear(timer);
  }
});
