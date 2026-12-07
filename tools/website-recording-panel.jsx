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
export function WebsiteRecordingPanel({ cases, issueId, onChange }) {
  const projectId = useMemo(
    () => `weekly-${recordingFingerprint(issueId)}`,
    [issueId],
  );
  const storageKey = `remotion-recordings:${projectId}`;
  const [rows, setRows] = useState(() =>
    reconcileRecordingCases(cases, readSaved(storageKey)),
  );
  const [capabilities, setCapabilities] = useState(null);
  const [viewportPreset, setViewport] = useState("desktop");
  const [durationSeconds, setDuration] = useState(16);
  const [error, setError] = useState("");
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
  return (
    <section
      style={{
        margin: "16px 0",
        padding: 16,
        border: "1px solid #36424f",
        borderRadius: 12,
      }}
    >
      <h3 style={{ marginTop: 0 }}>网站素材</h3>
      <p style={{ fontSize: 12, opacity: 0.75 }}>
        确认产品官网后录制滚动视频。先预览，再选择使用；不影响逐字稿和语音。
      </p>
      {!capabilities?.enabled && (
        <p role="status">
          {capabilities?.reason || "正在检查录制服务…"}；原截图仍可使用。
        </p>
      )}
      <div
        style={{ display: "flex", flexWrap: "wrap", gap: 8, marginBottom: 12 }}
      >
        <select
          disabled={submitting || rows.some((row) => active.has(row.status))}
          aria-label="录制视口"
          value={viewportPreset}
          onChange={(event) => setViewport(event.target.value)}
        >
          <option value="desktop">桌面网页</option>
          <option value="mobile">移动网页</option>
        </select>
        <select
          disabled={submitting || rows.some((row) => active.has(row.status))}
          aria-label="录制时长"
          value={durationSeconds}
          onChange={(event) => setDuration(Number(event.target.value))}
        >
          {[12, 16, 20].map((value) => (
            <option key={value} value={value}>
              {value} 秒
            </option>
          ))}
        </select>
        <button
          type="button"
          disabled={
            !capabilities?.enabled ||
            submitting ||
            !rows.some((row) => row.productUrl && !active.has(row.status))
          }
          onClick={() => record(rows.map((row) => row.caseId))}
        >
          批量录制已确认网址
        </button>
      </div>
      {error && <p role="alert">{error}</p>}
      {rows.map((row, index) => (
        <div
          key={row.caseId}
          style={{ borderTop: "1px solid #36424f", padding: "12px 0" }}
        >
          <strong>
            {cases[index]?.index} · {cases[index]?.title}
          </strong>
          <input
            aria-label={`${cases[index]?.title}产品网址`}
            type="url"
            key={`${row.caseId}:${row.productUrl}`}
            defaultValue={row.productUrl}
            placeholder="确认官网网址，例如 https://example.com"
            style={{ width: "100%", margin: "8px 0" }}
            onBlur={(event) => {
              if (event.target.value !== row.productUrl) {
                const changed = updateRecordingUrl(row, event.target.value);
                if (event.target.value.trim() && !changed.productUrl) {
                  setError("请输入有效的 HTTP 或 HTTPS 官网网址");
                  event.target.value = row.productUrl;
                } else setRow(row.caseId, () => changed);
              }
            }}
          />
          {!row.productUrl &&
            cases[index]?.productUrlCandidates?.length > 0 && (
              <div>
                候选网址（点击确认）：
                {cases[index].productUrlCandidates.map((url) => (
                  <button
                    type="button"
                    key={url}
                    onClick={() =>
                      setRow(row.caseId, (value) =>
                        updateRecordingUrl(value, url),
                      )
                    }
                  >
                    {url}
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
            <button
              type="button"
              disabled={
                !capabilities?.enabled ||
                submitting ||
                !row.productUrl ||
                active.has(row.status)
              }
              onClick={() => record([row.caseId], Boolean(row.recording))}
            >
              {row.recording ? "重新录制" : "录制网站"}
            </button>
            {active.has(row.status) && (
              <button
                type="button"
                onClick={() =>
                  request(`jobs/${row.jobId}/cancel`, {
                    method: "POST",
                    body: "{}",
                  })
                    .then((job) =>
                      setRows((value) => applyRecordingJob(value, job)),
                    )
                    .catch((err) => setError(err.message))
                }
              >
                {rows.filter((other) => other.jobId === row.jobId).length > 1
                  ? "取消整批"
                  : "取消"}
              </button>
            )}
            <span>{labels[row.status] || ""}</span>
            {row.error && (
              <span role="alert">
                {typeof row.error === "string" ? row.error : row.error.message}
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
            <label>
              <input
                type="radio"
                disabled={!row.recording}
                checked={row.visualMode === "recording"}
                onChange={() =>
                  setRow(row.caseId, (value) => ({
                    ...value,
                    visualMode: "recording",
                    selectedRecording: value.recording,
                  }))
                }
              />
              使用录屏
            </label>
          </div>
          {row.recording &&
            row.selectedRecording?.assetId !== row.recording.assetId && (
              <button
                type="button"
                onClick={() =>
                  setRow(row.caseId, (value) => ({
                    ...value,
                    visualMode: "recording",
                    selectedRecording: value.recording,
                  }))
                }
              >
                使用此录屏
              </button>
            )}
          {row.visualMode === "recording" &&
            row.selectedRecording &&
            row.selectedRecording.assetId !== row.recording?.assetId && (
              <small>
                当前成片仍使用上一段已确认录屏；预览新素材后可切换。
              </small>
            )}
          {row.recording && (
            <video
              controls
              muted
              preload="metadata"
              src={row.recording.src}
              poster={row.recording.poster}
              style={{ width: "100%", maxHeight: 220, marginTop: 10 }}
            />
          )}
        </div>
      ))}
    </section>
  );
}
