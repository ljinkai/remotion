import { createServer } from "node:http";
import { readFile, stat } from "node:fs/promises";
import { timingSafeEqual } from "node:crypto";
import { pathToFileURL } from "node:url";
import {
  captureWebsite,
  captureDependencies,
} from "./website-recording-capture.mjs";
import {
  captureParameters,
  normalizeProductUrl,
  fault,
} from "./website-recording-store.mjs";

export async function isolationHealth(env = process.env) {
  try {
    if (
      env.WEBSITE_RECORDING_ISOLATION !== "container-v1" ||
      !/^http:\/\/(?:\d{1,3}\.){3}\d{1,3}:3128\/?$/.test(
        env.WEBSITE_RECORDING_PROXY || "",
      ) ||
      !env.WEBSITE_RECORDING_RUNNER_TOKEN ||
      env.WEBSITE_RECORDING_RUNNER_TOKEN.length < 24 ||
      !process.getuid ||
      process.getuid() === 0
    )
      throw new Error();
    const marker = await stat("/run/website-recording-isolation");
    if (
      marker.uid !== 0 ||
      (marker.mode & 0o777) !== 0o444 ||
      (await readFile("/run/website-recording-isolation", "utf8")).trim() !==
        "container-v1"
    )
      throw new Error();
    const status = await readFile("/proc/self/status", "utf8");
    if (!/^CapEff:\s+0+$/m.test(status)) throw new Error();
    const dependencies = await captureDependencies();
    if (!dependencies.enabled) return dependencies;
    return { enabled: true, isolation: "container-v1" };
  } catch {
    return { enabled: false, reason: "录制隔离或运行依赖未就绪" };
  }
}
export function createRecordingRunner({
  env = process.env,
  capture = captureWebsite,
  health = () => isolationHealth(env),
} = {}) {
  let active = 0;
  return createServer(async (req, res) => {
    const expected = Buffer.from(
        `Bearer ${env.WEBSITE_RECORDING_RUNNER_TOKEN || ""}`,
      ),
      given = Buffer.from(req.headers.authorization || "");
    if (
      !env.WEBSITE_RECORDING_RUNNER_TOKEN ||
      expected.length !== given.length ||
      !timingSafeEqual(expected, given)
    ) {
      res.writeHead(401);
      res.end();
      return;
    }
    const state = await health();
    if (req.url === "/health" && req.method === "GET") {
      res.writeHead(state.enabled ? 200 : 503, {
        "content-type": "application/json",
      });
      res.end(JSON.stringify(state));
      return;
    }
    if (req.url !== "/capture" || req.method !== "POST") {
      res.writeHead(404);
      res.end();
      return;
    }
    if (!state.enabled || active >= 2) {
      res.writeHead(503);
      res.end();
      return;
    }
    const controller = new AbortController();
    let timeout;
    const send = (event) => {
      if (!res.destroyed) res.write(`${JSON.stringify(event)}\n`);
    };
    try {
      let body = "";
      for await (const chunk of req) {
        body += chunk.toString();
        if (body.length > 8192) throw fault("TOO_LARGE", "请求过大");
      }
      const input = JSON.parse(body);
      const item = {
        ...captureParameters(input),
        productUrl: normalizeProductUrl(input.productUrl),
      };
      if (active >= 2) {
        res.writeHead(503);
        res.end();
        return;
      }
      active++;
      res.writeHead(200, {
        "content-type": "application/x-ndjson",
        "cache-control": "no-store",
      });
      res.flushHeaders();
      res.on("close", () => {
        if (!res.writableEnded)
          controller.abort(fault("CANCELLED", "录制连接已关闭"));
      });
      timeout = setTimeout(
        () => controller.abort(fault("CAPTURE_TIMEOUT", "录制超时")),
        90000,
      );
      timeout.unref();
      const result = await capture(item, {
        signal: controller.signal,
        onPhase: async (phase) => send({ phase }),
        proxy: env.WEBSITE_RECORDING_PROXY,
      });
      send({ result });
      res.end();
    } catch (error) {
      if (!res.headersSent)
        res.writeHead(400, { "content-type": "application/x-ndjson" });
      send({
        error: {
          code: error.code || "CAPTURE_FAILED",
          message: error.code ? error.message : "网站录制失败，请使用截图",
        },
      });
      res.end();
    } finally {
      clearTimeout(timeout);
      if (timeout) active--;
    }
  });
}
if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  createRecordingRunner().listen(
    Number(process.env.WEBSITE_RECORDING_RUNNER_PORT || 8091),
    "0.0.0.0",
  );
}
