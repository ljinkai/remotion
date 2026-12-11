import { createHash, randomUUID } from "node:crypto";
import {
  mkdir,
  readFile,
  writeFile,
  rename,
  readdir,
  rm,
  stat,
} from "node:fs/promises";
import path from "node:path";

export const RECORDER_VERSION = "website-v3-smooth-hidpi-playwright1.65.2";
export const VIEWPORTS = {
  desktop: { width: 1440, height: 900 },
  mobile: { width: 390, height: 844 },
};
export const TERMINAL = new Set([
  "ready",
  "failed",
  "cancelled",
  "interrupted",
]);
export const validId = (value) =>
  typeof value === "string" && /^[a-zA-Z0-9_-]{1,128}$/.test(value);
export const sha256 = (value) =>
  createHash("sha256").update(value).digest("hex");
export const fault = (code, message, status = 400) =>
  Object.assign(new Error(message), { code, status });
export function normalizeProductUrl(input) {
  if (
    typeof input !== "string" ||
    input.length > 4096 ||
    [...input].some(
      (char) => char.charCodeAt(0) <= 32 || char.charCodeAt(0) === 127,
    )
  )
    throw fault("INVALID_URL", "请填写有效的 HTTP(S) 产品网址");
  let url;
  try {
    url = new URL(input);
  } catch {
    throw fault("INVALID_URL", "产品网址无效");
  }
  if (
    !["http:", "https:"].includes(url.protocol) ||
    url.username ||
    url.password ||
    url.port ||
    !url.hostname.includes(".")
  )
    throw fault("INVALID_URL", "仅支持无账号凭据的公网 HTTP(S) 标准端口网址");
  url.hash = "";
  return url.href;
}
export function captureParameters(input = {}) {
  if (!input || typeof input !== "object" || Array.isArray(input))
    throw fault("INVALID_OPTIONS", "录制参数须为对象");
  const viewportPreset = input.viewportPreset ?? "desktop";
  const durationSeconds = input.durationSeconds ?? 16;
  if (
    !VIEWPORTS[viewportPreset] ||
    !Number.isInteger(durationSeconds) ||
    durationSeconds < 12 ||
    durationSeconds > 20
  )
    throw fault(
      "INVALID_OPTIONS",
      "录制时长须为 12–20 秒，视口须为 desktop 或 mobile",
    );
  return { viewportPreset, durationSeconds };
}
export const recordingCacheKey = (url, options) =>
  sha256(
    JSON.stringify({
      url: normalizeProductUrl(url),
      ...captureParameters(options),
      version: RECORDER_VERSION,
      scroll: "bounded-three-v1",
      encoding: "h264-30fps-v1",
    }),
  );
export const publicAsset = (asset) => {
  const safe = { ...asset };
  delete safe.videoHash;
  delete safe.posterHash;
  delete safe.cacheKey;
  return {
    ...safe,
    src: `/api/website-recording/assets/${asset.assetId}/clip.mp4`,
    poster: `/api/website-recording/assets/${asset.assetId}/poster.jpg`,
    renderSrc: `generated/website-recordings/${asset.assetId}/clip.mp4`,
    renderPoster: `generated/website-recordings/${asset.assetId}/poster.jpg`,
  };
};

