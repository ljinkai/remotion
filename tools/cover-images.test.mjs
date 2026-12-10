import assert from "node:assert/strict";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { loadMarkdownRuntime } from "./markdown-runtime.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

test("parseMarkdownToVideo uses cover_images for magazine backdrop", async () => {
  const runtime = await loadMarkdownRuntime(root);
  const md = `---
issue: 161
theme: Growth experiments
badge: Featured
locale: en
cover_images: https://cdn.example.com/a.png https://cdn.example.com/b.png https://cdn.example.com/c.png
---

# Indie Maker Weekly (Issue 161): Growth experiments

This issue of Indie Maker Weekly focuses on Growth experiments.

## Cool App

Author: @maker
Date: 2026/09/20
Metric: Featured
Image: https://cdn.example.com/case.png
Tag: Products

English take.

## Takeaway

Growth is depth over breadth.
`;
  const props = runtime.parseMarkdownToVideo(md, { locale: "en" });
  assert.equal(props.locale, "en");
  assert.deepEqual(props.coverImages, [
    "https://cdn.example.com/a.png",
    "https://cdn.example.com/b.png",
    "https://cdn.example.com/c.png",
  ]);
  assert.equal(props.coverTitle, "Growth experiments");
});

test("parseMarkdownToVideo falls back to case images when cover_images missing", async () => {
  const runtime = await loadMarkdownRuntime(root);
  const md = `---
issue: 156
theme: 单渠道突破法
locale: zh
---

# 独立开发变现周刊（第156期）：单渠道突破法

这期独立开发变现周刊，主线是单渠道突破法。

## 小众产品重启记

作者：@farrux
指标：精选
图片：https://cdn.example.com/one.png
图片：https://cdn.example.com/one-extra.png
![](https://cdn.example.com/one-body.png)
标签：流量

旁白。

## Honey

作者：@pasha
指标：精选
图片：https://cdn.example.com/two.png
标签：SEO

旁白。

## 一句话总结

把一个动作做透。
`;
  const props = runtime.parseMarkdownToVideo(md);
  assert.deepEqual(props.coverImages, [
    "https://cdn.example.com/one.png",
    "https://cdn.example.com/two.png",
  ]);
  assert.deepEqual(props.cases[0].images, [
    "https://cdn.example.com/one.png",
    "https://cdn.example.com/one-extra.png",
    "https://cdn.example.com/one-body.png",
  ]);
});

test("poster themes preserve source text, highlight full monetary amounts and fit long titles", async () => {
  const { build } = await import("esbuild");
  const bundle = await build({
    entryPoints: [path.join(root, "src/coverPoster.ts")],
    bundle: true,
    write: false,
    format: "esm",
    platform: "node",
  });
  const { posterThemeParts, posterThemeSize, posterThemeText } = await import(
    `data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].text).toString("base64")}`
  );
  assert.equal(
    posterThemeText("预算管理，月入2万美元。"),
    "预算管理\n月入2万美元",
  );
  assert.equal(
    posterThemeText("“一个付费插件”：月入约3万美元！"),
    "一个付费插件\n月入约3万美元",
  );
  assert.equal(
    posterThemeText("Revenue: $30,000 and 1.5万美元!"),
    "Revenue\n$30,000 and 1.5万美元",
  );
  assert.equal(
    posterThemeText("增长10% 月入3～5万美元"),
    "增长10% 月入3～5万美元",
  );
  for (const title of [
    "一个付费插件，月入约 3 万美元",
    "2个月达到 $30,000 MRR",
    "月收入1.5万美元与年收入€100k",
    "This independent product reached $30k in monthly revenue",
  ]) {
    const parts = posterThemeParts(title);
    assert.equal(parts.map((part) => part.text).join(""), title);
    assert.ok(parts.some((part) => part.money));
    assert.ok(posterThemeSize(title, 1696, 290) >= 36);
  }
  assert.equal(
    posterThemeParts("第169期，11个产品").some((part) => part.money),
    false,
  );
  assert.equal(
    posterThemeParts("月入约 3 万美元").find((part) => part.money).text,
    "3 万美元",
  );
  assert.ok(
    posterThemeSize(
      "A very long complete English headline with product terminology and $30,000 monthly revenue",
      968,
      340,
    ) < posterThemeSize("月入3万美元", 968, 340),
  );
});
