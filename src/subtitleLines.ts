/**
 * Re-exports the shared subtitle line splitting & cue timing module so both
 * Remotion (`src/`) and Node/workbench (`tools/`) share a single implementation.
 */
export {
  MAX_SUBTITLE_CHARS,
  HARD_SUBTITLE_CHARS,
  charLen,
  stripSubtitlePunctuation,
  tokenizeSubtitleAtoms,
  repairBrokenLatinLines,
  mergeSubtitleSegments,
  splitSubtitleLines,
  buildProvisionalCues,
  speechLineRanges,
  buildTimedSubtitleCues,
  ensureSingleLineCues,
  narrationForSpeech,
  optimizeNarrationForSubtitles,
} from "../tools/subtitle-lines.mjs";

export type {
  BreakToken,
  ProvisionalCue,
  WordBoundaryLike,
} from "../tools/subtitle-lines.mjs";
