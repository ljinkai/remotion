import React from "react";
import { splitClosingSummaryAndCta } from "../../src/narrationScript";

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

  return (
    <section className="scriptPanel">
      <h3>
        逐字稿
        <span className="meta"> · {script.source}</span>
      </h3>
      <div className="scriptField">
        <label>封面 / 导语</label>
        <textarea
          value={script.intro}
          onChange={(event) => onUpdateField({ intro: event.target.value })}
        />
      </div>
      {script.cases.map((item) => (
        <div className="scriptField" key={item.index}>
          <label>
            精选 {item.index} · {item.title}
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
        <label>结尾 · 一句话总结</label>
        <textarea
          value={closingSummary}
          onChange={(event) =>
            onUpdateClosingPart({ summary: event.target.value })
          }
        />
      </div>
      <div className="scriptField">
        <label>结尾 · 固定结束语（接在总结后一起合成语音）</label>
        <textarea
          value={closingCta}
          onChange={(event) => onUpdateClosingPart({ cta: event.target.value })}
        />
      </div>
    </section>
  );
}
