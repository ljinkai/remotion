import React, { useState } from "react";
import {
  Img,
  Loop,
  OffthreadVideo,
  Sequence,
  staticFile,
  useCurrentFrame,
  useVideoConfig,
} from "remotion";
import type { WebsiteRecordingAsset } from "./recordingTypes";

const mediaSrc = (src: string) =>
  /^(https?:|data:|blob:|\/)/.test(src) ? src : staticFile(src);

const displayHostname = (raw?: string) => {
  if (!raw) {
    return "";
  }
  try {
    return new URL(raw).hostname.replace(/^www\./, "");
  } catch {
    return "";
  }
};

/** Timeline-driven and silent: loops smoothly instead of cutting back to a static screenshot. */
export const WebsiteRecording: React.FC<{
  asset: Pick<WebsiteRecordingAsset, "src" | "poster" | "durationMs"> & {
    sourceUrl?: string;
  };
  frame: number;
  mediaStartMs?: number;
  fallbackSrc?: string;
}> = ({ asset, frame, mediaStartMs = 0, fallbackSrc }) => {
  const currentFrame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const [failedSrc, setFailedSrc] = useState("");
  const [failedImage, setFailedImage] = useState("");
  const failed = failedSrc === asset.src;
  const image =
    fallbackSrc && failedImage !== fallbackSrc ? fallbackSrc : asset.poster;
  const host = displayHostname(asset.sourceUrl);

  if (failed) {
    return image ? (
      <Img
        src={mediaSrc(image)}
        onError={
          image !== asset.poster ? () => setFailedImage(image) : undefined
        }
        style={{ width: "100%", height: "100%", objectFit: "contain" }}
      />
    ) : null;
  }

  const clipDurationMs = Math.max(1000, Number(asset.durationMs) || 16000);
  const clipFrames = Math.max(1, Math.floor((clipDurationMs * fps) / 1000));
  const startOffsetMs =
    ((mediaStartMs % clipDurationMs) + clipDurationMs) % clipDurationMs;
  const trimBefore = Math.floor((startOffsetMs * fps) / 1000);

  return (
    <div
      style={{
        position: "relative",
        width: "100%",
        height: "100%",
        overflow: "hidden",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        padding: 16,
      }}
    >
      {asset.poster ? (
        <Img
          src={mediaSrc(asset.poster)}
          style={{
            position: "absolute",
            inset: 0,
            width: "100%",
            height: "100%",
            objectFit: "cover",
            filter: "blur(26px) brightness(0.55) saturate(1.12)",
            transform: "scale(1.08)",
            opacity: 0.78,
          }}
        />
      ) : null}

      <div
        style={{
          position: "relative",
          zIndex: 2,
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          borderRadius: 14,
          overflow: "hidden",
          background: "#0c1017",
          border: "1px solid rgba(255, 255, 255, 0.16)",
          boxShadow: "0 20px 60px rgba(0, 0, 0, 0.48)",
        }}
      >
        <div
          style={{
            flex: "0 0 auto",
            height: 34,
            padding: "0 14px",
            display: "flex",
            alignItems: "center",
            gap: 10,
            background: "linear-gradient(180deg, #1b222e 0%, #141923 100%)",
            borderBottom: "1px solid rgba(255, 255, 255, 0.08)",
          }}
        >
          <span style={{ display: "inline-flex", gap: 6, flexShrink: 0 }}>
            <i
              style={{
                width: 10,
                height: 10,
                borderRadius: "50%",
                background: "#ff5f57",
                display: "block",
              }}
            />
            <i
              style={{
                width: 10,
                height: 10,
                borderRadius: "50%",
                background: "#febc2e",
                display: "block",
              }}
            />
            <i
              style={{
                width: 10,
                height: 10,
                borderRadius: "50%",
                background: "#28c840",
                display: "block",
              }}
            />
          </span>
          {host ? (
            <span
              style={{
                flex: 1,
                minWidth: 0,
                maxWidth: 420,
                margin: "0 auto",
                padding: "3px 12px",
                borderRadius: 999,
                background: "rgba(255, 255, 255, 0.08)",
                color: "rgba(255, 255, 255, 0.78)",
                fontSize: 13,
                fontWeight: 600,
                textAlign: "center",
                whiteSpace: "nowrap",
                overflow: "hidden",
                textOverflow: "ellipsis",
              }}
            >
              {host}
            </span>
          ) : null}
        </div>

        <div
          style={{
            position: "relative",
            flex: 1,
            minHeight: 0,
            background: "#090c12",
          }}
        >
          <Sequence from={currentFrame - frame} layout="none">
            <Loop durationInFrames={clipFrames} layout="none">
              <OffthreadVideo
                src={mediaSrc(asset.src)}
                muted
                playbackRate={1}
                trimBefore={trimBefore}
                onError={() => setFailedSrc(asset.src)}
                style={{ width: "100%", height: "100%", objectFit: "contain" }}
              />
            </Loop>
          </Sequence>
        </div>
      </div>
    </div>
  );
};
