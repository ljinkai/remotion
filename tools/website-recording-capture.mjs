import {
  dismissRecordingOverlays,
  assertRecordingUnobstructed,
} from "./website-recording-overlays.mjs";
import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { mkdtemp, readFile, rm, stat } from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import {
  VIEWPORTS,
  captureParameters,
  normalizeProductUrl,
  fault,
} from "./website-recording-store.mjs";

export function runCommand(
  command,
  args,
  { signal, timeoutMs = 30000, maxBytes = 12 * 1024 * 1024 } = {},
) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, {
      stdio: ["ignore", "pipe", "pipe"],
      env: { PATH: process.env.PATH, HOME: os.tmpdir() },
    });
    const output = [];
    let bytes = 0,
      error = "",
      done = false;
    const stop = (reason) => {
      child.kill("SIGKILL");
      finish(reason);
    };
    const finish = (reason, value) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      signal?.removeEventListener("abort", abort);
      if (reason) reject(reason);
      else resolve(value);
    };
    const abort = () => stop(signal.reason || fault("CANCELLED", "录制已取消"));
    const timer = setTimeout(
      () => stop(fault("CONVERSION_TIMEOUT", "媒体处理超时")),
      timeoutMs,
    );
    timer.unref();
    child.stdout.on("data", (chunk) => {
      bytes += chunk.length;
      if (bytes > maxBytes) stop(fault("MEDIA_TOO_LARGE", "媒体处理输出过大"));
      else output.push(chunk);
    });
    child.stderr.on("data", (chunk) => {
      error = (error + chunk.toString()).slice(-1500);
    });
    child.on("error", () =>
      finish(fault("DEPENDENCY_MISSING", `缺少 ${command} 运行依赖`)),
    );
    child.on("close", (code) =>
      finish(
        code === 0
          ? null
          : fault("CONVERSION_FAILED", `媒体处理失败（${command}）`),
        Buffer.concat(output),
      ),
    );
    signal?.addEventListener("abort", abort, { once: true });
    if (signal?.aborted) abort();
  });
}

// Local mode may use the installed Chrome with a fresh temporary profile.
export const recordingBrowserOptions = () =>
  process.env.WEBSITE_RECORDING_BROWSER_CHANNEL === "chrome"
    ? { channel: "chrome" }
    : {};

export async function captureDependencies() {
  try {
    const { chromium } = await import("playwright");
    if (recordingBrowserOptions().channel === "chrome") {
      await stat(
        "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
      );
    } else await stat(chromium.executablePath());
    const encoders = (
      await runCommand("ffmpeg", ["-hide_banner", "-encoders"], {
        timeoutMs: 3000,
      })
    ).toString();
    if (!encoders.includes("libx264")) throw new Error("h264 missing");
    await runCommand("ffprobe", ["-version"], { timeoutMs: 3000 });
    return { enabled: true };
  } catch {
    return {
      enabled: false,
      reason:
        "录制依赖未就绪：请运行 npm install、npx playwright install chromium，并安装 FFmpeg（需含 ffprobe 和 libx264）",
    };
  }
}

