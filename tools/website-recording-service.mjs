import { randomUUID } from "node:crypto";
import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import {
  RecordingStore,
  TERMINAL,
  captureParameters,
  normalizeProductUrl,
  recordingCacheKey,
  publicAsset,
  validId,
  fault,
} from "./website-recording-store.mjs";

const json = (res, status, data) => {
  res.writeHead(status, {
    "content-type": "application/json; charset=utf-8",
    "cache-control": "no-store",
  });
  res.end(JSON.stringify(data));
};
const readBody = async (req) => {
  let size = 0;
  const chunks = [];
  for await (const chunk of req) {
    size += chunk.length;
    if (size > 2 * 1024 * 1024) throw fault("TOO_LARGE", "请求过大", 413);
    chunks.push(chunk);
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString() || "{}");
  } catch {
    throw fault("INVALID_JSON", "请求格式无效");
  }
};
const errorView = (error) => ({
  code: error.code || "CAPTURE_FAILED",
  message: error.code ? error.message : "录制失败，请重试或使用截图",
});
export const jobView = (job) => ({
  ...job,
  status: job.items.every((i) => TERMINAL.has(i.status))
    ? "completed"
    : "running",
});

export async function remoteCapabilities(env = process.env) {
  if (!env.WEBSITE_RECORDING_RUNNER_URL || !env.WEBSITE_RECORDING_RUNNER_TOKEN)
    return { enabled: false, reason: "未配置隔离录制服务，仍可使用截图" };
  try {
    const response = await fetch(
      new URL("/health", env.WEBSITE_RECORDING_RUNNER_URL),
      {
        headers: {
          authorization: `Bearer ${env.WEBSITE_RECORDING_RUNNER_TOKEN}`,
        },
        signal: AbortSignal.timeout(3000),
      },
    );
    const health = await response.json();
    const runnerUrl = new URL(env.WEBSITE_RECORDING_RUNNER_URL);
    const local =
      env.WEBSITE_RECORDING_LOCAL === "1" &&
      runnerUrl.protocol === "http:" &&
      runnerUrl.hostname === "127.0.0.1" &&
      health.isolation === "local-process-v1";
    return response.ok &&
      health.enabled &&
      (health.isolation === "container-v1" || local)
      ? { enabled: true }
      : { enabled: false, reason: health.reason || "隔离录制服务未就绪" };
  } catch {
    return { enabled: false, reason: "隔离录制服务不可用，仍可使用截图" };
  }
}
export async function remoteCapture(
  item,
  { signal, onPhase },
  env = process.env,
) {
  const response = await fetch(
    new URL("/capture", env.WEBSITE_RECORDING_RUNNER_URL),
    {
      method: "POST",
      headers: {
        "content-type": "application/json",
        authorization: `Bearer ${env.WEBSITE_RECORDING_RUNNER_TOKEN}`,
      },
      body: JSON.stringify({
        productUrl: item.productUrl,
        viewportPreset: item.viewportPreset,
        durationSeconds: item.durationSeconds,
      }),
      signal,
    },
  );
  if (!response.ok)
    throw fault("RUNNER_UNAVAILABLE", "隔离录制服务不可用", 503);
  let pending = "",
    total = 0,
    result;
  const decoder = new TextDecoder();
  for await (const chunk of response.body) {
    total += chunk.length;
    if (total > 74 * 1024 * 1024)
      throw fault("CAPTURE_TOO_LARGE", "录屏服务返回内容过大", 502);
    pending += decoder.decode(chunk, { stream: true });
    let index;
    while ((index = pending.indexOf("\n")) >= 0) {
      const line = pending.slice(0, index);
      pending = pending.slice(index + 1);
      if (!line) continue;
      const event = JSON.parse(line);
      if (event.phase) await onPhase(event.phase);
      if (event.error) throw fault(event.error.code, event.error.message, 502);
      if (event.result) result = event.result;
    }
  }
  if (!result)
    throw fault("INVALID_CAPTURE", "隔离录制服务未返回完整成品", 502);
  return result;
}