export class RecordingStore {
  constructor(root, { now = Date.now, ttlMs = 7 * 86400000 } = {}) {
    this.root = root;
    this.now = now;
    this.ttlMs = ttlMs;
    this.dir = path.join(root, ".workbench/website-recordings");
    this.publicDir = path.join(root, "public/generated/website-recordings");
    this.jobs = new Map();
    this.assets = new Map();
    this.pins = new Map();
    this.writes = new Map();
    const configuredLimit = Number(
      process.env.WEBSITE_RECORDING_DISK_LIMIT_MB || 2048,
    );
    this.diskLimit =
      (Number.isFinite(configuredLimit)
        ? Math.max(64, configuredLimit)
        : 2048) *
      1024 *
      1024;
  }
  async atomic(file, data) {
    const text = JSON.stringify(data, null, 2);
    const operation = (this.writes.get(file) || Promise.resolve())
      .catch(() => {})
      .then(async () => {
        await mkdir(path.dirname(file), { recursive: true });
        const temp = `${file}.${randomUUID()}.tmp`;
        try {
          await writeFile(temp, text, { mode: 0o600 });
          await rename(temp, file);
        } finally {
          await rm(temp, { force: true });
        }
      });
    this.writes.set(file, operation);
    try {
      await operation;
    } finally {
      if (this.writes.get(file) === operation) this.writes.delete(file);
    }
  }
  async load() {
    for (const dir of [
      this.dir,
      this.publicDir,
      path.join(this.dir, "jobs"),
      path.join(this.dir, "assets"),
    ])
      await mkdir(dir, { recursive: true });
    for (const [kind, target] of [
      ["jobs", this.jobs],
      ["assets", this.assets],
    ]) {
      for (const name of await readdir(path.join(this.dir, kind))) {
        if (!name.endsWith(".json")) continue;
        try {
          const value = JSON.parse(
            await readFile(path.join(this.dir, kind, name), "utf8"),
          );
          if (
            kind === "jobs"
              ? validId(value.jobId) && Array.isArray(value.items)
              : validId(value.assetId) &&
                value.status === "ready" &&
                Number.isSafeInteger(value.revision)
          )
            target.set(kind === "jobs" ? value.jobId : value.assetId, value);
        } catch {
          /* Corrupt records never become ready assets. */
        }
      }
    }
    try {
      const entries = JSON.parse(
        await readFile(path.join(this.dir, "pins.json"), "utf8"),
      );
      this.pins = new Map(entries);
    } catch {
      /* First start. */
    }
    await rm(path.join(this.dir, "tmp"), { force: true, recursive: true });
    // Crash between public rename and manifest commit cannot leave public orphans.
    for (const name of await readdir(this.publicDir))
      if (validId(name) && !this.assets.has(name))
        await rm(path.join(this.publicDir, name), {
          force: true,
          recursive: true,
        });
    for (const job of this.jobs.values()) {
      for (const item of job.items)
        if (!TERMINAL.has(item.status) && item.status !== "queued") {
          item.status = "interrupted";
          item.error = {
            code: "INTERRUPTED",
            message: "录制进程已重启，请重试",
          };
        }
      await this.saveJob(job);
    }
  }
  async saveJob(job) {
    job.updatedAt = new Date(this.now()).toISOString();
    this.jobs.set(job.jobId, job);
    await this.atomic(path.join(this.dir, "jobs", `${job.jobId}.json`), job);
  }
  async saveAsset(asset) {
    await this.atomic(
      path.join(this.dir, "assets", `${asset.assetId}.json`),
      asset,
    );
    this.assets.set(asset.assetId, asset);
  }
  async resolve(ref, { integrity = false } = {}) {
    if (!ref || !validId(ref.assetId))
      throw fault("ASSET_UNAVAILABLE", "录屏素材不存在，请重录", 409);
    const asset = this.assets.get(ref.assetId);
    if (!asset || asset.status !== "ready" || asset.revision !== ref.revision)
      throw fault("ASSET_UNAVAILABLE", "录屏版本无效，请重新选择", 409);
    for (const [file, hash] of [
      ["clip.mp4", asset.videoHash],
      ["poster.jpg", asset.posterHash],
    ]) {
      let info;
      try {
        info = await stat(this.assetPath(asset.assetId, file));
      } catch {
        throw fault("ASSET_UNAVAILABLE", "录屏文件缺失，请重录", 409);
      }
      if (
        !info.isFile() ||
        !info.size ||
        (integrity &&
          sha256(await readFile(this.assetPath(asset.assetId, file))) !== hash)
      )
        throw fault("ASSET_UNAVAILABLE", "录屏文件损坏，请重录", 409);
    }
    return asset;
  }
  assetPath(id, file) {
    if (!validId(id) || !["clip.mp4", "poster.jpg"].includes(file))
      throw fault("INVALID_ASSET_PATH", "无效素材路径", 404);
    return path.join(this.publicDir, id, file);
  }
  async cache(key) {
    const candidates = [...this.assets.values()]
      .filter((a) => a.cacheKey === key && Date.parse(a.expiresAt) > this.now())
      .sort((a, b) => b.revision - a.revision);
    for (const asset of candidates) {
      try {
        return await this.resolve(asset, { integrity: true });
      } catch {
        /* Try an older intact revision. */
      }
    }
    return null;
  }
  async pin(owner, refs, ttlMs = null) {
    if (!validId(owner.replace(/^(project|preview|render):/, "")))
      throw fault("INVALID_PIN", "项目或租约 ID 无效");
    // Bound peak memory when a batch references many 50 MiB recordings.
    const assets = [];
    for (const ref of refs)
      assets.push(await this.resolve(ref, { integrity: true }));
    this.pins.set(owner, {
      assetIds: [...new Set(assets.map((asset) => asset.assetId))],
      expiresAt: ttlMs === null ? null : this.now() + ttlMs,
    });
    await this.atomic(path.join(this.dir, "pins.json"), [...this.pins]);
    return assets.map(publicAsset);
  }
  async unpin(owner) {
    this.pins.delete(owner);
    await this.atomic(path.join(this.dir, "pins.json"), [...this.pins]);
  }
  async sweep() {
    for (const [owner, pin] of this.pins)
      if (pin.expiresAt !== null && pin.expiresAt <= this.now())
        this.pins.delete(owner);
    const pinned = new Set(
      [...this.pins.values()].flatMap((pin) => pin.assetIds),
    );
    for (const asset of this.assets.values()) {
      if (Date.parse(asset.expiresAt) > this.now() || pinned.has(asset.assetId))
        continue;
      await rm(path.join(this.publicDir, asset.assetId), {
        recursive: true,
        force: true,
      });
      await rm(path.join(this.dir, "assets", `${asset.assetId}.json`), {
        force: true,
      });
      this.assets.delete(asset.assetId);
    }
    await this.atomic(path.join(this.dir, "pins.json"), [...this.pins]);
  }
  async publish(result, item) {
    const { viewportPreset, durationSeconds } = captureParameters(item);
    const viewport = VIEWPORTS[viewportPreset];
    const video = Buffer.from(result.videoBase64 || "", "base64"),
      poster = Buffer.from(result.posterBase64 || "", "base64");
    const meta = result.metadata;
    if (
      !meta ||
      meta.width !== viewport.width ||
      meta.height !== viewport.height ||
      !Number.isFinite(meta.durationMs) ||
      meta.durationMs <= 0 ||
      Math.abs(meta.durationMs - durationSeconds * 1000) > 1000 / 30 + 1 ||
      meta.fps !== 30 ||
      meta.codec !== "h264" ||
      meta.muted !== true ||
      !video.length ||
      video.length > 50 * 1024 * 1024 ||
      !poster.length ||
      poster.length > 2 * 1024 * 1024
    )
      throw fault("INVALID_CAPTURE", "录屏成品校验失败", 502);
    await this.sweep();
    let used = 0;
    for (const asset of this.assets.values())
      for (const file of ["clip.mp4", "poster.jpg"]) {
        try {
          used += (await stat(this.assetPath(asset.assetId, file))).size;
        } catch {
          /* Missing asset is handled by resolve. */
        }
      }
    if (used + video.length + poster.length > this.diskLimit)
      throw fault("DISK_FULL", "录屏存储空间不足，请释放不用的素材", 507);
    const assetId = randomUUID();
    const temp = path.join(this.dir, "tmp", assetId);
    await mkdir(temp, { recursive: true });
    await writeFile(path.join(temp, "clip.mp4"), video);
    await writeFile(path.join(temp, "poster.jpg"), poster);
    const revision =
      Math.max(
        0,
        ...[...this.assets.values()]
          .filter((a) => a.cacheKey === item.cacheKey)
          .map((a) => a.revision),
      ) + 1;
    const asset = {
      assetId,
      revision,
      status: "ready",
      sourceUrl: item.productUrl,
      finalUrl: result.metadata.finalUrl
        ? new URL(result.metadata.finalUrl).origin
        : new URL(item.productUrl).origin,
      cacheKey: item.cacheKey,
      viewportPreset,
      ...viewport,
      durationMs: meta.durationMs,
      fps: 30,
      codec: "h264",
      muted: true,
      createdAt: new Date(this.now()).toISOString(),
      expiresAt: new Date(this.now() + this.ttlMs).toISOString(),
      recorderVersion: RECORDER_VERSION,
      videoHash: sha256(video),
      posterHash: sha256(poster),
    };
    await rename(temp, path.join(this.publicDir, assetId));
    try {
      await this.saveAsset(asset);
    } catch (error) {
      await rm(path.join(this.publicDir, assetId), {
        recursive: true,
        force: true,
      });
      throw error;
    }
    return asset;
  }
}
