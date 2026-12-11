import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  applyRecordingJob,
  reconcileRecordingCases,
  recordingFingerprint,
  updateRecordingUrl,
} from "./recording-client-state.mjs";
const active = new Set(["queued", "preparing", "recording", "transcoding"]);
const labels = {
  queued: "排队中",
  preparing: "正在打开网站",
  recording: "正在录制",
  transcoding: "正在处理视频",
  ready: "可预览",
  failed: "失败",
  cancelled: "已取消",
  interrupted: "录制中断",
};
const readSaved = (key) => {
  try {
    return JSON.parse(localStorage.getItem(key) || "[]");
  } catch {
    return [];
  }
};
const request = async (path, options = {}) => {
  const response = await fetch(`/api/website-recording/${path}`, {
    ...options,
    headers: { "content-type": "application/json" },
  });
  const body = await response.json();
  if (!response.ok)
    throw new Error(
      typeof body.error === "string"
        ? body.error
        : body.error?.message || "网站素材操作失败",
    );
  return body;
};
export function WebsiteRecordingPanel({
  cases,
  timedCases,
  aspect = "landscape",
  issueId,
  onChange,
}) {
  const projectId = useMemo(
    () => `weekly-${recordingFingerprint(issueId)}`,
    [issueId],
  );
  const storageKey = `remotion-recordings:${projectId}`;
  const [rows, setRows] = useState(() =>
    reconcileRecordingCases(cases, readSaved(storageKey)),
  );
  const [capabilities, setCapabilities] = useState(null);
  const [viewportPreset, setViewport] = useState(
    aspect === "portrait" ? "mobile" : "desktop",
  );
  const [durationSeconds, setDuration] = useState(16);
  const [error, setError] = useState("");
  const dialog = useRef(null);
  const [activeCase, setActiveCase] = useState("");
  const [reviewed, setReviewed] = useState(new Set());
  const [urlDrafts, setUrlDrafts] = useState({});
  const [submitting, setSubmitting] = useState(false);
  const current = useRef({ rows, projectId });
  current.current = { rows, projectId };
  useEffect(() => {
    setRows((previous) => reconcileRecordingCases(cases, previous));
  }, [cases, projectId, storageKey]);
  useEffect(() => {
    let stopped = false;
    const refresh = () =>
      request("capabilities")
        .then((value) => {
          if (!stopped) setCapabilities(value);
        })
        .catch(() => {
          if (!stopped)
            setCapabilities({ enabled: false, reason: "网站录制服务暂不可用" });
        });
    refresh();
    const timer = setInterval(refresh, 15000);
    return () => {
      stopped = true;
      clearInterval(timer);
    };
  }, []);
  useEffect(() => {
    try {
      localStorage.setItem(storageKey, JSON.stringify(rows));
    } catch {
      /* Preview remains usable when storage is unavailable. */
    }
    onChange(rows.map((row) => ({ ...row, issueId })));
  }, [rows, storageKey, issueId, onChange]);
  const selected = useMemo(
    () =>
      rows
        .filter(
          (row) => row.visualMode === "recording" && row.selectedRecording,
        )
        .map((row) => ({
          assetId: row.selectedRecording.assetId,
          revision: row.selectedRecording.revision,
        })),
    [rows],
  );
  useEffect(() => {
    request(`projects/${projectId}`, {
      method: "PUT",
      body: JSON.stringify({ assets: selected }),
    }).catch((err) => {
      if (selected.length) setError(err.message);
    });
  }, [projectId, selected]);
  useEffect(() => {
    const leaseId = `${projectId}-preview`;
    const assets = rows
      .filter((row) => row.recording)
      .map((row) => ({
        assetId: row.recording.assetId,
        revision: row.recording.revision,
      }));
    const renew = () =>
      request(`leases/${leaseId}`, {
        method: "POST",
        body: JSON.stringify({ assets }),
      }).catch(() => {});
    renew();
    const timer = setInterval(renew, 45000);
    return () => {
      clearInterval(timer);
    };
  }, [projectId, rows]);
  useEffect(() => {
    let cancelled = false;
    const poll = async () => {
      const ids = [
        ...new Set(
          current.current.rows
            .filter((row) => row.jobId && active.has(row.status))
            .map((row) => row.jobId),
        ),
      ];
      await Promise.all(
        ids.map(async (jobId) => {
          try {
            const job = await request(`jobs/${jobId}`);
            if (!cancelled) setRows((value) => applyRecordingJob(value, job));
          } catch (err) {
            if (!cancelled) setError(err.message);
          }
        }),
      );
    };
    const timer = setInterval(poll, 1200);
    poll();
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, []);
  const record = async (ids, force = false) => {
    setError("");
    setSubmitting(true);
    const snapshotProject = projectId;
    const inputs = rows
      .filter(
        (row) =>
          ids.includes(row.caseId) && row.productUrl && !active.has(row.status),
      )
      .slice(0, 20)
      .map((row) => ({ ...row, generation: (row.generation || 0) + 1 }));
    setRows((previous) =>
      previous.map(
        (row) => inputs.find((item) => item.caseId === row.caseId) || row,
      ),
    );
    try {
      const job = await request("jobs", {
        method: "POST",
        body: JSON.stringify({
          issueId: projectId,
          items: inputs.map(
            ({ caseId, sourceRevision, productUrl, generation }) => ({
              caseId,
              sourceRevision,
              productUrl,
              generation,
            }),
          ),
          viewportPreset,
          durationSeconds,
          force,
        }),
      });
      if (current.current.projectId !== snapshotProject) return;
      setRows((previous) =>
        applyRecordingJob(
          previous.map((row) =>
            inputs.some(
              (item) =>
                item.caseId === row.caseId &&
                item.sourceRevision === row.sourceRevision &&
                item.generation === row.generation,
            )
              ? { ...row, jobId: job.jobId, status: "queued" }
              : row,
          ),
          job,
        ),
      );
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  };
  const setRow = (id, update) =>
    setRows((previous) =>
      previous.map((row) => (row.caseId === id ? update(row) : row)),
    );
  const commitUrlDraft = (row, rawValue) => {
    const nextRaw = String(rawValue ?? "");
    setUrlDrafts((prev) => {
      if (!(row.caseId in prev)) return prev;
      const copy = { ...prev };
      delete copy[row.caseId];
      return copy;
    });
    if (nextRaw === row.productUrl) return row;
    const changed = updateRecordingUrl(row, nextRaw);
    if (nextRaw.trim() && !changed.productUrl) {
      setError("请输入有效的 HTTP 或 HTTPS 官网网址");
      return row;
    }
    setError("");
    setRow(row.caseId, () => changed);
    return changed;
  };
  const readyUnselectedCount = rows.filter(
    (row) =>
      row.recording &&
      (row.visualMode !== "recording" ||
        row.selectedRecording?.assetId !== row.recording.assetId ||
        row.selectedRecording?.revision !== row.recording.revision),
  ).length;
  const applyAllReady = () => {
    setRows((previous) =>
      previous.map((row) =>
        row.recording
          ? { ...row, visualMode: "recording", selectedRecording: row.recording }
          : row,
      ),
    );
  };
  const caseSpeechSeconds = (index) => {
    const timed = timedCases?.[index];
    const ms = Number(timed?.audioDurationMs || 0);
    if (ms > 0) return Math.round(ms / 1000);
    return 0;
  };
  const recommendedDuration = (seconds) => {
    if (!seconds) return null;
    if (seconds <= 12) return 12;
    if (seconds <= 16) return 16;
    return 20;
  };
  return (
    <>
      <button
        type="button"
        className="secondary recordingEntry"
        onClick={() => dialog.current.showModal()}
      >
        网站素材 · 已选 {selected.length}/{rows.length}
      </button>
      <dialog
        ref={dialog}
        aria-labelledby="recording-dialog-title"
        className="recordingDialog"
        onClick={(event) => {
          if (event.target === dialog.current) dialog.current.close();
        }}
      >
        <section className="recordingPanel">
          <header className="recordingHeader">
            <div>
              <h3 id="recording-dialog-title">网站素材</h3>
              <p>默认使用原截图，录屏预览后可选用于视频。</p>
            </div>
            <button
              type="button"
              className="secondary"
              aria-label="关闭网站素材"
              onClick={() => dialog.current.close()}
            >
              关闭
            </button>
          </header>
          {!capabilities?.enabled && (
            <div className="recordingNotice" role="status">
              {capabilities?.reason || "正在检查录制服务…原截图仍可使用。"}
              <details>
                <summary>配置说明</summary>
                <p>
                  本地请使用 npm run workbench 启动，并安装 Chromium 和 FFmpeg。
                  部署说明见
                  docs/technical/website-recording.md；依赖就绪后会自动检测。
                </p>
              </details>
            </div>
          )}
          {
            <div className="recordingBatchBar">
              <details className="recordingSettings">
                <summary>
                  录制设置 ·{" "}
                  {viewportPreset === "desktop" ? "桌面网页" : "移动网页"} ·{" "}
                  {durationSeconds} 秒
                </summary>
                <div className="recordingControls">
                  <select
                    disabled={
                      submitting || rows.some((row) => active.has(row.status))
                    }
                    aria-label="录制视口"
                    value={viewportPreset}
                    onChange={(event) => setViewport(event.target.value)}
                  >
                    <option value="desktop">桌面网页</option>
                    <option value="mobile">移动网页</option>
                  </select>
                  <select
                    disabled={
                      submitting || rows.some((row) => active.has(row.status))
                    }
                    aria-label="录制时长"
                    value={durationSeconds}
                    onChange={(event) =>
                      setDuration(Number(event.target.value))
                    }
                  >
                    {[12, 16, 20].map((value) => (
                      <option key={value} value={value}>
                        {value} 秒
                      </option>
                    ))}
                  </select>
                </div>
              </details>
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
                {readyUnselectedCount > 0 && (
                  <button
                    type="button"
                    className="secondary"
                    onClick={applyAllReady}
                  >
                    全部采用已就绪（{readyUnselectedCount}）
                  </button>
                )}
                <button
                  type="button"
                  disabled={
                    !capabilities?.enabled ||
                    submitting ||
                    !rows.some((row) => row.productUrl && !active.has(row.status))
                  }
                  onClick={() => record(rows.map((row) => row.caseId))}
                >
                  批量录制（
                  {
                    rows.filter(
                      (row) => row.productUrl && !active.has(row.status),
                    ).length
                  }
                  ）
                </button>
              </div>
            </div>
          }
          {aspect === "portrait" && viewportPreset === "desktop" && (
            <div className="recordingNotice" role="status" style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
              <span>当前为竖屏 9:16，建议使用「移动网页（2x 高清）」视口以获得更饱满的竖屏画面。</span>
              <button
                type="button"
                className="secondary"
                disabled={submitting || rows.some((row) => active.has(row.status))}
                onClick={() => setViewport("mobile")}
              >
                切换移动网页
              </button>
            </div>
          )}
          {error && <p role="alert">{error}</p>}
          <div className="recordingWorkspace">
            <nav className="recordingList" aria-label="网站素材案例列表">
              {rows.map((row, index) => (
                <button
                  key={row.caseId}
                  type="button"
                  className={`recordingCaseButton${row.caseId === (rows.some((item) => item.caseId === activeCase) ? activeCase : rows[0]?.caseId) ? " active" : ""}`}
                  aria-pressed={
                    row.caseId ===
                    (rows.some((item) => item.caseId === activeCase)
                      ? activeCase
                      : rows[0]?.caseId)
                  }
                  onClick={() => setActiveCase(row.caseId)}
                >
                  <strong>
                    {cases[index]?.index} · {cases[index]?.title}
                  </strong>
                  <small>
                    {row.visualMode === "recording" ? "使用录屏" : "原截图"}
                    {row.status ? ` · ${labels[row.status] || row.status}` : ""}
                  </small>
                </button>
              ))}
            </nav>
            <div className="recordingDetail">
              {!rows.length && <p>导入周刊后，可在这里管理案例素材。</p>}
              {rows.map((row, index) =>
                row.caseId !==
                (rows.some((item) => item.caseId === activeCase)
                  ? activeCase
                  : rows[0]?.caseId) ? null : (
                  <div key={row.caseId} className="recordingCard">
                    <strong className="recordingTitle">
                      {cases[index]?.index} · {cases[index]?.title}
                    </strong>
                    {(() => {
                      const sec = caseSpeechSeconds(index);
                      const rec = recommendedDuration(sec);
                      return sec > 0 ? (
                        <p className="recordingFieldLabel" style={{ margin: "-12px 0 12px" }}>
                          当前案例口播约 {sec} 秒 · 建议录制 {rec} 秒（超长时会自动无缝循环）
                        </p>
                      ) : null;
                    })()}
                    <label
                      className="recordingFieldLabel"
                      htmlFor={`recording-url-${row.caseId}`}
                    >
                      产品官网网址
                    </label>
                    <input
                      id={`recording-url-${row.caseId}`}
                      aria-label={`${cases[index]?.title}产品网址`}
                      type="url"
                      value={
                        row.caseId in urlDrafts
                          ? urlDrafts[row.caseId]
                          : row.productUrl
                      }
                      placeholder="确认官网网址，例如 https://example.com"
                      className="recordingUrl"
                      onChange={(event) =>
                        setUrlDrafts((prev) => ({
                          ...prev,
                          [row.caseId]: event.target.value,
                        }))
                      }
                      onKeyDown={(event) => {
                        if (event.key === "Enter") {
                          event.preventDefault();
                          commitUrlDraft(row, event.currentTarget.value);
                        }
                      }}
                      onBlur={(event) =>
                        commitUrlDraft(row, event.target.value)
                      }
                    />
                    {!row.productUrl &&
                      cases[index]?.productUrlCandidates?.length > 0 && (
                        <div className="recordingCandidates">
                          <span>候选网址（点击确认）</span>
                          {cases[index].productUrlCandidates.map((url) => (
                            <button
                              type="button"
                              key={url}
                              className="recordingCandidate"
                              title={url}
                              onClick={() =>
                                setRow(row.caseId, (value) =>
                                  updateRecordingUrl(value, url),
                                )
                              }
                            >
                              {new URL(url).hostname.replace(/^www\./, "")} ↗
                            </button>
                          ))}
                        </div>
                      )}
                    <div
                      style={{
                        display: "flex",
                        gap: 8,
                        flexWrap: "wrap",
                        alignItems: "center",
                      }}
                    >
                      {
                        <button
                          type="button"
                          title={
                            !capabilities?.enabled
                              ? capabilities?.reason || "正在检查录制依赖"
                              : !row.productUrl
                                ? "请先确认产品官网网址"
                                : "录制当前网站"
                          }
                          disabled={
                            !capabilities?.enabled ||
                            submitting ||
                            !row.productUrl ||
                            active.has(row.status)
                          }
                          onClick={() =>
                            record([row.caseId], Boolean(row.recording))
                          }
                        >
                          {row.recording ? "重新录制" : "录制网站"}
                        </button>
                      }
                      {active.has(row.status) && (
                        <button
                          type="button"
                          onClick={() =>
                            request(`jobs/${row.jobId}/cancel`, {
                              method: "POST",
                              body: "{}",
                            })
                              .then((job) =>
                                setRows((value) =>
                                  applyRecordingJob(value, job),
                                ),
                              )
                              .catch((err) => setError(err.message))
                          }
                        >
                          {rows.filter((other) => other.jobId === row.jobId)
                            .length > 1
                            ? "取消整批"
                            : "取消"}
                        </button>
                      )}
                      <span>{labels[row.status] || ""}</span>
                      {row.error && (
                        <span role="alert">
                          {typeof row.error === "string"
                            ? row.error
                            : row.error.message}
                        </span>
                      )}
                      <label>
                        <input
                          type="radio"
                          checked={row.visualMode !== "recording"}
                          onChange={() =>
                            setRow(row.caseId, (value) => ({
                              ...value,
                              visualMode: "screenshot",
                            }))
                          }
                        />
                        原截图
                      </label>
                    </div>
                    {row.visualMode === "recording" &&
                      row.selectedRecording &&
                      row.selectedRecording.assetId !==
                        row.recording?.assetId && (
                        <small>
                          当前成片仍使用上一段已确认录屏；预览新素材后可切换。
                        </small>
                      )}
                    {!row.recording && cases[index]?.image && (
                      <figure className="recordingScreenshot">
                        <img
                          src={
                            /^(https?:|data:|blob:|\/)/.test(cases[index].image)
                              ? cases[index].image
                              : `/${cases[index].image}`
                          }
                          alt={`${cases[index].title}原截图`}
                        />
                        <figcaption>当前素材 · 原截图</figcaption>
                      </figure>
                    )}
                    {row.recording && (
                      <video
                        controls
                        autoPlay
                        loop
                        playsInline
                        onPlay={() =>
                          setReviewed((previous) =>
                            new Set(previous).add(
                              `${row.recording.assetId}:${row.recording.revision}`,
                            ),
                          )
                        }
                        muted
                        preload="metadata"
                        src={row.recording.src}
                        poster={row.recording.poster}
                        style={{ width: "100%", maxHeight: 260, marginTop: 10, borderRadius: 8, background: "#0c1017" }}
                      />
                    )}
                    {row.recording && cases[index]?.image && (
                      <details style={{ marginTop: 10 }}>
                        <summary className="recordingFieldLabel" style={{ cursor: "pointer" }}>
                          对比原截图
                        </summary>
                        <figure className="recordingScreenshot">
                          <img
                            src={
                              /^(https?:|data:|blob:|\/)/.test(cases[index].image)
                                ? cases[index].image
                                : `/${cases[index].image}`
                            }
                            alt={`${cases[index].title}原截图`}
                          />
                        </figure>
                      </details>
                    )}
                    {row.recording && (
                      <button
                        type="button"
                        className="recordingUse"
                        disabled={
                          !reviewed.has(
                            `${row.recording.assetId}:${row.recording.revision}`,
                          ) ||
                          (row.visualMode === "recording" &&
                            row.selectedRecording?.assetId ===
                              row.recording.assetId &&
                            row.selectedRecording?.revision ===
                              row.recording.revision)
                        }
                        onClick={() =>
                          setRow(row.caseId, (value) => ({
                            ...value,
                            visualMode: "recording",
                            selectedRecording: value.recording,
                          }))
                        }
                      >
                        {row.visualMode === "recording" &&
                        row.selectedRecording?.assetId ===
                          row.recording.assetId &&
                        row.selectedRecording?.revision ===
                          row.recording.revision
                          ? "已用于视频"
                          : reviewed.has(
                                `${row.recording.assetId}:${row.recording.revision}`,
                              )
                            ? "用于视频"
                            : "请先播放预览"}
                      </button>
                    )}
                  </div>
                ),
              )}
            </div>
          </div>
        </section>
      </dialog>
    </>
  );
}