export class WebsiteRecordingService {
  constructor(root, options = {}) {
    this.store = options.store || new RecordingStore(root, options);
    this.capture = options.capture || remoteCapture;
    this.capabilities = options.capabilities || remoteCapabilities;
    const concurrency = Number(
      options.concurrency || process.env.WEBSITE_RECORDING_CONCURRENCY || 1,
    );
    this.concurrency = Number.isFinite(concurrency)
      ? Math.max(1, Math.min(2, concurrency))
      : 1;
    this.active = new Set();
    this.work = new Map();
    this.queue = [];
    this.running = 0;
    this.closed = false;
    this.operation = Promise.resolve();
    this.queueTimeoutMs = options.queueTimeoutMs ?? 300000;
    this.executionTimeoutMs = options.executionTimeoutMs ?? 90000;
  }
  async init() {
    await this.store.load();
    for (const job of this.store.jobs.values())
      for (const item of job.items)
        if (item.status === "queued") this.attach(job, item);
    this.cleanup = setInterval(
      () => this.exclusive(() => this.store.sweep()).catch(() => {}),
      60000,
    );
    this.cleanup.unref();
    this.pump();
    return this;
  }
  exclusive(action) {
    const result = this.operation.then(action);
    this.operation = result.catch(() => {});
    return result;
  }
  async create(input) {
    if (!(await this.capabilities()).enabled)
      throw fault("RECORDING_DISABLED", "隔离录制服务未就绪，请使用截图", 503);
    const opts = captureParameters(input);
    if (
      typeof input.issueId !== "string" ||
      !/^[a-zA-Z0-9_:-]{1,128}$/.test(input.issueId) ||
      !Array.isArray(input.items) ||
      input.items.length < 1 ||
      input.items.length > 20
    )
      throw fault("INVALID_JOB", "每批须包含 1–20 个有效案例与期刊 ID");
    const items = input.items.map((item) => {
      if (
        !validId(item.caseId) ||
        typeof item.sourceRevision !== "string" ||
        item.sourceRevision.length < 1 ||
        item.sourceRevision.length > 256 ||
        !Number.isSafeInteger(item.generation ?? 0) ||
        (item.generation ?? 0) < 0
      )
        throw fault("INVALID_CASE", "案例身份或版本无效");
      const productUrl = normalizeProductUrl(item.productUrl);
      return {
        taskId: randomUUID(),
        caseId: item.caseId,
        sourceRevision: item.sourceRevision,
        productUrl,
        generation: item.generation ?? 0,
        ...opts,
        cacheKey: recordingCacheKey(productUrl, opts),
        status: "queued",
        queuedAt: Date.now(),
        force: input.force === true,
      };
    });
    const job = {
      jobId: randomUUID(),
      issueId: input.issueId,
      createdAt: new Date().toISOString(),
      items,
    };
    await this.exclusive(async () => {
      for (const item of items) {
        if (!item.force) {
          const cached = await this.store.cache(item.cacheKey);
          if (cached) {
            item.status = "ready";
            item.asset = publicAsset(cached);
          }
        }
        if (item.status === "queued") this.attach(job, item);
      }
      await this.store.saveJob(job);
    });
    this.pump();
    return jobView(job);
  }
  attach(job, item) {
    // Forced rerecording shares another simultaneous forced request, never a previous ordinary capture.
    const key = `${item.cacheKey}:${item.force ? "force" : "normal"}`;
    let work = this.work.get(key);
    if (work?.controller.signal.aborted) {
      this.work.delete(key);
      work = null;
    }
    if (!work) {
      work = { key, item, subscribers: [], controller: new AbortController() };
      this.work.set(key, work);
      this.queue.push(work);
      const remaining = Math.max(
        1,
        this.queueTimeoutMs - (Date.now() - item.queuedAt),
      );
      work.queueTimer = setTimeout(
        () =>
          this.exclusive(async () => {
            if (work.phase) return;
            for (const { job, item: queued } of work.subscribers)
              if (queued.status === "queued") {
                queued.status = "failed";
                queued.error = {
                  code: "QUEUE_TIMEOUT",
                  message: "录制排队超时，请重试",
                };
                await this.store.saveJob(job);
              }
            work.controller.abort(fault("QUEUE_TIMEOUT", "录制排队超时"));
            if (this.work.get(key) === work) this.work.delete(key);
          }).catch(() => {}),
        remaining,
      );
      work.queueTimer.unref();
    }
    work.subscribers.push({ job, item });
    if (work.phase) item.status = work.phase;
  }
  pump() {
    if (this.closed) return;
    while (this.running < this.concurrency && this.queue.length) {
      const work = this.queue.shift();
      if (work.controller.signal.aborted) {
        if (this.work.get(work.key) === work) this.work.delete(work.key);
        continue;
      }
      this.running++;
      const pending = this.run(work)
        .catch(() => {})
        .finally(() => {
          this.active.delete(pending);
          this.running--;
          if (this.work.get(work.key) === work) this.work.delete(work.key);
          this.pump();
        });
      this.active.add(pending);
    }
  }
  async phase(work, phase) {
    if (!["preparing", "recording", "transcoding"].includes(phase)) return;
    work.phase = phase;
    await this.exclusive(async () => {
      for (const { job, item } of work.subscribers)
        if (!TERMINAL.has(item.status)) {
          item.status = phase;
          await this.store.saveJob(job);
        }
    });
  }
  async run(work) {
    let timeout;
    try {
      if (Date.now() - work.item.queuedAt > this.queueTimeoutMs)
        throw fault("QUEUE_TIMEOUT", "录制排队超时，请重试");
      if (work.controller.signal.aborted) return;
      clearTimeout(work.queueTimer);
      await this.phase(work, "preparing");
      timeout = setTimeout(
        () =>
          work.controller.abort(fault("CAPTURE_TIMEOUT", "录制超时，请重试")),
        this.executionTimeoutMs,
      );
      timeout.unref();
      const result = await this.capture(work.item, {
        signal: work.controller.signal,
        onPhase: (phase) => this.phase(work, phase),
      });
      if (work.controller.signal.aborted) throw work.controller.signal.reason;
      await this.exclusive(async () => {
        const subscribers = work.subscribers.filter(
          ({ item }) => !TERMINAL.has(item.status),
        );
        if (!subscribers.length) return;
        const asset = await this.store.publish(result, work.item);
        // Keep freshly returned media alive while clients decide whether to select it.
        await this.store.pin(`preview:${asset.assetId}`, [asset], 120000);
        for (const { job, item } of subscribers) {
          item.status = "ready";
          item.asset = publicAsset(asset);
          await this.store.saveJob(job);
        }
      });
    } catch (error) {
      await this.exclusive(async () => {
        for (const { job, item } of work.subscribers)
          if (!TERMINAL.has(item.status)) {
            item.status =
              error?.code === "INTERRUPTED"
                ? "interrupted"
                : work.controller.signal.aborted &&
                    error?.code !== "CAPTURE_TIMEOUT"
                  ? "cancelled"
                  : "failed";
            item.error = errorView(error);
            await this.store.saveJob(job);
          }
      });
    } finally {
      clearTimeout(timeout);
    }
  }
  async cancel(id) {
    return this.exclusive(async () => {
      const job = this.store.jobs.get(id);
      if (!job) throw fault("NOT_FOUND", "录制任务不存在", 404);
      for (const item of job.items)
        if (!TERMINAL.has(item.status)) item.status = "cancelled";
      for (const work of this.work.values())
        if (work.subscribers.every(({ item }) => TERMINAL.has(item.status)))
          work.controller.abort(fault("CANCELLED", "录制已取消"));
      await this.store.saveJob(job);
      return jobView(job);
    });
  }
  async close() {
    this.closed = true;
    clearInterval(this.cleanup);
    for (const work of this.work.values()) {
      clearTimeout(work.queueTimer);
      work.controller.abort(fault("INTERRUPTED", "录制服务已停止"));
    }
    await Promise.allSettled([...this.active]);
    await this.operation;
  }
  async prepareProps(
    props,
    { render = false, owner = `render:${randomUUID()}` } = {},
  ) {
    const selected = (props.cases || []).filter(
      (item) => item.visualMode === "recording",
    );
    for (const item of selected) {
      if (!item.recording)
        throw fault(
          "ASSET_UNAVAILABLE",
          "已选录屏的素材引用缺失，请重新选择",
          409,
        );
      // pin() below performs the full integrity check while holding the store lock.
      const asset = await this.store.resolve(item.recording);
      if (normalizeProductUrl(item.productUrl) !== asset.sourceUrl)
        throw fault(
          "ASSET_CASE_MISMATCH",
          "录屏不属于当前产品网址，请重新选择",
          409,
        );
    }
    const assets = await this.exclusive(() =>
      this.store.pin(
        owner,
        selected.map((item) => item.recording),
        120000,
      ),
    );
    const byId = new Map(assets.map((asset) => [asset.assetId, asset]));
    // Long renders renew their lease. A crashed process cannot leave an immortal pin.
    const renewal = render
      ? setInterval(
          () =>
            this.exclusive(() =>
              this.store.pin(
                owner,
                selected.map((item) => item.recording),
                120000,
              ),
            ).catch(() => {}),
          30000,
        )
      : null;
    renewal?.unref();
    return {
      props: {
        ...props,
        cases: (props.cases || []).map((item) =>
          item.visualMode === "recording"
            ? {
                ...item,
                recording: {
                  ...byId.get(item.recording.assetId),
                  src: render
                    ? byId.get(item.recording.assetId).renderSrc
                    : byId.get(item.recording.assetId).src,
                  poster: render
                    ? byId.get(item.recording.assetId).renderPoster
                    : byId.get(item.recording.assetId).poster,
                },
              }
            : item,
        ),
      },
      release: () => {
        clearInterval(renewal);
        return this.exclusive(() => this.store.unpin(owner));
      },
    };
  }
  async serveAsset(req, res, id, file) {
    const known = this.store.assets.get(id);
    if (!known) throw fault("NOT_FOUND", "素材不存在", 404);
    await this.store.resolve(known);
    const full = this.store.assetPath(id, file),
      info = await stat(full);
    const headers = {
      "content-type": file === "clip.mp4" ? "video/mp4" : "image/jpeg",
      "accept-ranges": "bytes",
      "cache-control": "public, max-age=31536000, immutable",
      "x-content-type-options": "nosniff",
    };
    let start = 0,
      end = info.size - 1,
      status = 200;
    if (req.headers.range) {
      const match = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range);
      if (!match || (!match[1] && !match[2])) {
        res.writeHead(416, { "content-range": `bytes */${info.size}` });
        res.end();
        return;
      }
      if (!match[1]) start = Math.max(0, info.size - Number(match[2]));
      else start = Number(match[1]);
      if (match[1] && match[2]) end = Math.min(end, Number(match[2]));
      if (
        !Number.isSafeInteger(start) ||
        !Number.isSafeInteger(end) ||
        start > end ||
        start >= info.size
      ) {
        res.writeHead(416, { "content-range": `bytes */${info.size}` });
        res.end();
        return;
      }
      status = 206;
      headers["content-range"] = `bytes ${start}-${end}/${info.size}`;
    }
    headers["content-length"] = String(end - start + 1);
    res.writeHead(status, headers);
    if (req.method === "HEAD") res.end();
    else {
      const stream = createReadStream(full, { start, end });
      stream.on("error", () => res.destroy());
      res.on("close", () => stream.destroy());
      stream.pipe(res);
    }
  }
  async handle(req, res, url) {
    if (!url.pathname.startsWith("/api/website-recording/")) return false;
    try {
      const route = url.pathname.slice("/api/website-recording/".length);
      if (route === "capabilities" && req.method === "GET")
        json(res, 200, await this.capabilities());
      else if (route === "jobs" && req.method === "POST")
        json(res, 202, await this.create(await readBody(req)));
      else if (/^jobs\/[a-zA-Z0-9_-]+$/.test(route) && req.method === "GET") {
        const job = this.store.jobs.get(route.split("/")[1]);
        if (!job) throw fault("NOT_FOUND", "录制任务不存在", 404);
        json(res, 200, jobView(job));
      } else if (
        /^jobs\/[a-zA-Z0-9_-]+\/cancel$/.test(route) &&
        req.method === "POST"
      )
        json(res, 200, await this.cancel(route.split("/")[1]));
      else if (
        /^(projects|leases)\/[a-zA-Z0-9_-]+$/.test(route) &&
        ["PUT", "POST", "DELETE"].includes(req.method)
      ) {
        const [kind, id] = route.split("/");
        const owner = `${kind === "projects" ? "project" : "preview"}:${id}`;
        if (req.method === "DELETE") {
          await this.exclusive(() => this.store.unpin(owner));
          json(res, 200, { ok: true });
        } else {
          const body = await readBody(req);
          if (!Array.isArray(body.assets) || body.assets.length > 100)
            throw fault("INVALID_PIN", "素材引用无效");
          const assets = await this.exclusive(() =>
            this.store.pin(
              owner,
              body.assets,
              kind === "projects" ? null : 120000,
            ),
          );
          json(res, 200, { assets });
        }
      } else if (
        /^assets\/[a-zA-Z0-9_-]+\/(clip\.mp4|poster\.jpg)$/.test(route) &&
        ["GET", "HEAD"].includes(req.method)
      ) {
        const [, id, file] = route.split("/");
        await this.serveAsset(req, res, id, file);
      } else
        json(res, 404, { error: { code: "NOT_FOUND", message: "接口不存在" } });
    } catch (error) {
      if (!res.headersSent)
        json(res, error.status || 500, { error: errorView(error) });
      else res.destroy();
    }
    return true;
  }
}
export const createWebsiteRecordingService = async (root, options) =>
  new WebsiteRecordingService(root, options).init();
