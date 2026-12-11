import React from "react";

export function XhsCopyPanel({ xhsView, onChange, onCopy, onReset }) {
  return (
    <section className="scriptPanel">
      <h3>
        小红书发布文案
        <span className="meta"> · 可编辑后一键复制</span>
      </h3>
      <p className="scriptEmpty" style={{ marginBottom: 12 }}>
        不用接口：复制后到小红书 App 粘贴即可。建议先切「竖屏」再生成 MP4。
      </p>
      <div className="scriptField">
        <label>标题</label>
        <textarea
          rows={2}
          value={xhsView.title}
          onChange={(event) =>
            onChange({ ...xhsView, title: event.target.value })
          }
        />
        <div className="copyRow">
          <button
            className="secondary"
            type="button"
            onClick={() => onCopy("标题", xhsView.title)}
          >
            复制标题
          </button>
        </div>
      </div>
      <div className="scriptField">
        <label>正文</label>
        <textarea
          rows={10}
          value={xhsView.body}
          onChange={(event) =>
            onChange({ ...xhsView, body: event.target.value })
          }
        />
        <div className="copyRow">
          <button
            className="secondary"
            type="button"
            onClick={() => onCopy("正文", xhsView.body)}
          >
            复制正文
          </button>
        </div>
      </div>
      <div className="scriptField">
        <label>话题标签</label>
        <textarea
          rows={3}
          value={xhsView.tags}
          onChange={(event) =>
            onChange({ ...xhsView, tags: event.target.value })
          }
        />
        <div className="copyRow">
          <button
            className="secondary"
            type="button"
            onClick={() => onCopy("话题", xhsView.tags)}
          >
            复制话题
          </button>
        </div>
      </div>
      <div className="copyRow" style={{ marginTop: 4 }}>
        <button
          type="button"
          onClick={() =>
            onCopy(
              "全文",
              `${xhsView.title}\n\n${xhsView.body}\n\n${xhsView.tags}`,
            )
          }
        >
          一键复制全文
        </button>
        <button className="secondary" type="button" onClick={onReset}>
          重置为自动文案
        </button>
      </div>
    </section>
  );
}
