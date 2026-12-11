import { casePresentation, cleanCaseTitle } from "./casePresentation";
import { usePosterFont } from "./usePosterFont";
import {
  posterThemeParts,
  posterThemeSize,
  posterThemeText,
} from "./coverPoster";
import { getImageDimensions } from "@remotion/media-utils";
import { WebsiteRecording } from "./WebsiteRecording";
import { recordingAsset } from "../tools/recording-media.mjs";
import {
  AbsoluteFill,
  Audio,
  Composition,
  Img,
  Sequence,
  continueRender,
  delayRender,
  interpolate,
  staticFile,
  useCurrentFrame,
  useVideoConfig,
  type CalculateMetadataFunction,
} from "remotion";
import React, { useEffect, useState } from "react";
import {
  buildSceneSegments,
  defaultVideoProps,
  getActiveCue,
  getDurationInFrames,
  hasSynthesizedTimeline,
  normalizeVideoProps,
  type SubtitleCue,
  type WeeklyCase,
  type WeeklyVideoProps,
} from "./videoData";
import { ensureSingleLineCues } from "./subtitleLines";
import { getVideoTemplate } from "./videoTemplates";
import { getVideoFormat, PORTRAIT_CAPTION_INSET } from "./videoFormats";
import {
  FIXED_CLOSING_NARRATION,
  splitClosingSummaryAndCta,
} from "./narrationScript";

const calculateMetadata: CalculateMetadataFunction<WeeklyVideoProps> = ({
  props,
}) => {
  return {
    durationInFrames: getDurationInFrames(props),
  };
};

export const MyComposition = () => {
  const landscape = getVideoFormat("landscape");
  const portrait = getVideoFormat("portrait");

  return (
    <>
      <Composition
        id={landscape.compositionId}
        component={MyComponent}
        durationInFrames={getDurationInFrames(defaultVideoProps)}
        fps={30}
        width={landscape.width}
        height={landscape.height}
        defaultProps={{ ...defaultVideoProps, aspect: "landscape" }}
        calculateMetadata={calculateMetadata}
      />
      <Composition
        id={portrait.compositionId}
        component={MyComponent}
        durationInFrames={getDurationInFrames(defaultVideoProps)}
        fps={30}
        width={portrait.width}
        height={portrait.height}
        defaultProps={{ ...defaultVideoProps, aspect: "portrait" }}
        calculateMetadata={calculateMetadata}
      />
    </>
  );
};

const clamp = {
  extrapolateLeft: "clamp" as const,
  extrapolateRight: "clamp" as const,
};

const fade = (frame: number, start: number, end: number) =>
  interpolate(frame, [start, end - 24, end], [1, 1, 0], clamp);

const sceneProgress = (frame: number, durationFrames: number) =>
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

const SceneSubtitles: React.FC<{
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
        }}
      >
        {text}
      </p>
    </div>
  );
};

const Header: React.FC<{ video: WeeklyVideoProps }> = ({ video }) => {
  const site = video.locale === "en" ? "soloez.com" : "ezindie.com";

  return (
    <div className="header">
      <span>
        {video.headerTitle} · {site}
      </span>
    </div>
  );
};

type CoverTileLayout = {
  top: string;
  left: string;
  width: string;
  height: string;
  driftX: number;
  driftY: number;
  z: number;
};

/** Landscape magazine grids — mirrors weekly_cover._COVER_LAYOUTS (16:9). */
const LANDSCAPE_COVER_GRIDS: Record<number, CoverTileLayout[]> = {
  1: [
    {
      top: "5%",
      left: "16%",
      width: "68%",
      height: "89%",
      driftX: 0,
      driftY: -6,
      z: 1,
    },
  ],
  2: [
    {
      top: "8%",
      left: "6%",
      width: "59%",
      height: "82%",
      driftX: -4,
      driftY: 4,
      z: 1,
    },
    {
      top: "22%",
      left: "43%",
      width: "51%",
      height: "73%",
      driftX: 4,
      driftY: -4,
      z: 2,
    },
  ],
  3: [
    {
      top: "10%",
      left: "6%",
      width: "46%",
      height: "82%",
      driftX: -4,
      driftY: 4,
      z: 1,
    },
    {
      top: "4%",
      left: "29%",
      width: "45%",
      height: "81%",
      driftX: 2,
      driftY: -4,
      z: 2,
    },
    {
      top: "39%",
      left: "53%",
      width: "41%",
      height: "56%",
      driftX: 4,
      driftY: 2,
      z: 3,
    },
  ],
  4: [
    {
      top: "10%",
      left: "6%",
      width: "43%",
      height: "82%",
      driftX: -4,
      driftY: 4,
      z: 1,
    },
    {
      top: "8%",
      left: "55%",
      width: "35%",
      height: "79%",
      driftX: 4,
      driftY: -4,
      z: 2,
    },
    {
      top: "4%",
      left: "29%",
      width: "43%",
      height: "80%",
      driftX: 0,
      driftY: -4,
      z: 3,
    },
    {
      top: "43%",
      left: "53%",
      width: "41%",
      height: "52%",
      driftX: 4,
      driftY: 2,
      z: 4,
    },
  ],
};

