export type WebsiteRecordingAsset = {
  assetId: string;
  revision: number;
  status: "ready";
  sourceUrl: string;
  viewportPreset: "desktop" | "mobile";
  width: number;
  height: number;
  durationMs: number;
  fps: number;
  muted: true;
  src: string;
  poster: string;
  renderSrc: string;
  renderPoster: string;
  expiresAt?: string;
};
export type RecordingCaseFields = {
  caseId?: string;
  productUrl?: string;
  productUrlCandidates?: string[];
  sourceIdentity?: string;
  sourceRevision?: string;
  visualMode?: "screenshot" | "recording";
  recording?: WebsiteRecordingAsset;
};