/** Only called by the guarded runner in production. Tests can supply a controlled browser fixture. */
export async function captureWebsite(
  item,
  { signal, onPhase = async () => {}, proxy, chromium: providedChromium } = {},
) {
  const { viewportPreset, durationSeconds } = captureParameters(item);
  const productUrl = normalizeProductUrl(item.productUrl);
  const viewport = VIEWPORTS[viewportPreset];
  const scaleFactor = viewportPreset === "mobile" ? 2 : 1;
  const recordSize = {
    width: viewport.width * scaleFactor,
    height: viewport.height * scaleFactor,
  };
  const incomingSignal = signal;
  const chromium = providedChromium || (await import("playwright")).chromium;
  const temp = await mkdtemp(path.join(os.tmpdir(), "website-recording-"));
  let browser,
    context,
    preparationTimedOut = false;
  const abort = () => {
    context?.close().catch(() => {});
    browser?.close().catch(() => {});
  };
  signal?.addEventListener("abort", abort, { once: true });
  const preparationTimer = setTimeout(() => {
    preparationTimedOut = true;
    abort();
  }, 30000);
  preparationTimer.unref();
  const check = () => {
    if (signal?.aborted)
      throw signal.reason || fault("CANCELLED", "录制已取消");
  };
  try {
    check();
    await onPhase("preparing");
    browser = await chromium.launch({
      headless: true,
      ...(recordingBrowserOptions().channel
        ? recordingBrowserOptions()
        : { executablePath: chromium.executablePath() }),
      timeout: 10000,
      env: Object.fromEntries(
        ["PATH", "HOME", "TMPDIR", "PLAYWRIGHT_BROWSERS_PATH", "LANG"]
          .filter((key) => process.env[key])
          .map((key) => [key, process.env[key]]),
      ),
      proxy: proxy ? { server: proxy } : undefined,
      args: [
        "--disable-quic",
        "--force-webrtc-ip-handling-policy=disable_non_proxied_udp",
        "--disable-features=WebRtcHideLocalIpsWithMdns",
        "--proxy-bypass-list=<-loopback>",
      ],
    });
    check();
    context = await browser.newContext({
      viewport,
      deviceScaleFactor: scaleFactor,
      recordVideo: { dir: temp, size: recordSize },
      serviceWorkers: "block",
      acceptDownloads: false,
      permissions: [],
      ignoreHTTPSErrors: false,
    });
    check();
    await context.route("**/*", async (route) => {
      try {
        normalizeProductUrl(route.request().url());
      } catch {
        return route.abort();
      }
      return route.continue();
    });
    if (context.routeWebSocket)
      await context.routeWebSocket("**/*", (socket) => socket.close());
    const page = await context.newPage();
    page.setDefaultTimeout(3000);
    page.on("dialog", (dialog) => dialog.dismiss().catch(() => {}));
    page.on("download", (download) => download.cancel().catch(() => {}));
    page.on("popup", (popup) => popup.close().catch(() => {}));
    const deadline = Date.now() + 30000;
    const response = await page.goto(productUrl, {
      waitUntil: "domcontentloaded",
      timeout: 24000,
    });
    if (!response || response.status() >= 400)
      throw fault("NAVIGATION_FAILED", "网站无法打开，请使用截图");
    await page.evaluate(async () => {
      await Promise.race([
        document.fonts?.ready,
        new Promise((resolve) => setTimeout(resolve, 1500)),
      ]);
      await Promise.race([
        Promise.all(
          [...document.images]
            .filter((image) => !image.complete)
            .map(
              (image) =>
                new Promise((resolve) => {
                  image.addEventListener("load", resolve, { once: true });
                  image.addEventListener("error", resolve, { once: true });
                }),
            ),
        ),
        new Promise((resolve) => setTimeout(resolve, 2000)),
      ]);
    });
    await dismissRecordingOverlays(page, { signal, deadline });
    // A DOM-ready event alone can still leave a client-side loading shell.
    // Wait for visible busy indicators to disappear, then a bounded stable text layout.
    await page.waitForFunction(
      () => {
        const visible = (element) => {
          const rect = element.getBoundingClientRect();
          const style = getComputedStyle(element);
          return (
            rect.width > 0 &&
            rect.height > 0 &&
            style.display !== "none" &&
            style.visibility !== "hidden"
          );
        };
        const busy = [
          ...document.querySelectorAll(
            '[aria-busy="true"],[role="progressbar"],.loading,.loader,.spinner,[data-loading="true"]',
          ),
        ].some(visible);
        const text = document.body?.innerText?.trim() || "";
        const loadingOnly =
          text.length < 100 &&
          /^(loading[.\s…]*|please wait[.\s…]*|加载中[.\s…]*|正在加载[.\s…]*)$/i.test(
            text,
          );
        return !!document.body && !busy && !loadingOnly;
      },
      null,
      { timeout: Math.max(1, Math.min(5000, deadline - Date.now())) },
    );
    let previous = null,
      stable = 0;
    for (let sample = 0; sample < 6 && stable < 2; sample++) {
      const current = await page.evaluate(() => ({
        textLen: (document.body?.innerText || "").trim().length,
        scrollHeight: document.documentElement.scrollHeight,
        images: [...document.images].filter(
          (image) => image.complete && image.naturalWidth > 20,
        ).length,
      }));
      const isClose =
        previous &&
        Math.abs(current.scrollHeight - previous.scrollHeight) <= 24 &&
        Math.abs(current.textLen - previous.textLen) <= 60 &&
        (current.textLen >= 20 || current.images > 0);
      stable = isClose ? stable + 1 : 0;
      previous = current;
      await page.waitForTimeout(250);
    }
    if (stable < 2)
      throw fault("UNSTABLE_PAGE", "网站仍在加载，请重试或使用截图");
    if (Date.now() > deadline)
      throw fault("PREPARATION_TIMEOUT", "网站准备超时");
    const visible = await page.evaluate(() => {
      const isVisible = (element) => {
        const rect = element.getBoundingClientRect();
        const style = getComputedStyle(element);
        return (
          rect.width > 0 &&
          rect.height > 0 &&
          style.display !== "none" &&
          style.visibility !== "hidden" &&
          Number(style.opacity || "1") > 0.05
        );
      };
      return {
        text: document.body?.innerText?.slice(0, 5000) || "",
        password: [...document.querySelectorAll('input[type="password"]')].some(
          isVisible,
        ),
        images: [...document.images].filter(
          (image) => image.complete && image.naturalWidth > 20,
        ).length,
        title: document.title,
      };
    });
    if (
      visible.password ||
      /verify you are human|checking your browser|just a moment|请完成验证|人机验证/i.test(
        visible.title + visible.text.slice(0, 600),
      )
    )
      throw fault("LOGIN_OR_CHALLENGE", "网站需要登录或验证，请使用截图");
    if (visible.text.trim().length < 20 && !visible.images)
      throw fault("EMPTY_PAGE", "网站没有可展示的内容，请使用截图");
    check();
    // An explicit visual boundary ties the ready marker to decoded video frames;
    // unlike process uptime it remains accurate when navigation has variable latency.
    await dismissRecordingOverlays(page, { signal, deadline });
    const markerId = `recording-marker-${randomUUID()}`;
    await page.evaluate((id) => {
      const marker = document.createElement("div");
      marker.id = id;
      marker.style.cssText =
        "position:fixed;inset:0;background:rgb(255,0,255);z-index:2147483647;pointer-events:none";
      document.documentElement.appendChild(marker);
    }, markerId);
    await page.waitForTimeout(600);
    await page.evaluate(
      (id) => document.getElementById(id)?.remove(),
      markerId,
    );
    clearTimeout(preparationTimer);
    await onPhase("recording");
    const started = Date.now();
    await page.waitForTimeout(1500);
    const totalScrollBudgetMs = Math.max(4500, durationSeconds * 1000 - 2800);
    const segmentCount = 3;
    const segmentTotalMs = totalScrollBudgetMs / segmentCount;
    const scrollAnimMs = Math.max(1200, Math.round(segmentTotalMs * 0.72));
    const pauseMs = Math.max(400, Math.round(segmentTotalMs - scrollAnimMs));
    for (let index = 0; index < segmentCount; index++) {
      check();
      await page.evaluate(
        async ({ stepIndex, totalSteps, animMs }) => {
          const findScroller = () => {
            const root = document.scrollingElement || document.documentElement;
            if (root && root.scrollHeight - window.innerHeight > 80) {
              return { node: null, max: root.scrollHeight - window.innerHeight, viewH: window.innerHeight };
            }
            let best = null;
            let bestArea = 0;
            for (const el of document.querySelectorAll("main, section, div")) {
              const style = getComputedStyle(el);
              if (!/(auto|scroll)/.test(style.overflowY)) continue;
              const overflow = el.scrollHeight - el.clientHeight;
              if (overflow <= 80) continue;
              const rect = el.getBoundingClientRect();
              const area = rect.width * rect.height;
              if (area > bestArea) {
                bestArea = area;
                best = { node: el, max: overflow, viewH: el.clientHeight };
              }
            }
            return best || { node: null, max: Math.max(0, (root?.scrollHeight || 0) - window.innerHeight), viewH: window.innerHeight };
          };
          const scroller = findScroller();
          const targetTotal = Math.min(scroller.max, scroller.viewH * 2.8);
          if (targetTotal <= 10) return;
          const startY = scroller.node ? scroller.node.scrollTop : window.scrollY;
          const endY = Math.min(
            scroller.max,
            (targetTotal * (stepIndex + 1)) / totalSteps,
          );
          const delta = endY - startY;
          if (delta <= 2) return;
          const t0 = Date.now();
          await new Promise((resolve) => {
            const step = () => {
              const p = Math.min(1, (Date.now() - t0) / animMs);
              const eased =
                p < 0.5
                  ? 4 * p * p * p
                  : 1 - Math.pow(-2 * p + 2, 3) / 2;
              const nextY = startY + delta * eased;
              if (scroller.node) scroller.node.scrollTop = nextY;
              else window.scrollTo(0, nextY);
              if (p < 1) window.requestAnimationFrame(step);
              else resolve();
            };
            window.requestAnimationFrame(step);
          });
        },
        { stepIndex: index, totalSteps: segmentCount, animMs: scrollAnimMs },
      );
      await page.waitForTimeout(pauseMs);
      await assertRecordingUnobstructed(page);
    }
    await page.waitForTimeout(
      Math.max(0, durationSeconds * 1000 + 350 - (Date.now() - started)),
    );
    const video = page.video();
    const finalUrl = page.url();
    await context.close();
    context = null;
    const source = await video.path();
    await browser.close();
    browser = null;
    check();
    await onPhase("transcoding");
    signal = AbortSignal.any([
      ...(signal ? [signal] : []),
      AbortSignal.timeout(30000),
    ]);
    // Sample the marker's known top-left color at 30fps. Requiring a run of frames
    // avoids guessing at the browser recorder's startup offset.
    const samples = await runCommand(
      "ffmpeg",
      [
        "-v",
        "error",
        "-i",
        source,
        "-vf",
        "fps=30,crop=2:2:2:2,scale=1:1",
        "-f",
        "rawvideo",
        "-pix_fmt",
        "rgb24",
        "pipe:1",
      ],
      { signal, timeoutMs: 10000, maxBytes: 30000 },
    );
    let markerEnd = -1,
      run = 0,
      maxRun = 0;
    for (let i = 0; i + 2 < samples.length; i += 3) {
      const marker =
        samples[i] > 210 && samples[i + 1] < 45 && samples[i + 2] > 210;
      if (marker) {
        run++;
        maxRun = Math.max(maxRun, run);
        markerEnd = i / 3;
      } else run = 0;
    }
    if (
      markerEnd < 0 ||
      maxRun < 3 ||
      samples.length / 3 - markerEnd - 1 < durationSeconds * 30
    )
      throw fault("MARKER_FAILED", "无法可靠定位录屏展示帧，请使用截图");
    const output = path.join(temp, "clip.mp4"),
      poster = path.join(temp, "poster.jpg");
    await runCommand(
      "ffmpeg",
      [
        "-v",
        "error",
        "-ss",
        String((markerEnd + 1) / 30),
        "-i",
        source,
        "-t",
        String(durationSeconds),
        "-an",
        "-r",
        "30",
        "-c:v",
        "libx264",
        "-preset",
        "veryfast",
        "-crf",
        "23",
        "-pix_fmt",
        "yuv420p",
        "-movflags",
        "+faststart",
        "-y",
        output,
      ],
      { signal, timeoutMs: 25000 },
    );
    await runCommand(
      "ffmpeg",
      [
        "-v",
        "error",
        "-i",
        output,
        "-frames:v",
        "1",
        "-q:v",
        "2",
        "-y",
        poster,
      ],
      { signal, timeoutMs: 5000 },
    );
    const probe = JSON.parse(
      (
        await runCommand(
          "ffprobe",
          [
            "-v",
            "error",
            "-show_streams",
            "-show_format",
            "-of",
            "json",
            output,
          ],
          { signal, timeoutMs: 5000 },
        )
      ).toString(),
    );
    const stream = probe.streams.find((s) => s.codec_type === "video");
    const durationMs = Number(probe.format.duration) * 1000;
    if (
      !stream ||
      stream.codec_name !== "h264" ||
      stream.pix_fmt !== "yuv420p" ||
      stream.width !== recordSize.width ||
      stream.height !== recordSize.height ||
      stream.avg_frame_rate !== "30/1" ||
      probe.streams.some((s) => s.codec_type === "audio") ||
      Math.abs(durationMs - durationSeconds * 1000) > 1000 / 30 + 1
    )
      throw fault("INVALID_CAPTURE", "录屏媒体格式校验失败");
    const videoInfo = await stat(output),
      posterInfo = await stat(poster);
    if (videoInfo.size > 50 * 1024 * 1024 || posterInfo.size > 2 * 1024 * 1024)
      throw fault("MEDIA_TOO_LARGE", "录屏素材超过大小限制");
    check();
    return {
      videoBase64: (await readFile(output)).toString("base64"),
      posterBase64: (await readFile(poster)).toString("base64"),
      metadata: {
        ...recordSize,
        durationMs,
        fps: 30,
        codec: "h264",
        muted: true,
        finalUrl,
      },
    };
  } catch (error) {
    if (preparationTimedOut) throw fault("PREPARATION_TIMEOUT", "网站准备超时");
    throw error;
  } finally {
    clearTimeout(preparationTimer);
    incomingSignal?.removeEventListener("abort", abort);
    await context?.close().catch(() => {});
    await browser?.close().catch(() => {});
    await rm(temp, { recursive: true, force: true });
  }
}