const PORTRAIT_COVER_GRIDS: Record<number, CoverTileLayout[]> = {
  1: [
    {
      top: "0%",
      left: "0%",
      width: "100%",
      height: "100%",
      driftX: 8,
      driftY: -14,
      z: 1,
    },
  ],
  2: [
    {
      top: "3%",
      left: "4%",
      width: "92%",
      height: "45.5%",
      driftX: -8,
      driftY: 10,
      z: 2,
    },
    {
      top: "51%",
      left: "4%",
      width: "92%",
      height: "45.5%",
      driftX: 8,
      driftY: -8,
      z: 1,
    },
  ],
  3: [
    {
      top: "3%",
      left: "4%",
      width: "92%",
      height: "48%",
      driftX: -6,
      driftY: 10,
      z: 2,
    },
    {
      top: "53.5%",
      left: "4%",
      width: "44%",
      height: "43%",
      driftX: -8,
      driftY: 8,
      z: 1,
    },
    {
      top: "53.5%",
      left: "52%",
      width: "44%",
      height: "43%",
      driftX: 8,
      driftY: -6,
      z: 1,
    },
  ],
  4: [
    {
      top: "2%",
      left: "2%",
      width: "58%",
      height: "58%",
      driftX: -6,
      driftY: 6,
      z: 1,
    },
    {
      top: "0%",
      left: "58%",
      width: "40%",
      height: "36%",
      driftX: 6,
      driftY: -6,
      z: 2,
    },
    {
      top: "22%",
      left: "18%",
      width: "64%",
      height: "34%",
      driftX: 4,
      driftY: -4,
      z: 3,
    },
    {
      top: "48%",
      left: "28%",
      width: "68%",
      height: "48%",
      driftX: 6,
      driftY: 8,
      z: 4,
    },
  ],
};

const CoverImageBackdrop: React.FC<{
  images: string[];
  portrait: boolean;
}> = ({ images, portrait }) => {
  const frame = useCurrentFrame();
  const { durationInFrames } = useVideoConfig();
  const urls = images
    .map((src) => src.trim())
    .filter(Boolean)
    .slice(0, 4);
  const n = urls.length;
  const grids = portrait ? PORTRAIT_COVER_GRIDS : LANDSCAPE_COVER_GRIDS;
  const layouts = grids[n] || grids[3];

  if (n === 0) {
    return <AbsoluteFill className="coverBackdrop coverBackdrop--empty" />;
  }

  return (
    <AbsoluteFill className="coverBackdrop coverBackdrop--poster">
      {urls.map((src, index) => {
        const layout = layouts[index % layouts.length];
        const zoom = interpolate(
          frame,
          [0, Math.max(durationInFrames - 1, 1)],
          [1.02, 1.08],
          clamp,
        );
        const shiftX = interpolate(
          frame,
          [0, Math.max(durationInFrames - 1, 1)],
          [0, layout.driftX],
          clamp,
        );
        const shiftY = interpolate(
          frame,
          [0, Math.max(durationInFrames - 1, 1)],
          [0, layout.driftY],
          clamp,
        );

        return (
          <div
            key={`${src}-${index}`}
            className="coverTile coverTile--poster"
            style={{
              top: layout.top,
              left: layout.left,
              width: layout.width,
              height: layout.height,
              zIndex: layout.z,
            }}
          >
            <Img
              className="coverTileImg coverTileImg--poster"
              src={assetSrc(src)}
              onError={(event) => {
                event.currentTarget.style.display = "none";
              }}
              style={{
                transform: `translate(${shiftX}px, ${shiftY}px) scale(${zoom})`,
              }}
            />
          </div>
        );
      })}
    </AbsoluteFill>
  );
};

