import { createServer } from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import dotenv from "dotenv";
import { createWebsiteRecordingService } from "./website-recording-service.mjs";
import { recoverRenderJobs } from "./render-job-worker.mjs";
import {
  formatRenderError,
  send,
  sendJson,
  servePublicAsset,
} from "./server/http-utils.mjs";
import { handleKnowledgeRoutes } from "./server/routes-knowledge.mjs";
import { handleWeeklyRoutes } from "./server/routes-weekly.mjs";
import { handleV1Routes } from "./server/routes-v1.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
dotenv.config({ path: path.join(root, ".env.local") });
dotenv.config({ path: path.join(root, ".env") });
const outDir = path.join(root, "out");
const tmpDir = path.join(root, ".workbench");
const port = Number(process.env.PORT || 5177);
const host = process.env.HOST || "0.0.0.0";
const websiteRecordings = await createWebsiteRecordingService(root);

const ctx = { root, outDir, tmpDir, websiteRecordings };

const server = createServer(async (req, res) => {
  try {
    const url = new URL(
      req.url || "/",
      `http://${req.headers.host || "localhost"}`,
    );
    const { pathname } = url;

    if (
      pathname.startsWith("/api/website-recording/") &&
      !["GET", "HEAD"].includes(req.method)
    ) {
      // Browsers may submit cross-origin text/plain forms without a preflight.
      // These controls share Workbench access, but must not accept such requests.
      if (
        req.headers.origin &&
        new URL(req.headers.origin).host !== req.headers.host
      ) {
        sendJson(res, 403, {
          error: {
            code: "ORIGIN_DENIED",
            message: "请从当前工作台发起录制操作",
          },
        });
        return;
      }
    }
    if (await websiteRecordings.handle(req, res, url)) return;
    if (await handleKnowledgeRoutes(req, res, pathname, ctx)) return;
    if (await handleWeeklyRoutes(req, res, url, ctx)) return;
    if (await handleV1Routes(req, res, pathname, ctx)) return;
    if (req.method === "GET" && (await servePublicAsset(root, pathname, res))) {
      return;
    }

    send(res, 404, "Not found");
  } catch (error) {
    const status = error?.status || error?.statusCode;
    sendJson(
      res,
      Number.isInteger(status) && status >= 400 && status <= 599 ? status : 500,
      { error: formatRenderError(error) },
    );
  }
});

await recoverRenderJobs(root);

server.listen(port, host, () => {
  console.log(`Markdown video workbench: http://${host}:${port}`);
});
