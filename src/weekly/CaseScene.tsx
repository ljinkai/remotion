import React, { useEffect, useState } from "react";
import { getImageDimensions } from "@remotion/media-utils";
import {
  AbsoluteFill,
  Easing,
  Img,
  continueRender,
  delayRender,
  interpolate,
  useCurrentFrame,
} from "remotion";
import { casePresentation, cleanCaseTitle } from "../casePresentation";
import { WebsiteRecording } from "../WebsiteRecording";
import { recordingAsset } from "../../tools/recording-media.mjs";
import type { WeeklyCase } from "../videoData";
import {
  assetSrc,
  clamp,
  fitCaseTitleSize,
  sceneProgress,
  SceneSubtitles,
} from "./sceneShared";

type ImageShape = "unknown" | "landscape" | "portrait" | "tall";
type ImageMetrics = { shape: ImageShape; ratio: number };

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

const classifyImageMetrics = (width: number, height: number): ImageMetrics => {
  if (!width || !height) {
    return { shape: "unknown", ratio: 1 };
  }
  const ratio = height / width;
  // Long X screenshots / phone captures — step-and-hold scroll top→bottom.
  if (ratio >= 1.35) {
    return { shape: "tall", ratio };
  }
  if (ratio > 1.12) {
    return { shape: "portrait", ratio };
  }
  return { shape: "landscape", ratio };
};

const isDualColumnCard = (src: string, metrics: ImageMetrics) =>
  /translation-card/i.test(src) ||
  (metrics.shape === "portrait" && metrics.ratio >= 1.15 && metrics.ratio <= 1.28);

/** Step-and-hold eased scroll curve so viewers can read paragraphs instead of chasing linear motion. */
const stepHoldScroll = (progress: number, maxPercent: number) => {
  const mid = Math.round(maxPercent * 0.48);
  const ease = Easing.inOut(Easing.cubic);
  if (progress <= 0.18) return 0;
  if (progress <= 0.36) {
    return interpolate(progress, [0.18, 0.36], [0, mid], {
      ...clamp,
      easing: ease,
    });
  }
  if (progress <= 0.58) return mid;
  if (progress <= 0.76) {
    return interpolate(progress, [0.58, 0.76], [mid, maxPercent], {
      ...clamp,
      easing: ease,
    });
  }
  return maxPercent;
};

const PLACEHOLDER_TAG = /^(?:精选|featured|精选案例|unknown|n\/?a|暂无|无)$/i;

const cleanTagLabel = (raw?: string) => {
  const text = String(raw || "").trim();
  return text && !PLACEHOLDER_TAG.test(text) ? text : "";
};

const displayDomain = (raw?: string) => {
  if (!raw) return "";
  try {
    return new URL(raw).hostname.replace(/^www\./, "");
  } catch {
    return "";
  }
};

const fallbackTakeaway = (subtitle: string, title: string) => {
  const cleaned = String(subtitle || "")
    .replace(/\n+/g, " ")
    .replace(/^\s*第[一二三四五六七八九十\d]+条[，,、：:\s]*/, "")
    .trim();
  if (!cleaned) return "";
  const escaped = title.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const stripped = cleaned
    .replace(new RegExp(`^${escaped}[，,。.：:\\s]*`, "i"), "")
    .trim();
  return stripped || cleaned;
};

const staggerStyle = (
  frame: number,
  start: number,
  end: number,
): React.CSSProperties => {
  const opacity = interpolate(frame, [start, end], [0, 1], clamp);
  const y = interpolate(frame, [start, end], [14, 0], {
    ...clamp,
    easing: Easing.out(Easing.cubic),
  });
  return { opacity, transform: `translateY(${y}px)` };
};

