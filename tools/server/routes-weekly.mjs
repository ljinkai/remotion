import { createReadStream } from "node:fs";
import { mkdir, readFile } from "node:fs/promises";
import path from "node:path";
import { synthesizeVideoProps } from "../synthesize-props.mjs";
import {
  generateNarrationScript,
  listScriptModels,
} from "../script-llm.mjs";
import { getAzureSpeechConfig, synthesizeScene } from "../azure-tts.mjs";
import {
  defaultVoiceForLocale,
  formatVoiceLabel,
  listChineseVoices,
  resolveVoiceId,
} from "../azure-voices.mjs";
import { finalizeBeats } from "../beat-spec.mjs";
import { retimeKnowledgeProps } from "../knowledge-content.mjs";
import { planBeats } from "../beat-planner.mjs";
import {
  loadHostEvidence,
  withVerifiedHostEvidence,
} from "../host-evidence.mjs";
import {
  listRecentWeeklyIssues,
  loadWeeklyIssueMarkdown,
} from "../weekly-issues.mjs";
import { getClientBundle, renderVideo } from "./bundles.mjs";
import { readJson, send, sendJson } from "./http-utils.mjs";
import { renderWorkbenchHtml } from "./workbench-page.mjs";

export const handleWeeklyRoutes = async (
  req,
  res,
  url,
  { root, outDir, tmpDir, websiteRecordings },
) => {
  const { pathname } = url;

  if (req.method === "GET" && pathname === "/") {
    send(res, 200, renderWorkbenchHtml(), {
      "content-type": "text/html; charset=utf-8",
    });
    return true;
  }

  if (req.method === "GET" && pathname === "/bundle.js") {
    send(res, 200, await getClientBundle(root), {
      "content-type": "text/javascript; charset=utf-8",
    });
    return true;
  }

  if (req.method === "GET" && pathname === "/video.css") {
    send(
      res,
      200,
      // The Workbench uses authored CSS, not Tailwind utilities. This import
      // is a build directive for Remotion, not a browser URL.
      (await readFile(path.join(root, "src", "index.css"), "utf8")).replace(
        /^@import\s+["']tailwindcss["'];\s*/m,
        "",
      ),
      { "content-type": "text/css; charset=utf-8" },
    );
    return true;
  }

  if (req.method === "GET" && pathname.startsWith("/renders/")) {
    const name = path.basename(pathname);
    createReadStream(path.join(outDir, name))
      .on("error", () => send(res, 404, "Not found"))
      .pipe(res);
    return true;
  }

  if (req.method === "GET" && pathname === "/api/weekly/recent") {
    try {
      const limit = Number(url.searchParams.get("limit") || 8);
      const locale = url.searchParams.get("locale") || "zh";
      const payload = await listRecentWeeklyIssues(root, { limit, locale });
      sendJson(res, 200, payload);
    } catch (error) {
      sendJson(res, 500, {
        error: error instanceof Error ? error.message : String(error),
      });
    }
    return true;
  }

  const weeklyIssueMatch = pathname.match(/^\/api\/weekly\/(\d+)$/);
  if (req.method === "GET" && weeklyIssueMatch) {
    try {
      const locale = url.searchParams.get("locale") || "zh";
      const payload = await loadWeeklyIssueMarkdown(root, weeklyIssueMatch[1], {
        locale,
      });
      sendJson(res, 200, payload);
    } catch (error) {
      sendJson(res, 404, {
        error: error instanceof Error ? error.message : String(error),
      });
    }
    return true;
  }

  if (req.method === "GET" && pathname === "/api/voices") {
    try {
      let credentials = {};
      try {
        credentials = getAzureSpeechConfig();
      } catch {
        // curated fallback when Azure env is missing
      }
      const locale = url.searchParams.get("locale") === "en" ? "en" : "zh";
      const result = await listChineseVoices({ ...credentials, locale });
      sendJson(res, 200, {
        locale,
        defaultVoice: defaultVoiceForLocale(locale),
        source: result.source,
        voices: result.voices.map((voice) => ({
          ...voice,
          label: formatVoiceLabel(voice),
        })),
      });
    } catch (error) {
      sendJson(res, 500, {
        error: error instanceof Error ? error.message : String(error),
      });
    }
    return true;
  }

  if (req.method === "POST" && pathname === "/api/voice-preview") {
    const body = await readJson(req);
    const locale = body.locale === "en" ? "en" : "zh";
    const voice = resolveVoiceId(body.voice, defaultVoiceForLocale(locale));
    const text =
      typeof body.text === "string" && body.text.trim()
        ? body.text.trim().slice(0, 120)
        : locale === "en"
          ? "Hi, this is the Indie Maker Weekly narrator. Welcome to this week's picks."
          : "你好，我是独立开发变现周刊的旁白音色，欢迎收听本期精选。";
    const previewDir = path.join(tmpDir, "voice-preview");
    await mkdir(previewDir, { recursive: true });
    const safeVoice = voice.replace(/[^a-zA-Z0-9_-]/g, "_");
    const outputPath = path.join(previewDir, `${safeVoice}.wav`);
    try {
      const result = await synthesizeScene(text, outputPath, { voice });
      if (!result.audioPath) {
        sendJson(res, 500, { error: "试听合成失败：无音频输出" });
        return true;
      }
      const audio = await readFile(result.audioPath);
      res.writeHead(200, {
        "content-type": "audio/wav",
        "content-length": audio.length,
        "cache-control": "no-store",
        "x-voice-id": voice,
      });
      res.end(audio);
    } catch (error) {
      sendJson(res, 500, {
        error: error instanceof Error ? error.message : String(error),
      });
    }
    return true;
  }

  if (req.method === "GET" && pathname === "/api/script-models") {
    sendJson(res, 200, listScriptModels());
    return true;
  }

  if (req.method === "POST" && pathname === "/api/script") {
    const body = await readJson(req);
    if (!body.props || typeof body.props !== "object") {
      sendJson(res, 400, { error: "缺少 props" });
      return true;
    }
    if (!Array.isArray(body.props.cases) || body.props.cases.length === 0) {
      sendJson(res, 400, { error: "props.cases 不能为空" });
      return true;
    }
    const locale = body.locale === "en" ? "en" : "zh";
    const model =
      typeof body.model === "string" && body.model.trim()
        ? body.model.trim()
        : undefined;
    const script = await generateNarrationScript(body.props, {
      markdown: body.markdown,
      root,
      locale,
      model,
    });
    sendJson(res, 200, { script, locale, model: script.model });
    return true;
  }

  if (req.method === "POST" && pathname === "/api/beats") {
    const body = await readJson(req);
    if (!body.script || typeof body.script !== "object") {
      sendJson(res, 400, { error: "缺少逐字稿" });
      return true;
    }
    if (!body.props || typeof body.props !== "object") {
      sendJson(res, 400, { error: "缺少 props" });
      return true;
    }
    const prepared = await websiteRecordings.prepareProps(body.props);
    try {
      const beats = await planBeats(
        body.script,
        await withVerifiedHostEvidence(prepared.props, root),
      );
      sendJson(res, 200, { beats });
    } finally {
      await prepared.release();
    }
    return true;
  }

  if (req.method === "POST" && pathname === "/api/synthesize") {
    const body = await readJson(req);
    if (!body.props || typeof body.props !== "object") {
      sendJson(res, 400, { error: "缺少 props" });
      return true;
    }
    const locale = body.locale === "en" ? "en" : "zh";
    const voice = resolveVoiceId(body.voice, defaultVoiceForLocale(locale));
    const result = await synthesizeVideoProps(body.props, { root, voice });
    sendJson(res, 200, result);
    return true;
  }

  if (req.method === "POST" && pathname === "/api/render") {
    const body = await readJson(req);
    if (!body.props || typeof body.props !== "object") {
      sendJson(res, 400, { error: "缺少 props" });
      return true;
    }
    const prepared = await websiteRecordings.prepareProps(body.props, {
      render: true,
    });
    try {
      let props = retimeKnowledgeProps(
        await withVerifiedHostEvidence(prepared.props, root),
      );
      if (
        props.templateId === "host" &&
        props.cases?.some((item) => item.visualMode === "recording")
      ) {
        const script = {
          intro: props.introSubtitle || "",
          cases: props.cases.map((item) => ({
            index: item.index,
            narration: item.subtitle || "",
          })),
          closing: props.closingSubtitle || "",
        };
        props = {
          ...props,
          beats: finalizeBeats({ beats: props.beats || [] }, script, props),
        };
      }
      const result = await renderVideo(props, { root, outDir, tmpDir });
      sendJson(res, 200, result);
    } finally {
      await prepared.release();
    }
    return true;
  }

  if (req.method === "GET" && pathname === "/api/host-evidence") {
    sendJson(res, 200, await loadHostEvidence(root));
    return true;
  }

  return false;
};
