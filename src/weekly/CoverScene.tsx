import React from "react";
import {
  AbsoluteFill,
  Img,
  interpolate,
  useCurrentFrame,
  useVideoConfig,
} from "remotion";
import { usePosterFont } from "../usePosterFont";
import {
  posterThemeParts,
  posterThemeSize,
  posterThemeText,
} from "../coverPoster";
import type { WeeklyVideoProps } from "../videoData";
import { assetSrc, clamp, SceneSubtitles } from "./sceneShared";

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
      top: "3%",
      left: "3%",
      width: "94%",
      height: "94%",
      driftX: 6,
      driftY: -10,
      z: 1,
    },
  ],
  2: [
    {
      top: "2%",
      left: "3%",
      width: "94%",
      height: "46%",
      driftX: -6,
      driftY: 8,
      z: 2,
    },
    {
      top: "51%",
      left: "3%",
      width: "94%",
      height: "46%",
      driftX: 6,
      driftY: -8,
      z: 1,
    },
  ],
  3: [
    {
      top: "2%",
      left: "3%",
      width: "94%",
      height: "49%",
      driftX: -6,
      driftY: 8,
      z: 2,
    },
    {
      top: "54%",
      left: "3%",
      width: "45.5%",
      height: "43%",
      driftX: -6,
      driftY: 6,
      z: 1,
    },
    {
      top: "54%",
      left: "51.5%",
      width: "45.5%",
      height: "43%",
      driftX: 6,
      driftY: -6,
      z: 1,
    },
  ],
  4: [
    {
      top: "2%",
      left: "2%",
      width: "47.5%",
      height: "46%",
      driftX: -5,
      driftY: 5,
      z: 1,
    },
    {
      top: "5%",
      left: "51.5%",
      width: "46.5%",
      height: "43%",
      driftX: 5,
      driftY: -5,
      z: 2,
    },
    {
      top: "51%",
      left: "2%",
      width: "46.5%",
      height: "44%",
      driftX: -5,
      driftY: -4,
      z: 3,
    },
    {
      top: "50%",
      left: "50.5%",
      width: "47.5%",
      height: "47%",
      driftX: 5,
      driftY: 6,
      z: 4,
    },
  ],
};

const stripIssueParen = (text: string) =>
  String(text || "")
    .replace(/[（(]\s*第\s*\d+\s*期\s*[）)]/g, "")
    .replace(/\s*\(Issue\s+\d+\)/gi, "")
    .replace(/\s+/g, " ")
    .trim();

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

export const CoverScene: React.FC<{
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
  const issueSize = portrait ? 48 : 64;
  const safeTop = Math.round(height * 0.1);
  const headerHeight = Math.round(height * (portrait ? 0.42 : 0.48));
  const mastheadHeight = Math.max(brandSize * 1.15, issueSize);
  const themeSize = posterThemeSize(
    headline,
    width - (portrait ? 112 : 224),
    Math.max(120, headerHeight - safeTop - mastheadHeight - 24 - 28),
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
            fill="var(--poster-collage-top, #62645f)"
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
