export const MAX_SUBTITLE_CHARS: number;
export const HARD_SUBTITLE_CHARS: number;

export type BreakToken = {
  type: "latin" | "cjk" | "space";
  text: string;
};

export type ProvisionalCue = {
  text: string;
  startMs: number;
  endMs: number;
};

export type WordBoundaryLike = {
  text?: string;
  audioOffsetMs?: number;
  durationMs?: number;
  boundaryType?: number;
  /** UTF-16 offset into the spoken string (`narrationForSpeech`). */
  textOffset?: number;
  wordLength?: number;
};

export function charLen(text: string): number;
export function stripSubtitlePunctuation(text: string): string;
export function tokenizeSubtitleAtoms(text: string): BreakToken[];
export function repairBrokenLatinLines(lines: string[]): string[];
export function mergeSubtitleSegments(segments: string[]): string[];
export function splitSubtitleLines(raw: string): string[];
export function buildProvisionalCues(
  raw: string,
  durationMs: number,
): ProvisionalCue[];
export function speechLineRanges(
  lines: string[],
): Array<{ start: number; end: number }>;
export function buildTimedSubtitleCues(
  raw: string,
  durationMs: number,
  boundaries?: WordBoundaryLike[],
): ProvisionalCue[];
export function ensureSingleLineCues(
  cues: ProvisionalCue[] | undefined,
  fallbackRaw: string,
  durationMs: number,
): ProvisionalCue[];
export function narrationForSpeech(raw: string): string;
export function optimizeNarrationForSubtitles(raw: string): string;