const CoverScene: React.FC<{
  video: WeeklyVideoProps;
  portrait?: boolean;
}> = ({ video, portrait = false }) => {
  usePosterFont();
  const frame = useCurrentFrame();
  const { fps, width, height } = useVideoConfig();
  const showBottomChrome = frame >= fps;
  const isEn = video.locale === "en";
  const issueLabel = isEn
    ? `Issue ${video.issueNumber}`
    : `第${video.issueNumber}期`;
  const brand = isEn
    ? stripIssueParen(video.headerTitle || "Indie Maker Weekly")
    : stripIssueParen(video.headerTitle || "独立开发变现周刊");

  const rawTheme = video.coverTitle.trim();
  const themeTitle =
    rawTheme &&
    stripIssueParen(rawTheme) !== brand &&
    rawTheme !== `${brand}（第${video.issueNumber}期）` &&
    rawTheme !== `${brand} (Issue ${video.issueNumber})`
      ? stripIssueParen(rawTheme)
          .replace(new RegExp(`^${brand}[：:\\s]*`), "")
          .trim() || rawTheme
      : "";
  const headline = posterThemeText(
    themeTitle || video.coverSubtitle || issueLabel,
  );
  const coverImages =
    video.coverImages && video.coverImages.length > 0
      ? video.coverImages
      : video.cases
          .map((item) => item.image)
          .filter(Boolean)
          .slice(0, 4);

  const brandSize = portrait ? 46 : 52;
  const safeTop = Math.round(height * 0.1);
  const headerHeight = Math.round(height * (portrait ? 0.42 : 0.48));
  const themeSize = posterThemeSize(
    headline,
    width - (portrait ? 112 : 224),
    headerHeight - safeTop - brandSize * 1.2 - 52,
  );

  return (
    <AbsoluteFill className="coverSceneLayout">
      <section className="coverScene coverPage coverPage--poster">
        <header
          className="coverHeader coverHeader--poster"
          style={{ height: headerHeight, paddingTop: safeTop }}
        >
          <div className="coverMasthead">
            <h1 className="coverBrandTitle" style={{ fontSize: brandSize }}>
              {brand}
            </h1>
            <span className="coverPosterIssue">#{video.issueNumber}</span>
          </div>
          <p className="coverPosterTheme" style={{ fontSize: themeSize }}>
            {posterThemeParts(headline).map((part, index) =>
              part.money ? (
                <mark key={index}>{part.text}</mark>
              ) : (
                <React.Fragment key={index}>{part.text}</React.Fragment>
              ),
            )}
          </p>
        </header>
        <svg
          className="coverWave"
          viewBox="0 0 1200 32"
          preserveAspectRatio="none"
          aria-hidden="true"
        >
          <path
            d="M0 13 C100 23 205 23 310 12 S480 5 590 15 S800 26 970 15 S1120 4 1200 7 L1200 32 L0 32 Z"
            fill="#62645f"
          />
        </svg>
        <div className="coverCollage coverCollage--poster">
          <CoverImageBackdrop images={coverImages} portrait={portrait} />
        </div>
      </section>
      {showBottomChrome ? (
        <SceneSubtitles
          cues={video.introCues}
          fallbackText={video.introSubtitle}
          portrait={portrait}
        />
      ) : null}
    </AbsoluteFill>
  );
};

const stripIssueParen = (text: string) =>
  String(text || "")
    .replace(/[（(]\s*第\s*\d+\s*期\s*[）)]/g, "")
    .replace(/\s*\(Issue\s+\d+\)/gi, "")
    .replace(/\s+/g, " ")
    .trim();

type ImageShape = "unknown" | "landscape" | "portrait" | "tall";

const caseImageSrcs = (item: WeeklyCase) => {
  const seen = new Set<string>();
  const srcs: string[] = [];
  for (const raw of [item.image, ...(item.images || [])]) {
    const src = String(raw || "").trim();
    if (!src || seen.has(src)) {
      continue;
    }
    seen.add(src);
    srcs.push(src);
  }
  return srcs;
};

