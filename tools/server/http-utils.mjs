import { createReadStream } from "node:fs";
import path from "node:path";

const DEFAULT_RENDER_API_KEY = "vidflow-remotion-shared-key-2026";

export const getConfiguredApiKey = () =>
  process.env.RENDER_API_KEY?.trim() || DEFAULT_RENDER_API_KEY;

export const extractApiKey = (req) => {
  const headerKey = req.headers["x-api-key"];
  if (typeof headerKey === "string" && headerKey.trim()) {
    return headerKey.trim();
  }
  const auth = req.headers.authorization;
  if (typeof auth === "string" && auth.toLowerCase().startsWith("bearer ")) {
    return auth.slice(7).trim();
  }
  return "";
};

export const send = (res, status, body, headers = {}) => {
  res.writeHead(status, headers);
  res.end(body);
};

export const sendJson = (res, status, body) => {
  send(res, status, JSON.stringify(body), {
    "content-type": "application/json; charset=utf-8",
  });
};

export const requireApiKey = (req, res) => {
  const expected = getConfiguredApiKey();
  if (extractApiKey(req) !== expected) {
    sendJson(res, 401, { error: "Unauthorized" });
    return false;
  }
  return true;
};

export const readJson = async (req) => {
  const chunks = [];
  for await (const chunk of req) {
    chunks.push(chunk);
  }
  return JSON.parse(Buffer.concat(chunks).toString("utf8") || "{}");
};

export const formatRenderError = (error) => {
  const message = error instanceof Error ? error.message : String(error);
  if (
    message.includes("macOS 15") ||
    message.includes("AVCaptureDeviceTypeContinuityCamera")
  ) {
    return "当前 macOS 版本低于 Remotion 4.0.523 compositor 要求，页面预览可用，但本机无法合成 MP4。请在 macOS 15+ 或 CI/Linux 环境渲染。";
  }
  return message;
};

export const servePublicAsset = async (root, pathname, res) => {
  const rel = decodeURIComponent(pathname.replace(/^\/+/, ""));
  const target = path.resolve(root, "public", rel);
  if (!target.startsWith(path.resolve(root, "public"))) {
    return false;
  }

  try {
    createReadStream(target)
      .on("error", () => send(res, 404, "Not found"))
      .pipe(res);
    return true;
  } catch {
    return false;
  }
};
