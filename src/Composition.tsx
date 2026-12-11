import React from "react";
import {
  AbsoluteFill,
  Audio,
  Composition,
  Sequence,
  useVideoConfig,
  type CalculateMetadataFunction,
} from "remotion";
import {
  buildSceneSegments,
  defaultVideoProps,
  getDurationInFrames,
  hasSynthesizedTimeline,
  normalizeVideoProps,
  type WeeklyVideoProps,
} from "./videoData";
import { getVideoTemplate } from "./videoTemplates";
import { getVideoFormat } from "./videoFormats";
import { CoverScene } from "./weekly/CoverScene";
import { CaseScene } from "./weekly/CaseScene";
import { ClosingScene } from "./weekly/ClosingScene";
import {
  assetSrc,
  fitCaseTitleSize,
  fitCoverTitleSize,
  fitSubtitleSize,
  Header,
} from "./weekly/sceneShared";

export {
  assetSrc,
  CaseScene,
  fitCaseTitleSize,
  fitCoverTitleSize,
  fitSubtitleSize,
};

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
