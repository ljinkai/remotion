import type { WeeklyCase } from "./videoData";

const placeholder = /^(?:精选|featured|精选案例|unknown|n\/?a|暂无|无)$/i;
export const cleanCaseTitle = (title: string) =>
  title.replace(/^\s*(?:第\s*)?\d+\s*[、.．:：)）-]\s*/, "").trim();
const money =
  /(?:US\$|[$€£¥￥])\s*\d[\d,]*(?:\.\d+)?\s*(?:[kKmMbB]|万|亿)?|\d[\d,]*(?:\.\d+)?\s*(?:万|亿|千)?\s*(?:美元|美金|欧元|英镑|人民币|元)/i;

export const casePresentation = (item: WeeklyCase, locale = "zh") => {
  const english = locale === "en";
  const fullTitle = cleanCaseTitle(item.title);
  const product = fullTitle.match(
    /^([A-Za-z][A-Za-z0-9._-]*(?:\s+[A-Za-z][A-Za-z0-9._-]*){0,2})(?=[\u3400-\u9fff：:]|$)/,
  )?.[1];
  const title = product || fullTitle;
  const source = (item.sourceBody || "")
    .replace(/!\[[^\]]*\]\([^)]*\)/g, "")
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1");
  const sentences = source
    .split(/\n+|(?<=[。！？!?])\s*|(?<=\.)\s+(?=[A-Z])/)
    .map((line) =>
      line
        .replace(
          /^(?:产品|简介|功能|亮点|Product|Description|Features)\s*[:：]\s*/i,
          "",
        )
        .trim(),
    )
    .filter(
      (line) =>
        line &&
        !/^(?:https?:|来源|出处|作者|日期|指标|图片|标签|Source|Author|Date|Metric|查看原推文|产品官网|官方网站|官网链接)\s*[:：]?/i.test(
          line,
        ),
    );
  const originalDescription =
    sentences.find((line) => line.length <= 120) ||
    (title !== fullTitle ? fullTitle : "");
  const description = originalDescription.startsWith(title)
    ? originalDescription
        .slice(title.length)
        .trim()
        .replace(/^(?:是一款|是一个|is an? )\s*/i, "") || originalDescription
    : originalDescription;
  const highlights = sentences
    .filter((line) => line !== originalDescription && line.length <= 60)
    .slice(0, 2);
  const suppliedMetric = item.metric?.trim();
  const explicit =
    suppliedMetric &&
    !placeholder.test(suppliedMetric) &&
    /\d/.test(suppliedMetric)
      ? suppliedMetric
      : "";
  // Only infer a metric from this case's heading, never from a generic mention in its body.
  const counts =
    /\d[\d,]*(?:\.\d+)?\s*(?:万|亿|[kKmM])?\s*(?:月活(?:用户)?|活跃用户|用户|次下载|下载量|下载|浏览|播放|stars?\b|users?\b|downloads?\b|views?\b)/gi;
  const amounts = [
    ...fullTitle.matchAll(new RegExp(money.source, "gi")),
    ...fullTitle.matchAll(counts),
  ];
  const match = amounts.length === 1 ? amounts[0] : null;
  const qualifier = match
    ? fullTitle
        .slice(0, match.index)
        .match(/(?:约|超过|不足|至少|近|多于|低于|[<>~≈≥≤])\s*$/)?.[0] || ""
    : "";
  const disclosed =
    match &&
    !/未|没有|尚未|未曾|not |no revenue|without revenue/i.test(fullTitle)
      ? qualifier + match[0]
      : "";
  const raw = explicit || disclosed || "";
  let metric: { label: string; value: string; unit: string } | null = null;
  if (raw) {
    const context = explicit ? raw : fullTitle;
    const unit = /(?<![A-Za-z])MRR(?![A-Za-z])/i.test(context)
      ? "MRR"
      : /(?<![A-Za-z])ARR(?![A-Za-z])/i.test(context)
        ? "ARR"
        : "";
    const label =
      unit === "MRR"
        ? english
          ? "Monthly recurring revenue"
          : "月度经常性收入"
        : unit === "ARR"
          ? english
            ? "Annual recurring revenue"
            : "年度经常性收入"
          : /月入|月收入|monthly revenue/i.test(context)
            ? english
              ? "Monthly revenue"
              : "月收入"
            : english
              ? "Key metric"
              : "关键数据";
    metric = {
      label,
      value: raw
        .replace(/\s*(?<![A-Za-z])(?:MRR|ARR)(?![A-Za-z])/gi, "")
        .trim(),
      unit,
    };
  }
  return { title, description, metric, highlights };
};
