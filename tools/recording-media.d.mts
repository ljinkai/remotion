import type { WebsiteRecordingAsset } from "../src/recordingTypes";
import type { HostBeat } from "../src/host-explainer/hostTypes";
export function normalizeProductUrl(input: unknown): string;
export function recordingAsset(item: unknown): WebsiteRecordingAsset | null;
export function recordingElement(
  item: unknown,
): import("../src/host-explainer/hostTypes").HostElement | null;
export function planRecordingBeats<T extends HostBeat>(
  beats: T[],
  props: unknown,
): T[];
