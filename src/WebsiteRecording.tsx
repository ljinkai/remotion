import React, { useState } from "react";
import {
  Img,
  OffthreadVideo,
  Sequence,
  staticFile,
  useCurrentFrame,
  useVideoConfig,
} from "remotion";
import type { WebsiteRecordingAsset } from "./recordingTypes";
const mediaSrc = (src: string) =>
  /^(https?:|data:|blob:|\/)/.test(src) ? src : staticFile(src);
/** Timeline-driven and silent: source time never follows wall-clock playback. */
export const WebsiteRecording: React.FC<{
  asset: Pick<WebsiteRecordingAsset, "src" | "poster" | "durationMs">;
  frame: number;
  mediaStartMs?: number;
  fallbackSrc?: string;
}> = ({ asset, frame, mediaStartMs = 0, fallbackSrc }) => {
  const currentFrame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const [failedSrc, setFailedSrc] = useState("");
  const [failedImage, setFailedImage] = useState("");
  const failed = failedSrc === asset.src;
  const ended = mediaStartMs + (frame * 1000) / fps >= asset.durationMs;
  const image = fallbackSrc && failedImage !== fallbackSrc ? fallbackSrc : asset.poster;
  if (failed || ended)
    return image ? (
      <Img
        src={mediaSrc(image)}
        onError={image !== asset.poster ? () => setFailedImage(image) : undefined}
        style={{ width: "100%", height: "100%", objectFit: "contain" }}
      />
    ) : null;
  return (
    <Sequence from={currentFrame - frame} layout="none">
      <OffthreadVideo
        src={mediaSrc(asset.src)}
        muted
        playbackRate={1}
        trimBefore={Math.floor((mediaStartMs * fps) / 1000)}
        onError={() => setFailedSrc(asset.src)}
        style={{ width: "100%", height: "100%", objectFit: "contain" }}
      />
    </Sequence>
  );
};
