import { sampleMarkdown } from "../../src/markdown";
import { scriptIsComplete } from "../../src/narrationScript";
import { optimizeNarrationForSubtitles } from "../../src/subtitleLines";
import { resolveTemplateId } from "../../src/videoTemplates";
import { resolveAspect } from "../../src/videoFormats";
import { HOST_BEATS_CACHE_KEY } from "../workbench-host.mjs";

export const SCRIPT_CACHE_KEY = "remotion-script-cache-v1";
export const SYNTH_CACHE_KEY = "remotion-synth-cache-v1";

export const loadInitialWorkbenchPrefs = () => ({
  savedMarkdown: localStorage.getItem("remotion-markdown") || sampleMarkdown,
  savedTemplate: resolveTemplateId(localStorage.getItem("remotion-template")),
  savedAspect: resolveAspect(localStorage.getItem("remotion-aspect")),
  savedVoice: localStorage.getItem("remotion-voice") || "zh-CN-XiaochenNeural",
  savedScriptModel: localStorage.getItem("remotion-script-model") || "",
  savedWeeklyLocale:
    localStorage.getItem("remotion-weekly-locale") === "en" ? "en" : "zh",
});

export const contentFingerprint = (markdown, locale) => {
  const text = `${String(locale || "zh")}\n${String(markdown || "")}`;
  let hash = 2166136261;
  for (let index = 0; index < text.length; index += 1) {
    hash ^= text.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return `${locale || "zh"}:${(hash >>> 0).toString(36)}:${text.length}`;
};

export const readJsonStorage = (key) => {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) {
      return null;
    }
    return JSON.parse(raw);
  } catch {
    return null;
  }
};

export const writeJsonStorage = (key, value) => {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Quota / private mode — ignore
  }
};

export const loadCachedScript = (markdown, locale) => {
  const cached = readJsonStorage(SCRIPT_CACHE_KEY);
  if (!cached || cached.fp !== contentFingerprint(markdown, locale)) {
    return null;
  }
  if (!scriptIsComplete(cached.script)) {
    return null;
  }
  return cached.script;
};

export const loadCachedSynth = (markdown, locale, voice, script) => {
  const cached = readJsonStorage(SYNTH_CACHE_KEY);
  if (!cached || cached.fp !== contentFingerprint(markdown, locale)) {
    return null;
  }
  if (cached.voice !== String(voice || "").trim()) {
    return null;
  }
  if (!cached.props || cached.props.useSynthesizedTimeline !== true) {
    return null;
  }
  // Script changed after synth → stale
  if (script && cached.scriptFp) {
    const scriptFp = contentFingerprint(JSON.stringify(script), locale);
    if (cached.scriptFp !== scriptFp) {
      return null;
    }
  }
  return cached.props;
};

export const persistScriptCache = (markdown, locale, script) => {
  if (!scriptIsComplete(script)) {
    localStorage.removeItem(SCRIPT_CACHE_KEY);
    return;
  }
  writeJsonStorage(SCRIPT_CACHE_KEY, {
    fp: contentFingerprint(markdown, locale),
    script,
    savedAt: Date.now(),
  });
};

export const persistSynthCache = (markdown, locale, voice, script, props) => {
  if (!props || props.useSynthesizedTimeline !== true) {
    localStorage.removeItem(SYNTH_CACHE_KEY);
    return;
  }
  writeJsonStorage(SYNTH_CACHE_KEY, {
    fp: contentFingerprint(markdown, locale),
    scriptFp: script
      ? contentFingerprint(JSON.stringify(script), locale)
      : "",
    voice: String(voice || "").trim(),
    props,
    savedAt: Date.now(),
  });
};

export const clearWorkbenchMediaCache = () => {
  localStorage.removeItem(SCRIPT_CACHE_KEY);
  localStorage.removeItem(SYNTH_CACHE_KEY);
  localStorage.removeItem(HOST_BEATS_CACHE_KEY);
};

export const formatScriptForEditor = (raw) => {
  if (!raw || typeof raw !== "object") {
    return raw;
  }
  const text = (value) =>
    optimizeNarrationForSubtitles(String(value ?? "")) ||
    String(value ?? "").trim();
  return {
    ...raw,
    intro: text(raw.intro),
    closing: text(raw.closing),
    cases: Array.isArray(raw.cases)
      ? raw.cases.map((item) => ({
          ...item,
          narration: text(item.narration),
        }))
      : [],
  };
};
