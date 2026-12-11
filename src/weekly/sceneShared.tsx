import React from "react";
import {
  Easing,
  interpolate,
  staticFile,
  useCurrentFrame,
  useVideoConfig,
} from "remotion";
import {
  getActiveCue,
  type SubtitleCue,
  type WeeklyVideoProps,
} from "../videoData";
import { ensureSingleLineCues } from "../subtitleLines";
import { PORTRAIT_CAPTION_INSET } from "../videoFormats";

export const clamp = {
  extrapolateLeft: "clamp" as const,
  extrapolateRight: "clamp" as const,
};

export const fade = (frame: number, start: number, end: number) =>
  interpolate(frame, [start, end - 24, end], [1, 1, 0], clamp);

export const sceneProgress = (frame: number, durationFrames: number) =>
  interpolate(frame, [0, Math.max(durationFrames - 1, 1)], [0, 1], clamp);

/** Cover H1 size by Chinese/Latin title length. */
export const fitCoverTitleSize = (title: string, portrait = false) => {
  const len = [...title.trim()].length;
  let size = 220;
  if (len <= 6) {
    size = 220;
  } else if (len <= 10) {
    size = 188;
  } else if (len <= 12) {
    size = 168;
  } else if (len <= 14) {
    size = 148;
  } else if (len <= 16) {
    size = 132;
  } else if (len <= 20) {
    size = 118;
  } else {
    size = 104;
  }
  // Portrait can wrap 2 lines — keep size closer to landscape punch.
  return portrait ? Math.round(size * 0.96) : size;
};

/** Case meta title — keeps strip height stable. */
export const fitCaseTitleSize = (title: string, portrait = false) => {
  const len = [...title.trim()].length;
  let size = 42;
  if (len <= 12) {
    size = 42;
  } else if (len <= 20) {
    size = 34;
  } else if (len <= 32) {
    size = 28;
  } else {
    size = 24;
  }
  return portrait ? Math.round(size * 0.85) : size;
};

export const fitSubtitleSize = (text: string, portrait = false) => {
  const len = [...text.replace(/\n/g, "").trim()].length;
  if (portrait) {
    if (len <= 16) {
      return 52;
    }
    if (len <= 22) {
      return 48;
    }
    return 44;
  }
  if (len <= 28) {
    return 60;
  }
  if (len <= 48) {
    return 54;
  }
  if (len <= 72) {
    return 48;
  }
  return 44;
};

export const assetSrc = (src: string) => {
  if (!src || !String(src).trim()) {
    return src;
  }
  const trimmed = String(src).trim();
  // Remote / data URLs — use as-is
  if (/^(https?:|data:|blob:)/i.test(trimmed)) {
    return trimmed;
  }
  // Files under public/ must go through staticFile so Remotion CLI render
  // resolves them from the project public folder (not the webpack temp bundle).
  // Do NOT branch on `window`: headless Chrome during render also has window,
  // and a bare "/.generated/..." path 404s against the bundle server.
  const cleaned = trimmed.replace(/^\/+/, "");
  return staticFile(cleaned);
};

const SUBTITLE_HIGHLIGHT =
  /(?:US\$|[$€£¥￥])\s*\d[\d,]*(?:\.\d+)?\s*(?:[kKmMbB]|万|亿)?(?:\s*(?:MRR|ARR|美元|美金|欧元|英镑|人民币|元))?|\d[\d,]*(?:\.\d+)?\s*(?:%|％|倍|万|亿|[kKmM])(?:\s*(?:MRR|ARR|美元|美金|元|用户|月活|下载|浏览))?|\d+(?:\.\d+)?\s*(?:个?月|年|周|天|小时|美元|美金|欧元|英镑|人民币|元)|\b(?:MRR|ARR|SaaS|AI|SEO)\b/g;

const renderHighlightedSubtitle = (text: string) => {
  const nodes: React.ReactNode[] = [];
  let cursor = 0;
  let key = 0;
  for (const match of text.matchAll(SUBTITLE_HIGHLIGHT)) {
    const start = match.index ?? 0;
    if (start > cursor) {
      nodes.push(text.slice(cursor, start));
    }
    nodes.push(
      <span key={key++} className="sceneSubtitleAccent">
        {match[0]}
      </span>,
    );
    cursor = start + match[0].length;
  }
  if (cursor < text.length) {
    nodes.push(text.slice(cursor));
  }
  return nodes.length > 0 ? nodes : text;
};

export const SceneSubtitles: React.FC<{
  cues?: SubtitleCue[];
  fallbackText: string;
  portrait?: boolean;
}> = ({ cues, fallbackText, portrait = false }) => {
  const frame = useCurrentFrame();
  const { fps, durationInFrames } = useVideoConfig();
  const sceneMs = (frame / fps) * 1000;
  const durationMs = (durationInFrames / fps) * 1000;
  const lineCues = ensureSingleLineCues(cues, fallbackText, durationMs);
  const text = getActiveCue(lineCues, sceneMs, "", portrait ? 8 : 4);

  if (!text) {
    return null;
  }

  const activeCue =
    lineCues.find((cue) => sceneMs >= cue.startMs && sceneMs < cue.endMs) ||
    (lineCues.length > 0 && sceneMs >= lineCues[lineCues.length - 1].endMs
      ? lineCues[lineCues.length - 1]
      : lineCues[0]);
  const cueStartFrame = activeCue ? Math.round((activeCue.startMs / 1000) * fps) : 0;
  const cueLocalFrame = Math.max(0, frame - cueStartFrame);
  const popEase = Easing.out(Easing.cubic);
  const popOpacity = interpolate(cueLocalFrame, [0, 4], [0.65, 1], {
    ...clamp,
    easing: popEase,
  });
  const popY = interpolate(cueLocalFrame, [0, 4], [6, 0], {
    ...clamp,
    easing: popEase,
  });
  const popScale = interpolate(cueLocalFrame, [0, 4], [0.96, 1], {
    ...clamp,
    easing: popEase,
  });

  return (
    <div
      className="sceneSubtitleRegion"
      style={
        portrait
          ? {
              marginLeft: PORTRAIT_CAPTION_INSET.leftPx,
              marginRight: PORTRAIT_CAPTION_INSET.rightPx,
              marginBottom: PORTRAIT_CAPTION_INSET.bottomPx,
            }
          : undefined
      }
    >
      <p
        className="sceneSubtitleText"
        style={{
          fontSize: portrait
            ? fitSubtitleSize(text, true)
            : Math.min(54, fitSubtitleSize(text, false)),
          opacity: popOpacity,
          transform: `translateY(${popY}px) scale(${popScale})`,
        }}
      >
        {renderHighlightedSubtitle(text)}
      </p>
    </div>
  );
};

export const Header: React.FC<{ video: WeeklyVideoProps }> = ({ video }) => {
  const site = video.locale === "en" ? "soloez.com" : "ezindie.com";

  return (
    <div className="header">
      <span>
        {video.headerTitle} · {site}
      </span>
    </div>
  );
};