const classifyImageShape = (width: number, height: number): ImageShape => {
  if (!width || !height) {
    return "unknown";
  }
  const ratio = height / width;
  // Long X screenshots / phone captures — zoom then scroll top→bottom.
  if (ratio >= 1.35) {
    return "tall";
  }
  if (ratio > 1.12) {
    return "portrait";
  }
  return "landscape";
};

const CaseImage: React.FC<{
  src: string;
  imageScale: number;
  imageY: number;
  scrollY?: number;
  tall?: boolean;
  onBroken: () => void;
}> = ({ src, imageScale, imageY, scrollY = 0, tall = false, onBroken }) => {
  if (!src) {
    return null;
  }

  return (
    <>
      <Img
        className="caseImageBg"
        onError={(event) => {
          event.currentTarget.style.display = "none";
          onBroken();
        }}
        src={assetSrc(src)}
        style={{
          transform: `translateY(${imageY}px) scale(${imageScale})`,
        }}
      />
      <Img
        className="caseImage"
        onError={(event) => {
          event.currentTarget.style.display = "none";
          onBroken();
        }}
        src={assetSrc(src)}
        style={
          tall
            ? {
                objectFit: "cover",
                objectPosition: `center ${scrollY}%`,
                transform: `scale(${imageScale})`,
              }
            : undefined
        }
      />
    </>
  );
};

