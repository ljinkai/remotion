import React from "react";

export function WeeklyPicker({
  weeklyLocale,
  weeklyLoading,
  weeklyIssues,
  weeklyFilling,
  busy,
  onSelectLocale,
  onFillIssue,
}) {
  return (
    <div className="weeklyPicker">
      <div className="weeklyPickerHead">
        <strong>语言 / 最近周刊</strong>
        <div className="seg">
          <button
            type="button"
            className={weeklyLocale === "zh" ? "active" : ""}
            disabled={busy}
            onClick={() => onSelectLocale("zh")}
          >
            中文
          </button>
          <button
            type="button"
            className={weeklyLocale === "en" ? "active" : ""}
            disabled={busy}
            onClick={() => onSelectLocale("en")}
          >
            EN
          </button>
        </div>
      </div>
      {weeklyLoading ? (
        <p className="weeklyEmpty">加载期号中…</p>
      ) : weeklyIssues.length === 0 ? (
        <p className="weeklyEmpty">暂无可用期号（检查本地目录或 GitHub）</p>
      ) : (
        <div className="weeklyList">
          {weeklyIssues.map((item) => (
            <div className="weeklyRow" key={`${weeklyLocale}-${item.issue}`}>
              <span className="issueNo">#{item.issue}</span>
              <span className="issueTitle" title={item.title}>
                {item.title}
              </span>
              <button
                type="button"
                className="secondary"
                disabled={busy}
                onClick={() => onFillIssue(item.issue)}
              >
                {weeklyFilling === item.issue ? "拉取中" : "填充"}
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
