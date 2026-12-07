/** Shared, deterministic media policy used by the Player, planner and exporter. */
export const normalizeProductUrl = (input) => {
  try {
    const url = new URL(String(input || "").trim());
    if (
      !["http:", "https:"].includes(url.protocol) ||
      url.username ||
      url.password
    )
      return "";
    url.hash = "";
    return url.href;
  } catch {
    return "";
  }
};
export const recordingAsset = (item) => {
  const asset = item?.recording;
  if (
    item?.visualMode !== "recording" ||
    !asset ||
    asset.status !== "ready" ||
    !/^[a-zA-Z0-9_-]{8,100}$/.test(asset.assetId || "") ||
    !Number.isInteger(asset.revision) ||
    asset.revision < 1 ||
    !Number.isFinite(asset.durationMs) ||
    asset.durationMs <= 0 ||
    asset.durationMs > 21000 ||
    asset.muted !== true
  )
    return null;
  if (
    !normalizeProductUrl(item.productUrl) ||
    normalizeProductUrl(item.productUrl) !==
      normalizeProductUrl(asset.sourceUrl)
  )
    return null;
  const preview = `/api/website-recording/assets/${asset.assetId}/clip.mp4`;
  const render = `generated/website-recordings/${asset.assetId}/clip.mp4`;
  if (asset.src !== preview && asset.src !== render) return null;
  const poster =
    asset.src === preview
      ? `/api/website-recording/assets/${asset.assetId}/poster.jpg`
      : `generated/website-recordings/${asset.assetId}/poster.jpg`;
  if (asset.poster !== poster) return null;
  if (asset.renderSrc !== render) return null;
  return asset;
};
export const recordingElement = (item) => {
  const asset = recordingAsset(item);
  return asset
    ? {
        type: "video",
        assetId: asset.assetId,
        revision: asset.revision,
        src: asset.src,
        poster: asset.poster,
        durationMs: asset.durationMs,
        fallbackSrc: item.image || asset.poster,
        mediaStartMs: 0,
        playbackGroupId: `${item.caseId || item.index}:${asset.assetId}:${asset.revision}`,
      }
    : null;
};
export const planRecordingBeats = (beats, props) => {
  const played = new Map();
  return beats.map((beat) => {
    const item = Number.isInteger(beat.caseIndex)
      ? props?.cases?.[beat.caseIndex]
      : null;
    const expected = recordingElement(item);
    const hasVideo =
      expected &&
      beat.elements?.some(
        (element) =>
          element.type === "video" && element.assetId === expected.assetId,
      );
    if (!hasVideo) return beat;
    const offset = played.get(expected.playbackGroupId) || 0;
    played.set(
      expected.playbackGroupId,
      offset + Math.max(0, (beat.endMs || 0) - (beat.startMs || 0)),
    );
    return {
      ...beat,
      elements: beat.elements.map((element) =>
        element.type === "video"
          ? { ...expected, mediaStartMs: offset }
          : element,
      ),
    };
  });
};
