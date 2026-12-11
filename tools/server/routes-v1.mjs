import { normalizeSinglePost } from "../single-post.mjs";
import { enqueueRenderJob } from "../render-job-worker.mjs";
import { normalizeRenderJobOptions } from "../render-job-options.mjs";
import {
  createOrReuseQueuedJob,
  publicJobView,
  readJob,
} from "../render-job-store.mjs";
import { readJson, requireApiKey, sendJson } from "./http-utils.mjs";

export const handleV1Routes = async (req, res, pathname, { root }) => {
  if (req.method === "GET" && pathname === "/api/v1/health") {
    sendJson(res, 200, { status: "ok" });
    return true;
  }

  if (req.method === "POST" && pathname === "/api/v1/render-jobs") {
    if (!requireApiKey(req, res)) {
      return true;
    }
    const body = await readJson(req);
    const markdown =
      typeof body.markdown === "string" ? body.markdown.trim() : "";
    const callbackUrl =
      typeof body.callback_url === "string" ? body.callback_url.trim() : "";
    if (!markdown && body.content_mode !== "single_post") {
      sendJson(res, 400, { error: "markdown 必填" });
      return true;
    }
    if (!callbackUrl) {
      sendJson(res, 400, { error: "callback_url 必填" });
      return true;
    }
    try {
      // eslint-disable-next-line no-new
      new URL(callbackUrl);
    } catch {
      sendJson(res, 400, { error: "callback_url 非法" });
      return true;
    }
    let singlePost = null;
    if (
      body.content_mode &&
      !["weekly", "single_post"].includes(body.content_mode)
    ) {
      sendJson(res, 400, { error: "content_mode 非法" });
      return true;
    }
    if (body.content_mode === "single_post") {
      try {
        singlePost = normalizeSinglePost(body.post, body.options);
      } catch (error) {
        sendJson(res, 400, { error: error.message });
        return true;
      }
    }
    let result;
    try {
      result = await createOrReuseQueuedJob(root, {
        markdown,
        content_mode: body.content_mode || "weekly",
        post: singlePost?.post || null,
        client_ref:
          body.client_ref === undefined || body.client_ref === null
            ? null
            : String(body.client_ref),
        callback_url: callbackUrl,
        options: normalizeRenderJobOptions(singlePost?.options || body.options),
      });
    } catch (error) {
      sendJson(res, 409, { error: error.message });
      return true;
    }
    const { job, created } = result;
    if (created) enqueueRenderJob(root, job.job_id);
    sendJson(res, 202, {
      job_id: job.job_id,
      status: job.status,
      client_ref: job.client_ref,
      aspect: job.options?.aspect || "portrait",
    });
    return true;
  }

  const jobMatch = pathname.match(/^\/api\/v1\/render-jobs\/([^/]+)$/);
  if (req.method === "GET" && jobMatch) {
    if (!requireApiKey(req, res)) {
      return true;
    }
    const job = await readJob(root, decodeURIComponent(jobMatch[1]));
    if (!job) {
      sendJson(res, 404, { error: "Job not found" });
      return true;
    }
    sendJson(res, 200, publicJobView(job));
    return true;
  }

  return false;
};
