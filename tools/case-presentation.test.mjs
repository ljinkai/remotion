import test from "node:test";
import assert from "node:assert/strict";
import { build } from "esbuild";
const bundle = await build({
  entryPoints: ["src/casePresentation.ts"],
  bundle: true,
  write: false,
  format: "esm",
  platform: "node",
});
const { casePresentation, cleanCaseTitle } = await import(
  `data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].text).toString("base64")}`
);
const base = {
  title: "1、ApplyBot首次销售达到1000美元MRR",
  metric: "精选",
  sourceBody: "产品：AI求职与获客助手。\n自动整理职位信息。\n提供客户线索。",
};
test("case heading and sourced metrics replace generic badges without inventing financial figures", () => {
  const info = casePresentation(base);
  assert.equal(info.title, "ApplyBot");
  assert.deepEqual(info.metric, {
    label: "月度经常性收入",
    value: "1000美元",
    unit: "MRR",
  });
  assert.equal(info.description, "AI求职与获客助手。");
  assert.equal(cleanCaseTitle("02. PhotoCraft"), "PhotoCraft");
  assert.equal(
    casePresentation({ ...base, title: "月入约3万美元" }).metric.value,
    "约3万美元",
  );
  assert.equal(
    casePresentation({ ...base, metric: "$5k MRR" }).metric.value,
    "$5k",
  );
  assert.equal(
    casePresentation({ ...base, metric: "年收入$100k ARR" }, "en").metric.label,
    "Annual recurring revenue",
  );
});
test("non-revenue and absent metrics use source-backed content, never a made-up revenue value", () => {
  const info = casePresentation({
    ...base,
    title: "开源照片编辑工具",
    sourceBody: "照片无需上传。\n支持批量处理。\n支持离线使用。",
  });
  assert.equal(info.metric, null);
  assert.equal(
    casePresentation({ ...base, title: "4个月做到30万月活" }).metric.value,
    "30万月活",
  );
  assert.deepEqual(info.highlights, ["支持批量处理。", "支持离线使用。"]);
  assert.equal(
    casePresentation({ ...base, title: "尚未达到1000美元MRR" }).metric,
    null,
  );
  assert.equal(
    casePresentation({ ...base, title: "从$100到$200收入" }).metric,
    null,
  );
  assert.equal(
    casePresentation({ ...base, title: "开源工具", metric: "10,000次下载" })
      .metric.label,
    "关键数据",
  );
  assert.equal(
    casePresentation(
      {
        ...base,
        title: "No revenue",
        metric: "Featured",
        sourceBody: "A local photo tool.",
      },
      "en",
    ).metric,
    null,
  );
});

test("shared case component uses actual position/count, source highlights, and portrait stacking", async () => {
  const { createRequire } = await import("node:module");
  const { default: React } = await import("react");
  const { renderToStaticMarkup } = await import("react-dom/server");
  const require = createRequire(import.meta.url);
  const compiled = await build({
    entryPoints: ["src/Composition.tsx"],
    bundle: true,
    write: false,
    format: "cjs",
    platform: "node",
    packages: "external",
  });
  const module = { exports: {} };
  const runtime = (id) =>
    id === "remotion"
      ? {
          ...require(id),
          useCurrentFrame: () => 30,
          useVideoConfig: () => ({
            width: 1920,
            height: 1080,
            fps: 30,
            durationInFrames: 240,
          }),
          AbsoluteFill: ({ children, ...props }) =>
            React.createElement("div", props, children),
          Img: (props) => React.createElement("img", props),
        }
      : require(id);
  new Function("require", "module", "exports", compiled.outputFiles[0].text)(
    runtime,
    module,
    module.exports,
  );
  const item = {
    ...base,
    index: "99",
    title: "4、PhotoCraft",
    sourceBody: "照片无需上传。\n支持批量处理。",
    image: "source.png",
    images: ["source.png"],
    subtitle: "原始字幕",
    color: "#38d6c6",
    author: "Original author",
    date: "",
    fallback: "精选",
  };
  const props = {
    item,
    caseIndex: 3,
    totalCases: 10,
    durationInFrames: 240,
    locale: "zh",
  };
  const html = renderToStaticMarkup(
    React.createElement(module.exports.CaseScene, props),
  );
  assert.ok(html.includes("04 / 10"));
  assert.ok(html.includes("独立开发案例精选"));
  assert.ok(html.includes("照片无需上传"));
  assert.ok(html.includes("支持批量处理"));
  assert.ok(!html.includes("caseMetricBlock"));
  assert.ok(html.includes("caseSceneLayout--editorial"));
  assert.ok(!html.includes("progressTrack"));
  const portrait = renderToStaticMarkup(
    React.createElement(module.exports.CaseScene, { ...props, portrait: true }),
  );
  assert.ok(!portrait.includes("caseSceneLayout--editorial"));
  assert.ok(portrait.includes("caseMetaStrip"));
  assert.equal(item.subtitle, "原始字幕");
});