const CaseImage: React.FC<{
  src: string;
  imageScale: number;
  imageY: number;
  scrollY?: number;
  tall?: boolean;
  focusStyle?: React.CSSProperties;
  onBroken: () => void;
}> = ({
  src,
  imageScale,
  imageY,
  scrollY = 0,
  tall = false,
  focusStyle,
  onBroken,
}) => {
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
            : focusStyle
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
  const [imageMetrics, setImageMetrics] = useState<ImageMetrics>({
    shape: "unknown",
    ratio: 1,
  });
  const [imageBroken, setImageBroken] = useState(false);
  const [shownSrc, setShownSrc] = useState(src);
  if (shownSrc !== src) {
    setShownSrc(src);
    setImageBroken(false);
    setImageMetrics({ shape: "unknown", ratio: 1 });
  }

  useEffect(() => {
    if (!src || hasSelectedRecording) {
      setImageMetrics({ shape: "unknown", ratio: 1 });
      return;
    }
    let cancelled = false;
    const handle = delayRender(`case-image-shape:${src}`);
    getImageDimensions(assetSrc(src))
      .then((dims) => {
        if (!cancelled) {
          setImageMetrics(classifyImageMetrics(dims.width, dims.height));
        }
        continueRender(handle);
      })
      .catch(() => {
        if (!cancelled) {
          // Prefer scroll over tiny contain when dimensions cannot be probed.
          setImageMetrics({ shape: "tall", ratio: 2 });
        }
        continueRender(handle);
      });
    return () => {
      cancelled = true;
      continueRender(handle);
    };
  }, [src, hasSelectedRecording]);

  const imageShape = imageMetrics.shape;
  const isTall = imageShape === "tall";
  const dualColumn = !isTall && isDualColumnCard(src, imageMetrics);
  // Single-column tall X/Reddit screenshots: step-and-hold scroll top→bottom.
  const imageScale = isTall
    ? interpolate(progress, [0, 0.12, 1], [1.03, 1.05, 1.06], clamp)
    : interpolate(progress, [0, 1], [1.04, 1.01], clamp);
  const maxTallScroll = imageMetrics.ratio >= 2.2 ? 86 : 96;
  const scrollY = isTall ? stepHoldScroll(progress, maxTallScroll) : 0;
  const imageY = isTall ? 0 : interpolate(progress, [0, 1], [0, -16], clamp);

  // Dual-column translation cards: overview briefly, then push into the active language column.
  let focusStyle: React.CSSProperties | undefined;
  if (dualColumn) {
    const ease = Easing.inOut(Easing.cubic);
    if (portrait) {
      const zoom = interpolate(progress, [0, 0.12, 0.24, 1], [1, 1, 1.94, 1.94], {
        ...clamp,
        easing: ease,
      });
      const panProgress = interpolate(progress, [0.24, 1], [0, 1], clamp);
      const panY = stepHoldScroll(panProgress, 64);
      focusStyle = {
        transformOrigin: locale === "en" ? "1% 0%" : "99% 0%",
        transform: `translateY(${-panY}%) scale(${zoom})`,
      };
    } else {
      const zoom = interpolate(progress, [0, 0.14, 0.28, 1], [1, 1, 1.18, 1.18], {
        ...clamp,
        easing: ease,
      });
      const panProgress = interpolate(progress, [0.28, 1], [0, 1], clamp);
      const panY = stepHoldScroll(panProgress, 14);
      focusStyle = {
        transformOrigin: "50% 4%",
        transform: `translateY(${-panY}%) scale(${zoom})`,
      };
    }
  }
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
              focusStyle={focusStyle}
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
          {totalCases > 1 ? (
            <div className="caseStepBar" aria-hidden="true">
              {Array.from({ length: totalCases }, (_, idx) => (
                <span
                  key={idx}
                  className={
                    idx === caseIndex
                      ? "caseStepDot caseStepDot--active"
                      : idx < caseIndex
                        ? "caseStepDot caseStepDot--done"
                        : "caseStepDot"
                  }
                />
              ))}
            </div>
          ) : null}
          {cleanTagLabel(item.fallback) ? (
            <span
              className="caseTagPill"
              style={staggerStyle(frame, 0, 10)}
            >
              {cleanTagLabel(item.fallback)}
            </span>
          ) : null}
          <h2
            style={{
              ...staggerStyle(frame, 0, 12),
              fontSize:
                info.title.length > 28 ? 32 : info.title.length > 14 ? 42 : 52,
            }}
          >
            {info.title}
          </h2>
          {info.metric ? (
            <div
              className="caseMetricBlock"
              style={staggerStyle(frame, 4, 15)}
            >
              <p>{info.metric.label}</p>
              <strong
                style={{
                  fontSize:
                    info.metric.value.length > 18
                      ? 32
                      : info.metric.value.length > 10
                        ? 44
                        : 66,
                }}
              >
                {info.metric.value}
              </strong>
              {info.metric.unit && <span>{info.metric.unit}</span>}
            </div>
          ) : null}
          {(() => {
            const desc =
              info.description ||
              (!info.highlights.length
                ? fallbackTakeaway(item.subtitle, info.title)
                : "");
            return desc ? (
              <div
                className="caseTakeawayBlock"
                style={staggerStyle(frame, 8, 18)}
              >
                <p className="caseSectionLabel">
                  {locale === "en" ? "Core takeaway" : "核心看点"}
                </p>
                <p
                  className="caseDescription"
                  style={{ fontSize: desc.length > 70 ? 22 : 25 }}
                >
                  {desc}
                </p>
              </div>
            ) : null;
          })()}
          {info.highlights.length > 0 ? (
            <div
              className="caseHighlights"
              style={staggerStyle(frame, 10, 20)}
            >
              <p>{locale === "en" ? "Product highlights" : "内容亮点"}</p>
              {info.highlights.map((text) => (
                <div key={text}>{text}</div>
              ))}
            </div>
          ) : null}
          {(meta || displayDomain(item.productUrl)) && (
            <div className="caseAttribution">
              {meta ? <span>{meta}</span> : null}
              {displayDomain(item.productUrl) ? (
                <span className="caseAttributionDomain">
                  {displayDomain(item.productUrl)}
                </span>
              ) : null}
            </div>
          )}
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
