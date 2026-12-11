import { fork } from "node:child_process";
import { randomBytes } from "node:crypto";
import { mkdtemp, rm, stat } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

export const recordingChildEnv = (env, home, token, browserPath) => ({
  PATH: env.PATH,
  HOME: home,
  TMPDIR: home,
  ...(env.LANG ? { LANG: env.LANG } : {}),
  ...(browserPath ? { PLAYWRIGHT_BROWSERS_PATH: browserPath } : {}),
  WEBSITE_RECORDING_RUNNER_TOKEN: token,
});

async function worker() {
  const { createRecordingProxy } =
    await import("./website-recording-proxy.mjs");
  const { createRecordingRunner } =
    await import("./website-recording-runner.mjs");
  const { captureDependencies } =
    await import("./website-recording-capture.mjs");
  const proxy = createRecordingProxy();
  await new Promise((resolve, reject) => {
    proxy.once("error", reject);
    proxy.listen(0, "127.0.0.1", resolve);
  });
  const env = {
    ...process.env,
    WEBSITE_RECORDING_PROXY: `http://127.0.0.1:${proxy.address().port}`,
  };
  const runner = createRecordingRunner({
    env,
    health: async () => ({
      ...(await captureDependencies()),
      isolation: "local-process-v1",
    }),
  });
  await new Promise((resolve, reject) => {
    runner.once("error", reject);
    runner.listen(0, "127.0.0.1", resolve);
  });
  process.send({ url: `http://127.0.0.1:${runner.address().port}` });
  const close = () => {
    // Closing response streams aborts active captures and closes their browsers.
    runner.closeAllConnections();
    runner.close();
    proxy.closeAllConnections();
    proxy.close();
    setTimeout(() => process.exit(), 1000).unref();
  };
  process.on("disconnect", close);
  process.on("SIGTERM", close);
  process.on("SIGINT", close);
}

async function main() {
  const { default: dotenv } = await import("dotenv");
  dotenv.config({
    path: fileURLToPath(new URL("../.env.local", import.meta.url)),
  });
  dotenv.config({ path: fileURLToPath(new URL("../.env", import.meta.url)) });
  // An explicitly configured remote/container worker keeps its existing mode.
  if (process.env.WEBSITE_RECORDING_RUNNER_URL) {
    await import("./workbench-server.mjs");
    return;
  }
  let browserPath = process.env.PLAYWRIGHT_BROWSERS_PATH;
  if (!browserPath || browserPath === "0") {
    try {
      const { chromium } = await import("playwright");
      let directory = path.dirname(chromium.executablePath());
      while (path.dirname(directory) !== directory) {
        if (/^chromium[-_]/.test(path.basename(directory))) {
          browserPath = path.dirname(directory);
          break;
        }
        directory = path.dirname(directory);
      }
    } catch {
      /* Health endpoint provides installation guidance. */
    }
  }
  let useChrome = false;
  if (process.platform === "darwin") {
    try {
      const { chromium } = await import("playwright");
      await stat(chromium.executablePath());
    } catch {
      try {
        await stat(
          "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
        );
        useChrome = true;
      } catch {
        /* Dependency health explains installation. */
      }
    }
  }
  const home = await mkdtemp(path.join(os.tmpdir(), "recording-local-"));
  const token = randomBytes(32).toString("hex");
  const child = fork(fileURLToPath(import.meta.url), ["--worker"], {
    env: {
      ...recordingChildEnv(process.env, home, token, browserPath),
      ...(useChrome ? { WEBSITE_RECORDING_BROWSER_CHANNEL: "chrome" } : {}),
    },
    execArgv: [],
    detached: process.platform !== "win32",
    stdio: ["ignore", "inherit", "inherit", "ipc"],
  });
  const stop = (signal = "SIGTERM") => {
    try {
      if (process.platform !== "win32") process.kill(-child.pid, signal);
      else child.kill(signal);
    } catch {
      /* Already stopped. */
    }
  };
  process.on("exit", () => stop());
  let closing = false;
  const shutdown = async (code) => {
    if (closing) return;
    closing = true;
    // First allow the worker to close active browser contexts, then reap any
    // remaining subprocesses in its group before removing its temporary home.
    child.kill("SIGTERM");
    await new Promise((resolve) => {
      const timer = setTimeout(resolve, 2000);
      child.once("exit", () => {
        clearTimeout(timer);
        resolve();
      });
      if (child.exitCode !== null || child.signalCode !== null) {
        clearTimeout(timer);
        resolve();
      }
    });
    stop("SIGKILL");
    await rm(home, { recursive: true, force: true });
    process.exit(code);
  };
  process.on("SIGINT", () => shutdown(0));
  process.on("SIGTERM", () => shutdown(0));
  child.on("exit", (code) => {
    if (!closing) {
      console.error("本地录制进程已退出，请重新启动工作台。");
      shutdown(code || 1);
    }
  });
  if (useChrome)
    console.log(
      "录制使用已安装的 Google Chrome（全新临时会话，不读取个人浏览器资料）。",
    );
  try {
    const ready = await new Promise((resolve, reject) => {
      const timer = setTimeout(
        () => reject(Error("本地录制服务启动超时")),
        10000,
      );
      child.once("message", (message) => {
        clearTimeout(timer);
        resolve(message);
      });
      child.once("error", (error) => {
        clearTimeout(timer);
        reject(error);
      });
      child.once("exit", () => {
        clearTimeout(timer);
        reject(Error("本地录制服务启动失败"));
      });
    });
    process.env.WEBSITE_RECORDING_RUNNER_URL = ready.url;
    process.env.WEBSITE_RECORDING_RUNNER_TOKEN = token;
    process.env.WEBSITE_RECORDING_LOCAL = "1";
    process.env.HOST ||= "127.0.0.1";
    console.log(
      "本地网站录制已启动（独立进程；非容器隔离），与工作台共用页面入口。",
    );
    await import("./workbench-server.mjs");
  } catch (error) {
    console.error(error.message);
    await shutdown(1);
  }
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  if (process.argv.includes("--worker")) await worker();
  else await main();
}
