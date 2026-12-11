import React from "react";
import { splitClosingSummaryAndCta } from "../../src/narrationScript";

const measureSpeech = (text, locale) => {
  const clean = String(text || "").trim();
  if (!clean) return { count: 0, seconds: 0, unit: locale === "en" ? "词" : "字" };
  if (locale === "en") {
    const words = clean.split(/\s+/).filter(Boolean).length;
    return { count: words, seconds: Math.max(1, Math.round(words / 2.5)), unit: "词" };
  }
  const chars = [...clean.replace(/\s+/g, "")].length;
  return { count: chars, seconds: Math.max(1, Math.round(chars / 4.5)), unit: "字" };
};

const formatDuration = (seconds) => {
  if (seconds < 60) return `约 ${seconds}s`;
  const min = Math.floor(seconds / 60);
  const sec = seconds % 60;
  return `约 ${min}分${sec > 0 ? `${sec}秒` : ""}`;
};

const FieldMeta = ({ text, locale }) => {
  const m = measureSpeech(text, locale);
  if (!m.count) return null;
  return (
    <span className="meta" style={{ fontWeight: 500, marginLeft: 6 }}>
      {m.count} {m.unit} · 约 {m.seconds}s
    </span>
  );
};

export function ScriptEditorPanel({
  script,
  weeklyLocale,
  onUpdateField,
  onUpdateCaseNarration,
  onUpdateClosingPart,
}) {
  if (!script) {
    return (
      <section className="scriptPanel">
        <p className="scriptEmpty">
          还没有逐字稿。点右侧工具栏「生成逐字稿」，或先在 Markdown
          里写好旁白后再生成。
        </p>
      </section>
    );
  }

  const split = splitClosingSummaryAndCta(script.closing, weeklyLocale);
  const closingSummary = script.closingSummary ?? split.summary;
  const closingCta = script.closingCta ?? split.cta;
  const totalSeconds =
    measureSpeech(script.intro, weeklyLocale).seconds +
    script.cases.reduce(
      (sum, item) => sum + measureSpeech(item.narration, weeklyLocale).seconds,
      0,
    ) +
    measureSpeech(closingSummary, weeklyLocale).seconds +
    measureSpeech(closingCta, weeklyLocale).seconds;

  return (
    <section className="scriptPanel">
      <h3>
        逐字稿
        <span className="meta">
          {" "}
          · {script.model ? `${script.source} (${script.model})` : script.source} · 预计总口播 {formatDuration(totalSeconds)}
        </span>
      </h3>
      <div className="scriptField">
        <label>
          封面 / 导语
          <FieldMeta text={script.intro} locale={weeklyLocale} />
        </label>
        <textarea
          value={script.intro}
          onChange={(event) => onUpdateField({ intro: event.target.value })}
        />
      </div>
      {script.cases.map((item) => (
        <div className="scriptField" key={item.index}>
          <label>
            精选 {item.index} · {item.title}
            <FieldMeta text={item.narration} locale={weeklyLocale} />
          </label>
          <textarea
            value={item.narration}
            onChange={(event) =>
              onUpdateCaseNarration(item.index, event.target.value)
            }
          />
        </div>
      ))}
      <div className="scriptField">
        <label>
          结尾 · 一句话总结
          <FieldMeta text={closingSummary} locale={weeklyLocale} />
        </label>
        <textarea
          value={closingSummary}
          onChange={(event) =>
            onUpdateClosingPart({ summary: event.target.value })
          }
        />
      </div>
      <div className="scriptField">
        <label>
          结尾 · 固定结束语（接在总结后一起合成语音）
          <FieldMeta text={closingCta} locale={weeklyLocale} />
        </label>
        <textarea
          value={closingCta}
          onChange={(event) => onUpdateClosingPart({ cta: event.target.value })}
        />
      </div>
    </section>
  );
}
