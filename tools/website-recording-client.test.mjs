import test from "node:test";
import assert from "node:assert/strict";
import { build } from "esbuild";
import {
  applyRecordingJob,
  reconcileRecordingCases,
  updateRecordingUrl,
} from "./recording-client-state.mjs";
import { recordingAsset, planRecordingBeats } from "./recording-media.mjs";
import { enrichBeatScenes, assignBeatTiming } from "./beat-spec.mjs";
const asset = {
  assetId: "capture-1234",
  revision: 1,
  status: "ready",
  sourceUrl: "https://product.example/",
  viewportPreset: "desktop",
  width: 1440,
  height: 900,
  durationMs: 16000,
  fps: 30,
  muted: true,
  src: "/api/website-recording/assets/capture-1234/clip.mp4",
  poster: "/api/website-recording/assets/capture-1234/poster.jpg",
  renderSrc: "generated/website-recordings/capture-1234/clip.mp4",
  renderPoster: "generated/website-recordings/capture-1234/poster.jpg",
};
const item = {
  caseId: "case-a",
  title: "Product",
  productUrl: "https://product.example/",
  visualMode: "recording",
  recording: asset,
  image: "original.png",
  sourceBody: "A product for teams",
  metric: "Featured",
};
const beat = (
  say,
  scene = "product",
  elements = [{ type: "image", src: "original.png" }],
) => ({
  say,
  section: "case",
  caseIndex: 0,
  scene,
  elements,
  headline: say,
  accent: "",
  host: "point",
});
let uuid = 0;
const newId = () => `case-${++uuid}`;
test("parser separates product URL and candidate links from spoken body in zh and en", async () => {
  const bundle = await build({
    entryPoints: ["src/markdown.ts"],
    bundle: true,
    write: false,
    format: "esm",
    platform: "node",
  });
  const runtime = await import(
    `data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].text).toString("base64")}`
  );
  for (const field of ["产品网址", "Product URL"]) {
    const parsed = runtime.parseMarkdownToVideo(
      `# Weekly\n\n## Product\n${field}: https://product.example/#features\nCase ID: explicit-id\n[Author](https://social.example/author)\nUseful product.\n\n## Takeaway\nA takeaway.`,
    );
    assert.equal(parsed.cases[0].productUrl, "https://product.example/");
    assert.equal(parsed.cases[0].caseId, "explicit-id");
    assert.ok(
      parsed.cases[0].productUrlCandidates.includes(
        "https://social.example/author",
      ),
    );
    assert.doesNotMatch(
      parsed.cases[0].sourceBody,
      /Product URL|产品网址|Case ID/,
    );
  }
});
test("case identity survives reorder, rejects changed bodies and duplicate identities", () => {
  const a = { title: "A", sourceIdentity: "alpha" },
    b = { title: "B", sourceIdentity: "beta" };
  const original = reconcileRecordingCases([a, b], [], newId);
  const saved = original.map((row) => ({
    ...row,
    recording: asset,
    visualMode: "recording",
  }));
  const reordered = reconcileRecordingCases([b, a], saved, newId);
  assert.equal(reordered[0].caseId, original[1].caseId);
  assert.equal(reordered[1].recording, asset);
  const changed = reconcileRecordingCases(
    [{ ...a, sourceIdentity: "changed" }],
    saved,
    newId,
  );
  assert.equal(changed[0].recording, null);
  const duplicate = reconcileRecordingCases([a, a], saved, newId);
  assert.notEqual(duplicate[0].caseId, duplicate[1].caseId);
  assert.equal(duplicate[0].visualMode, "screenshot");
});
test("old tasks cannot fill deleted, edited or newer generation cases", () => {
  const [row] = reconcileRecordingCases(
    [
      {
        title: "A",
        sourceIdentity: "alpha",
        productUrl: "https://product.example/",
      },
    ],
    [],
    newId,
  );
  const pending = { ...row, jobId: "job", generation: 2 };
  const job = { jobId: "job", items: [{ ...pending, status: "ready", asset }] };
  assert.equal(applyRecordingJob([pending], job)[0].recording, asset);
  assert.equal(
    applyRecordingJob([{ ...pending, generation: 3 }], job)[0].recording,
    null,
  );
  assert.equal(
    applyRecordingJob(
      [updateRecordingUrl(pending, "https://other.example/")],
      job,
    )[0].recording,
    null,
  );
  assert.deepEqual(applyRecordingJob([], job), []);
});
test("media requires matching selected source and controlled immutable URLs", () => {
  assert.equal(recordingAsset(item), asset);
  for (const patch of [
    { visualMode: "screenshot" },
    { productUrl: "https://other.example/" },
    { recording: { ...asset, src: "https://evil.example/clip.mp4" } },
    { recording: { ...asset, revision: 0 } },
    { recording: { ...asset, poster: "https://evil.example/poster.jpg" } },
  ])
    assert.equal(recordingAsset({ ...item, ...patch }), null);
});
test("recording product visual replaces only selected cases and rejects forged video elements", () => {
  const input = [beat("A product for teams")];
  const output = enrichBeatScenes(input, { cases: [item] });
  assert.equal(output[0].elements[0].type, "video");
  assert.equal(output[0].elements[0].src, asset.src);
  const fallback = enrichBeatScenes(
    [
      beat("Product", "product", [
        {
          type: "video",
          assetId: "unknown",
          src: "https://evil.example/video",
        },
      ]),
    ],
    { cases: [{ ...item, visualMode: "screenshot" }] },
  );
  assert.ok(fallback[0].elements.some((element) => element.type === "image"));
  assert.ok(!fallback[0].elements.some((element) => element.type === "video"));
});
test("source screenshots remain in metric evidence scenes", () => {
  const metric = { ...item, metric: "$10k MRR" };
  const result = enrichBeatScenes([beat("Revenue is $10k MRR", "metric")], {
    cases: [metric],
  });
  assert.equal(result[0].scene, "metric");
  assert.ok(result[0].elements.some((element) => element.type === "image"));
  assert.ok(!result[0].elements.some((element) => element.type === "video"));
});
test("video advances across beats, pauses for chart, and does not change narration timing", () => {
  const props = { cases: [item] };
  const rows = assignBeatTiming(
    enrichBeatScenes(
      [
        beat("Product"),
        beat("Product"),
        beat("$10k MRR", "metric"),
        beat("Product"),
      ],
      props,
    ),
    props,
  );
  const videoRows = rows.filter((row) =>
    row.elements.some((element) => element.type === "video"),
  );
  assert.deepEqual(
    videoRows.map(
      (row) =>
        row.elements.find((element) => element.type === "video").mediaStartMs,
    ),
    [0, 4000, 8000],
  );
  assert.equal(rows.at(-1).endMs, 16000);
  assert.equal(rows[0].say, "Product");
  assert.deepEqual(planRecordingBeats(rows, props), rows);
});

test("new capture completion never replaces the already selected revision without confirmation", () => {
  const [base] = reconcileRecordingCases(
    [
      {
        title: "A",
        sourceIdentity: "alpha",
        productUrl: "https://product.example/",
      },
    ],
    [],
    newId,
  );
  const row = {
    ...base,
    jobId: "job",
    generation: 2,
    visualMode: "recording",
    recording: asset,
    selectedRecording: asset,
  };
  const next = { ...asset, assetId: "capture-5678", revision: 2 };
  const [ready] = applyRecordingJob([row], {
    jobId: "job",
    items: [{ ...row, status: "ready", asset: next }],
  });
  assert.equal(ready.recording, next);
  assert.equal(ready.selectedRecording, asset);
  assert.equal(ready.visualMode, "recording");
});
