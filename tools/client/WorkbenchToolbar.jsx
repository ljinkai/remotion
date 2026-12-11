import React from "react";
import { VIDEO_TEMPLATES } from "../../src/videoTemplates";
import { VIDEO_FORMATS } from "../../src/videoFormats";
import { WebsiteRecordingPanel } from "../website-recording-panel";

export function WorkbenchToolbar({
  weeklyLocale,
  issueNumber,
  cases,
  timedCases,
  onRecordingRowsChange,
  aspect,
  onSelectAspect,
  templateId,
  activeTemplate,
  onSelectTemplate,
  voiceId,
  voices,
  voicesSource,
  onSelectVoice,
  scriptModel,
  scriptModels,
  onSelectScriptModel,
  previewingVoice,
  onPreviewVoice,
  busy,
  scripting,
  onGenerateScript,
  planning,
  hasScript,
  onGenerateBeats,
  synthesizing,
  onSynthesizeSpeech,
  rendering,
  canRenderHost,
  onRenderVideo,
}) {
  return (
    <div className="toolbar">
      <WebsiteRecordingPanel
        key={`${weeklyLocale}:${issueNumber}`}
        cases={cases}
        timedCases={timedCases}
        aspect={templateId === "host" ? "portrait" : aspect}
        issueId={`${weeklyLocale}:${issueNumber}`}
        onChange={onRecordingRowsChange}
      />
      <div className="toolbarGroup">
        <span>画幅</span>
        <div className="seg">
          {VIDEO_FORMATS.map((item) => (
            <button
              key={item.id}
              type="button"
              className={aspect === item.id ? "active" : ""}
              onClick={() => onSelectAspect(item.id)}
              title={item.blurb}
            >
              {item.id === "landscape" ? "横屏" : "竖屏"}
            </button>
          ))}
        </div>
      </div>

      <div className="toolbarGroup">
        <span>模板</span>
        <div className="swatchRow">
          {VIDEO_TEMPLATES.filter((item) => item.id !== "host").map((item) => (
            <button
              key={item.id}
              type="button"
              className={`swatchBtn${templateId === item.id ? " active" : ""}`}
              data-template={item.id}
              onClick={() => onSelectTemplate(item.id)}
              title={`${item.label} · ${item.blurb}`}
              aria-label={item.label}
            />
          ))}
        </div>
        <button
          type="button"
          className={templateId === "host" ? "active" : "secondary"}
          onClick={() => onSelectTemplate("host")}
          title="固定数字人 · 张嘴、眨眼、手势 · 逐字稿分镜竖屏视频"
          style={{ padding: "6px 10px", fontSize: 12, borderRadius: 7 }}
        >
          数字人主持人
        </button>
        <span className="meta" style={{ marginTop: 0 }}>
          {activeTemplate.label}
        </span>
      </div>

      <div className="toolbarGroup">
        <span>模型</span>
        <select
          className="voiceSelect"
          value={scriptModel}
          onChange={(event) => onSelectScriptModel(event.target.value)}
          disabled={busy}
          title="选择生成逐字稿的 LLM 模型（支持千问及第三方中转）"
        >
          {(scriptModels.length > 0
            ? scriptModels
            : [{ id: scriptModel || "qwen-plus", label: scriptModel || "qwen-plus", configured: true }]
          ).map((item) => (
            <option key={item.id} value={item.id}>
              {item.label}
              {item.configured === false ? " · 未配置Key" : ""}
            </option>
          ))}
        </select>
      </div>

      <div className="toolbarGroup">
        <span>音色</span>
        <select
          className="voiceSelect"
          value={voiceId}
          onChange={(event) => onSelectVoice(event.target.value)}
          disabled={busy}
          title={voicesSource ? `来源：${voicesSource}` : "Azure 中文音色"}
        >
          {(voices.some((item) => item.id === voiceId)
            ? voices
            : [{ id: voiceId, label: voiceId }, ...voices]
          ).map((item) => (
            <option key={item.id} value={item.id}>
              {item.label || item.id}
            </option>
          ))}
        </select>
        <button
          className="secondary voicePreviewBtn"
          type="button"
          onClick={onPreviewVoice}
          disabled={busy}
        >
          {previewingVoice ? "试听中" : "试听"}
        </button>
      </div>

      <div className="toolbarGrow" />

      <div className="toolbarActions">
        <button
          className="secondary"
          type="button"
          onClick={onGenerateScript}
          disabled={busy}
        >
          {scripting ? "生成中" : "生成逐字稿"}
        </button>
        {templateId === "host" ? (
          <button
            className="secondary"
            type="button"
            onClick={onGenerateBeats}
            disabled={busy || !hasScript}
          >
            {planning ? "生成中" : "生成分镜"}
          </button>
        ) : null}
        <button
          className="secondary"
          type="button"
          onClick={onSynthesizeSpeech}
          disabled={busy}
        >
          {synthesizing ? "合成中" : "合成语音"}
        </button>
        <button
          type="button"
          onClick={onRenderVideo}
          disabled={busy || (templateId === "host" && !canRenderHost)}
        >
          {rendering ? "渲染中" : "生成 MP4"}
        </button>
      </div>
    </div>
  );
}
