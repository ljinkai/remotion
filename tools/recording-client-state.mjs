import { normalizeProductUrl } from "./recording-media.mjs";
export const recordingFingerprint = (value) => {
  const text = typeof value === "string" ? value : JSON.stringify(value);
  let a = 2166136261,
    b = 5381;
  for (const char of text) {
    a = Math.imul(a ^ char.charCodeAt(0), 16777619);
    b = Math.imul(b, 33) ^ char.charCodeAt(0);
  }
  return `${(a >>> 0).toString(36)}-${(b >>> 0).toString(36)}-${text.length}`;
};
const identity = (item) =>
  recordingFingerprint([
    item.title,
    item.sourceIdentity || item.sourceBody || "",
    item.productUrl || "",
  ]);
const randomCaseId = () => {
  if (globalThis.crypto?.randomUUID) return globalThis.crypto.randomUUID();
  const bytes = globalThis.crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 15) | 64;
  bytes[8] = (bytes[8] & 63) | 128;
  const hex = [...bytes]
    .map((value) => value.toString(16).padStart(2, "0"))
    .join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
};
export const reconcileRecordingCases = (
  cases,
  previous = [],
  uuid = randomCaseId,
) => {
  const counts = new Map();
  for (const item of cases) {
    const key = item.caseId || identity(item);
    counts.set(key, (counts.get(key) || 0) + 1);
  }
  return cases.map((item) => {
    const key = item.caseId || identity(item);
    const matches = previous.filter((row) =>
      item.caseId ? row.caseId === item.caseId : row.identity === key,
    );
    const unique = counts.get(key) === 1 && matches.length === 1;
    const old = unique ? matches[0] : null;
    const productUrl = item.productUrl || old?.productUrl || "";
    const sourceRevision = recordingFingerprint([identity(item), productUrl]);
    const valid = old?.sourceRevision === sourceRevision;
    return {
      ...(valid ? old : {}),
      caseId:
        counts.get(key) === 1 ? item.caseId || old?.caseId || uuid() : uuid(),
      identity: identity(item),
      productUrl,
      sourceRevision,
      generation: valid ? old.generation || 0 : 0,
      visualMode: valid ? old.visualMode || "screenshot" : "screenshot",
      ...(valid
        ? {
            selectedRecording:
              old.selectedRecording ||
              (old.visualMode === "recording" ? old.recording : null),
          }
        : {
            recording: null,
            selectedRecording: null,
            jobId: null,
            status: null,
          }),
    };
  });
};
export const updateRecordingUrl = (row, value) => {
  const productUrl = normalizeProductUrl(value);
  return {
    ...row,
    productUrl,
    sourceRevision: recordingFingerprint([row.identity, productUrl]),
    generation: (row.generation || 0) + 1,
    recording: null,
    selectedRecording: null,
    visualMode: "screenshot",
    status: null,
    jobId: null,
  };
};
export const applyRecordingJob = (rows, job) =>
  rows.map((row) => {
    const result = job.items?.find(
      (item) =>
        item.caseId === row.caseId &&
        item.sourceRevision === row.sourceRevision &&
        item.productUrl === row.productUrl &&
        item.generation === row.generation &&
        row.jobId === job.jobId,
    );
    if (!result) return row;
    return {
      ...row,
      status: result.status,
      error: result.error,
      ...(result.asset ? { recording: result.asset } : {}),
    };
  });
