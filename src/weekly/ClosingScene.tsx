import React from "react";
import { AbsoluteFill, useCurrentFrame, useVideoConfig } from "remotion";
import type { WeeklyVideoProps } from "../videoData";
import {
  FIXED_CLOSING_NARRATION,
  splitClosingSummaryAndCta,
} from "../narrationScript";
import { fade, fitCoverTitleSize, SceneSubtitles } from "./sceneShared";

export const ClosingScene: React.FC<{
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