export const CaseScene: React.FC<{
  item: WeeklyCase;
  portrait?: boolean;
  locale?: "zh" | "en";
  durationInFrames: number;
  caseIndex: number;
  totalCases: number;
}> = ({
  item,
  portrait = false,
  durationInFrames,
  locale = "zh",
  caseIndex,
  totalCases,
}) => {
  const info = casePresentation(item, locale);
  const frame = useCurrentFrame();
  const meta = [item.author, item.date]
    .filter((part) => part && part !== "Unknown")
    .join(" · ");
  const images = caseImageSrcs(item);
  const sliceFrames = Math.max(
    1,
    Math.floor(durationInFrames / Math.max(images.length, 1)),
  );
  const imageIndex =
    images.length <= 1
      ? 0
      : Math.min(images.length - 1, Math.floor(frame / sliceFrames));
  const localFrame = frame - imageIndex * sliceFrames;
  const localDuration = Math.min(
    sliceFrames,
    Math.max(1, durationInFrames - imageIndex * sliceFrames),
  );
  const progress = sceneProgress(localFrame, localDuration);
  const src = images[imageIndex] || "";
  const hasImageSrc = Boolean(src);
  const selectedRecording = recordingAsset(item);
  const hasSelectedRecording = Boolean(selectedRecording);
  const [imageShape, setImageShape] = useState<ImageShape>("unknown");
  const [imageBroken, setImageBroken] = useState(false);
  const [shownSrc, setShownSrc] = useState(src);
  if (shownSrc !== src) {
    setShownSrc(src);
    setImageBroken(false);
    setImageShape("unknown");
  }

  useEffect(() => {
    if (!src || hasSelectedRecording) {
      setImageShape("unknown");
      return;
    }
    let cancelled = false;
    const handle = delayRender(`case-image-shape:${src}`);
    getImageDimensions(assetSrc(src))
      .then((dims) => {
        if (!cancelled) {
          setImageShape(classifyImageShape(dims.width, dims.height));
        }
        continueRender(handle);
      })
      .catch(() => {
        if (!cancelled) {
          // Prefer scroll over tiny contain when dimensions cannot be probed.
          setImageShape("tall");
        }
        continueRender(handle);
      });
    return () => {
      cancelled = true;
      continueRender(handle);
    };
  }, [src, hasSelectedRecording]);

  const isTall = imageShape === "tall";
  // Mild Ken Burns for normal images; tall X posts zoom in then scroll top→bottom.
  const imageScale = isTall
    ? interpolate(progress, [0, 0.1, 1], [1.05, 1.07, 1.06], clamp)
    : interpolate(progress, [0, 1], [1.04, 1.01], clamp);
  const scrollY = interpolate(
    progress,
    [0, 0.12, 0.92, 1],
    [0, 0, 100, 100],
    clamp,
  );
  const imageY = isTall ? 0 : interpolate(progress, [0, 1], [0, -16], clamp);
  const showFallbackOnly = !hasImageSrc || imageBroken;
  const stageClass = [
    "imageStage",
    showFallbackOnly ? "imageStage--empty" : "",
    !showFallbackOnly && imageShape === "tall" ? "imageStage--tall" : "",
    !showFallbackOnly && imageShape === "portrait"
      ? "imageStage--portrait"
      : "",
    !showFallbackOnly && imageShape === "landscape"
      ? "imageStage--landscape"
      : "",
  ]
    .filter(Boolean)
    .join(" ");

  return (
    <AbsoluteFill
      className={`caseSceneLayout${portrait ? "" : " caseSceneLayout--editorial"}`}
      style={portrait ? undefined : { display: "grid" }}
    >
      <div className="caseImageRegion">
        <div className={stageClass}>
          {selectedRecording ? (
            <WebsiteRecording
              asset={selectedRecording}
              frame={frame}
              fallbackSrc={src || selectedRecording.poster}
            />
          ) : !showFallbackOnly ? (
            <CaseImage
              key={src}
              src={src}
              imageScale={imageScale}
              imageY={imageY}
              scrollY={isTall ? scrollY : 0}
              tall={isTall}
              onBroken={() => setImageBroken(true)}
            />
          ) : (
            <div
              className="fallbackPoster fallbackPoster--solo"
              style={{ borderColor: item.color }}
            >
              <span style={{ color: item.color }}>{item.index}</span>
              <strong>{item.fallback || item.title}</strong>
              <small>{item.title}</small>
            </div>
          )}
        </div>
      </div>

      {portrait ? (
        <div className="caseMetaStrip">
          <div className="caseIdentity">
            <span style={{ background: item.color }}>
              {String(caseIndex + 1).padStart(2, "0")}/{totalCases}
            </span>
            <div className="caseIdentityText">
              <h2 style={{ fontSize: fitCaseTitleSize(item.title, portrait) }}>
                {cleanCaseTitle(item.title)}
              </h2>
              {meta ? <p>{meta}</p> : null}
            </div>
          </div>
          {info.metric && (
            <strong className="caseMetric" style={{ color: item.color }}>
              {info.metric.value}
              {info.metric.unit ? ` ${info.metric.unit}` : ""}
            </strong>
          )}
        </div>
      ) : (
        <aside
          className="caseEditorial"
          style={{ "--case-accent": item.color } as React.CSSProperties}
        >
          <div className="caseCounter">
            <strong>
              {String(caseIndex + 1).padStart(2, "0")} /{" "}
              {String(totalCases).padStart(2, "0")}
            </strong>
            <span>
              {locale === "en" ? "Indie maker highlights" : "独立开发案例精选"}
            </span>
          </div>
          <h2
            style={{
              fontSize:
                info.title.length > 36 ? 32 : info.title.length > 18 ? 42 : 58,
            }}
          >
            {info.title}
          </h2>
          {info.description && (
            <p
              className="caseDescription"
              style={{ fontSize: info.description.length > 70 ? 24 : 28 }}
            >
              {info.description}
            </p>
          )}
          {info.metric ? (
            <div className="caseMetricBlock">
              <p>{info.metric.label}</p>
              <strong
                style={{
                  fontSize:
                    info.metric.value.length > 18
                      ? 32
                      : info.metric.value.length > 10
                        ? 44
                        : 72,
                }}
              >
                {info.metric.value}
              </strong>
              {info.metric.unit && <span>{info.metric.unit}</span>}
            </div>
          ) : info.highlights.length > 0 ? (
            <div className="caseHighlights">
              <p>{locale === "en" ? "Product highlights" : "内容亮点"}</p>
              {info.highlights.map((text) => (
                <div key={text}>{text}</div>
              ))}
            </div>
          ) : null}
          {meta && <p className="caseAttribution">{meta}</p>}
        </aside>
      )}

      <SceneSubtitles
        cues={item.cues}
        fallbackText={item.subtitle}
        portrait={portrait}
      />
    </AbsoluteFill>
  );
};

const ClosingScene: React.FC<{
  video: WeeklyVideoProps;
  portrait?: boolean;
}> = ({ video, portrait = false }) => {
  const frame = useCurrentFrame();
  const { durationInFrames } = useVideoConfig();
  const edited = typeof video.closingCta === "string";
  const { summary, cta } = edited
    ? { summary: video.closingSummary ?? "", cta: video.closingCta ?? "" }
    : splitClosingSummaryAndCta(video.closingSubtitle);
  const summaryText = edited ? summary : summary || video.closingSubtitle;
  const ctaText = edited ? cta : cta || FIXED_CLOSING_NARRATION;
  const closingSize = fitCoverTitleSize(summaryText, portrait);

  return (
    <AbsoluteFill className="closingSceneLayout">
      <section
        className="closingScene"
        style={{ opacity: fade(frame, 0, durationInFrames) }}
      >
        <p className="closingLabel">{video.closingTitle}</p>
        <h2
          style={{
            fontSize: Math.max(
              portrait ? 40 : 48,
              Math.min(portrait ? 64 : 94, closingSize),
            ),
          }}
        >
          {summaryText}
        </h2>
        <p
          className="closingCta"
          style={portrait ? { fontSize: 26 } : undefined}
        >
          {ctaText}
        </p>
      </section>
      <SceneSubtitles
        cues={video.closingCues}
        fallbackText={video.closingSubtitle}
        portrait={portrait}
      />
    </AbsoluteFill>
  );
};

export const MyComponent: React.FC<WeeklyVideoProps> = (props) => {
  const { width, height } = useVideoConfig();
  const video = normalizeVideoProps(props);
  const format = getVideoFormat(video.aspect);
  const portrait = height > width || format.id === "portrait";
  const template = getVideoTemplate(video.templateId);
  const themedVideo: WeeklyVideoProps = {
    ...video,
    templateId: template.id,
    aspect: format.id,
    cases: video.cases.map((item, index) => ({
      ...item,
      color: template.caseColors[index % template.caseColors.length],
    })),
  };
  const segments = buildSceneSegments(themedVideo);
  const synthesized = hasSynthesizedTimeline(themedVideo);
  const continuous = Boolean(themedVideo.narrationAudioSrc);

  return (
    <AbsoluteFill
      className="scene"
      data-template={template.id}
      data-aspect={portrait ? "portrait" : "landscape"}
    >
      {themedVideo.narrationAudioSrc ? (
        <Audio src={assetSrc(themedVideo.narrationAudioSrc)} volume={0.95} />
      ) : !synthesized && themedVideo.audioSrc ? (
        <Audio src={assetSrc(themedVideo.audioSrc)} volume={0.95} />
      ) : null}
      <AbsoluteFill className="softBackdrop" />
      <Header video={themedVideo} />

      {segments.map((segment) => {
        if (segment.type === "intro") {
          return (
            <Sequence
              key={segment.id}
              from={segment.startFrame}
              durationInFrames={segment.durationFrames}
            >
              {!continuous && themedVideo.introAudioSrc ? (
                <Audio
                  src={assetSrc(themedVideo.introAudioSrc)}
                  volume={0.95}
                />
              ) : null}
              <CoverScene video={themedVideo} portrait={portrait} />
            </Sequence>
          );
        }

        if (segment.type === "case" && segment.caseIndex !== undefined) {
          const item = themedVideo.cases[segment.caseIndex];
          return (
            <Sequence
              key={segment.id}
              from={segment.startFrame}
              durationInFrames={segment.durationFrames}
            >
              {!continuous && item.audioSrc ? (
                <Audio src={assetSrc(item.audioSrc)} volume={0.95} />
              ) : null}
              <CaseScene
                item={item}
                caseIndex={segment.caseIndex}
                totalCases={themedVideo.cases.length}
                portrait={portrait}
                locale={video.locale}
                durationInFrames={segment.durationFrames}
              />
            </Sequence>
          );
        }

        return (
          <Sequence
            key={segment.id}
            from={segment.startFrame}
            durationInFrames={segment.durationFrames}
          >
            {!continuous && themedVideo.closingAudioSrc ? (
              <Audio
                src={assetSrc(themedVideo.closingAudioSrc)}
                volume={0.95}
              />
            ) : null}
            <ClosingScene video={themedVideo} portrait={portrait} />
          </Sequence>
        );
      })}
    </AbsoluteFill>
  );
};
