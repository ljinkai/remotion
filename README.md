# Remotion Markdown Video

Interactive Remotion workbench for turning a weekly Markdown document into a video.
Also exposes an authenticated **render service API** for VidFlow (async jobs + webhook).

周刊可选网站实录：在「网站素材」中确认产品官网，录制 12–20 秒滚动视频，预览后选择替换截图。普通模板和数字人模板均支持，原旁白/字幕时间轴不变。需要独立隔离录制服务；未配置时仍可照常使用截图。部署与使用见 [网站录屏说明](docs/technical/website-recording.md)。

## Commands

```console
npm install
npm run workbench
```

网站录屏现可直接随 `npm run workbench` 启动，无需 Docker。首次需运行 `npx playwright install chromium` 并安装 FFmpeg；详见 [录屏说明](docs/technical/website-recording.md)。仅启动编辑工作台可用 `npm run workbench:basic`。

Open the printed local URL, paste or import a Markdown file, then:

1. **生成逐字稿**（通义千问）→ edit spoken lines
2. **合成语音**（Azure Speech）→ preview synced subtitles
3. **生成 MP4**

Rendered videos are written to `out/`.

### 知识讲解视频（独立页面）

启动工作台后打开 [知识讲解页面 `/knowledge`](http://localhost:5177/knowledge)（端口以启动输出为准）。此页面用于长段材料，独立于原周刊页面和缓存。

1. 输入来源材料，离线整理章节，再编辑每章多段讲稿。
2. 可选点击 **AI 润色讲稿（付费服务）**；离线整理和分镜规划不自动调用模型。
3. 生成分镜并预览；可直接导出静音 MP4，或先合成讲解语音。
4. 核对来源、事实限定与字幕后导出。

知识视频使用 KnowledgeExplainer 横屏 composition（1920×1080，30fps），保留卡通主持人与黄色字幕，不注入周刊开场、CTA 或每案例字数上限。来源材料与编辑稿分开，改稿会使旧分镜/音轨失效。AI 草稿须人工核对，自动检查不保证全部事实正确。

数据契约、接口、章节概览、语音对齐和验证范围见[知识工作台技术备份](docs/technical/knowledge-video-workspace.md)。

### 数字人主持人

在 Workbench 的模板区域选择 **数字人主持人**，可以直接播放标注为「效果示例」的预览，检查固定人物的嘴型、眨眼和手腕动作；这一步无需调用外部服务，也不会覆盖已有逐字稿、分镜或语音。

制作自己的视频：**生成逐字稿 → 生成分镜 → 播放预览 → 生成 MP4**。语音可选；合成语音后，分镜会重新匹配当前语音字幕时间轴。生成分镜使用已配置的逐字稿模型服务。生成的分镜会在当前 Markdown、语言和逐字稿匹配时从本地缓存恢复。示例仅供预览，自己的分镜生成前不会允许导出示例 MP4。

数字人使用同一份 SVG 母版，Workbench 预览与 MP4 共用人物动画。当前口型按帧合成，并未做音素同步；指向手势支持小幅手腕动作。可运行 `node --test tools/workbench-host.test.mjs tools/host-animation.test.mjs` 验证工作流与动画边界。

### Azure Speech + 通义千问

Copy `.env.example` to `.env` (or edit the existing `.env`). The workbench loads `.env` automatically on start.

```console
cp .env.example .env
# edit .env:
#   AZURE_SPEECH_KEY / AZURE_SPEECH_REGION
#   SCRIPT_LLM_API_KEY 或 QWEN_API_KEY（千问）
#   SCRIPT_LLM_MODEL=qwen-plus（默认）
#   RENDER_API_KEY（服务 API）
#   QINIU_*（服务模式上传）
npm run workbench
```

Defaults for script LLM:

- Base URL: `https://dashscope-intl.aliyuncs.com/compatible-mode/v1`
- Model: `qwen-plus`

China DashScope account: set `SCRIPT_LLM_BASE_URL=https://dashscope.aliyuncs.com/compatible-mode/v1`.

Workflow:

1. Edit or import weekly Markdown (visual structure)
2. Click **生成逐字稿** — Qwen rewrites spoken narration (or loads MD `旁白:` fields if all present)
3. Edit the script panel if needed
4. Click **合成语音** — one Azure request for the whole narration; scene cuts and subtitles follow that audio's timestamps
5. Preview cue timeline / player, then **生成 MP4**

中文 AI 开场会根据本期案例的具体事实、反差或痛点生成 1–2 句引子（提示词要求不超过 80 字），引出后续看点；结尾用 1–2 句收束有事实依据的具体收获，可带出思考或小行动（提示词要求不超过 80 字），保留原有一句话总结的核心意思，再追加固定结束语「觉得这期有启发，点个赞。每周分享独立开发与产品变现案例，关注我，下期见！」。完整 Markdown `旁白:` 中的自定义开场和结尾会保留。

Synthesized audio is one continuous WAV under `public/generated/` (gitignored). The same full script + voice is cached under `.workbench/tts-cache/` and reused on later synthesize (no Azure call). Editing any spoken line, or changing `AZURE_SPEECH_VOICE`, rebuilds the whole track. Without Azure credentials, preview still works on the legacy fixed timeline; MP4 render uses that timeline too. Without Qwen credentials, you can still hand-write `旁白:` in Markdown or skip AI and synthesize short MD-derived lines.

Recommended runtime: Node 20+.

Remotion 4.0.523 currently needs macOS 15+ for local MP4 composition on macOS.
The workbench preview can still run on older macOS versions, but final MP4 rendering should happen
on macOS 15+ or Linux CI.

Remotion Studio still works:

```console
npm run dev
```

Manual rendering still works too:

```console
npx remotion render IndieWeeklyMarkdown out/video.mp4 --props=props.json
npx remotion render IndieWeeklyMarkdownPortrait out/video-portrait.mp4 --props=props.json
```

Workbench can switch **横屏 16:9** / **竖屏 9:16** and visual templates before preview or export. Props field `aspect` is `"landscape"` | `"portrait"`.

## Render service API (`/api/v1`)

For VidFlow / server-to-server integration (not the Workbench UI):

| Method | Path | Auth | Notes |
|--------|------|------|-------|
| `GET` | `/api/v1/health` | no | Probe |
| `POST` | `/api/v1/render-jobs` | Bearer / `X-Api-Key` | Create job; **requires** `callback_url` |
| `GET` | `/api/v1/render-jobs/:id` | Bearer / `X-Api-Key` | Ops only — do not poll as primary path |

Create body:

```json
{
  "markdown": "---\\nissue: 156\\n...",
  "client_ref": "vidflow-issue-uuid",
  "callback_url": "https://vidflow.example/api/hooks/remotion/video-jobs",
  "options": {
    "skip_ai_script": false,
    "locale": "zh",
    "voice": "zh-CN-XiaochenNeural",
    "aspect": "portrait",
    "aspects": ["portrait"],
    "template_id": "midnight"
  }
}
```

`options.locale`: `"zh"`（默认）或 `"en"`。英文视频请传 `locale: "en"`，默认使用英文男声 Guy（`en-US-GuyNeural`），也可通过 `options.voice` 指定其他英文音色；Markdown 可用 `Author`/`Date`/`Metric`/`## Takeaway`。

`options.aspect`: `"portrait"`（默认 9:16）或 `"landscape"`（16:9）。未传 `aspects` 时默认只渲竖屏。

Pipeline: Markdown → Qwen script (unless skip / full `旁白`) → one Azure TTS track (scene cuts and subtitles follow its timestamps) → Remotion MP4 → Qiniu → **POST webhook**.

Webhook headers: `X-Remotion-Signature: sha256=<hmac>` (HMAC-SHA256 of raw body with `RENDER_WEBHOOK_SECRET` or `RENDER_API_KEY`), `X-Remotion-Job-Id`.

Required env for service mode: `RENDER_API_KEY`, Azure Speech, Qwen (unless skip), `QINIU_*`.

## Deploy to Zeabur (Docker)

This repo includes a Remotion-ready `Dockerfile` for Linux rendering (recommended over macOS versions older than 15).

1. Push the repo to GitHub.
2. In Zeabur, create a service from the repo (Dockerfile will be auto-detected).
3. Give the service enough resources for rendering (recommend **≥ 2 GB memory**, ideally 4 GB).
4. Set env: `RENDER_API_KEY`, `AZURE_SPEECH_*`, `SCRIPT_LLM_*` / `QWEN_API_KEY`, `QINIU_*`.
5. Deploy. Zeabur injects `PORT`; the workbench + API listen on `0.0.0.0`.

Local Docker check:

```console
docker build -t remotion-workbench .
docker run --rm -p 8080:8080 \
  -e AZURE_SPEECH_KEY=your-key \
  -e AZURE_SPEECH_REGION=eastasia \
  -e RENDER_API_KEY=dev-secret \
  -e QINIU_ACCESS_KEY=... \
  -e QINIU_SECRET_KEY=... \
  -e QINIU_BUCKET=... \
  -e QINIU_CDN_DOMAIN=... \
  -e QINIU_KEY_PREFIX=weekly-video \
  remotion-workbench
```

Then open `http://localhost:8080` (Workbench) or call `GET /api/v1/health`.

Notes:

- Chrome Headless Shell is baked into the image at build time (`npx remotion browser ensure`).
- Rendered MP4s live under `/app/out` and job artifacts under `/app/.workbench/jobs`. Without a persistent volume they are lost on redeploy.
- Concurrent renders are CPU/memory heavy; v1 processes **one render job at a time** (global serial queue).

## Markdown Shape

```markdown
---
issue: 156
theme: 单渠道突破法
badge: 400万美元年收
ticker: Indie Dev Product Revenue
audio: narration.wav
---

# 独立开发变现周刊（第156期）：单渠道突破法

这期独立开发变现周刊，主线是单渠道突破法。

## Honey Traffic

作者：@PashaBorsai
日期：2026/09/05
指标：$5k MRR
图片：case-images/02-honey-traffic.png
标签：SEO Pipeline

AI 时代内容更多，关键词研究反而更刚需。

## 一句话总结

增长不是做更多动作，而是把一个动作做透。
```

Supported item fields:

- `作者` / `author`
- `日期` / `date`
- `指标` / `metric`
- `图片` / `image`
- `标签` / `fallback`
- `副标题` / `subtitle`
- `旁白` / `narration`（口播逐字稿；导语/案例/结尾都可写。全部写齐后点「生成逐字稿」会直接载入，不调用千问）

Images can be files under `public/` such as `case-images/example.png`, or remote `https://` URLs.

## 图表与图片重点镜头

数字人模板支持来源数据图表、原图全貌到局部的聚焦，以及跨相邻字幕的策略关系图。预览与导出使用同一份经校验的分镜。

截图中人工核对的数据保存在 `public/host-evidence.json`：每条包含原图路径、SHA-256、单位、图表数据、重点区域和出处。服务端通过 `/api/host-evidence` 仅提供与当前图片摘要一致的条目，并在分镜生成、MP4 导出时重新校验。该清单是人工核对记录，不是自动 OCR；图片更换后需要重新核对。

当前 GojiberryAI 原图提供的是 MRR 阶段，横轴按阶段排列，不假设月份间隔；`$150k+` 保留为下界。年度 ARR 不与月度 MRR 混绘。其他内容没有多点来源数据时使用单值或原有布局，不补造增长曲线。

本轮规范与验收记录见 `openspec/changes/add-evidence-driven-host-visuals/`。

## 按内容组织中间画面

数字人分镜会从当前讲解选择流程、并列要点、明确对比或重点展示。已有缓存也使用同一增强入口，不需要重新生成逐字稿；原句没有依据的功能、数据和因果不会补进画面。真实图片与已核对图表保留，多项不同单位的指标分别展示，不共用比较坐标。

长解释按语义分页，人物在各分镜固定大小，黄色字幕保持上移。当前实现是规则提取与程序动画，不会自动生成真实产品操作录像。规范见 `openspec/changes/improve-content-adaptive-host-scenes/`，独立技术备份见 `docs/technical/content-adaptive-host-scenes.md`。

## 英文数字人模式

选择 Workbench 的 EN 后，英文内容使用对应的逐字稿与音色入口，并按英文来源提取流程、功能、明确对比和独立指标。人物内置章节、原图状态和图表提示随 locale 切换；原始图片与作者来源文字保持原样。没有真实分镜时的英文样例仅用于预览。

英文长标题和字幕保持完整术语与数字，人物大小和黄色字幕样式与中文一致。实现及验证范围见 `docs/technical/english-host-adaptation.md`；嘴型仍是程序节奏动画，不是音素级口型同步。

### Single-post English presenter Reel

`POST /api/v1/render-jobs` also accepts one content item, independent of a weekly issue:

```json
{
  "content_mode": "single_post",
  "client_ref": "content-video:<vidflow-job-id>",
  "callback_url": "https://vidflow.example/api/hooks/remotion/content-video-jobs",
  "post": {
    "title": "Original post title",
    "body": "Original post text in any language",
    "commentary": "Optional editor opinion",
    "source_url": "https://example.com/original-post",
    "author": "Original author",
    "images": ["https://example.com/source-image.png"]
  },
  "options": {
    "locale": "en",
    "template_id": "host",
    "aspects": ["portrait"],
    "target_duration_seconds": 45
  }
}
```

Single-post mode defaults to English, the `host` presenter and portrait 1080×1920 output. Target duration is an integer between 15 and 90 seconds (default 45); it is a writing budget. If actual synthesized audio exceeds 125% of the target, the job fails before rendering/uploading with an actionable error. No automatic paid regeneration runs. Images may be omitted (`[]`) or include up to eight selected source images. The first case scene shows the first image; later scenes may select other images from the same post. Source attribution appears on screen, and presenter content is inset for Reel interface space.

The worker generates a dedicated English hook, one-case narration and a takeaway, plans host scenes, then aligns those scenes to synthesized audio. It does not use weekly intros, newsletter tickers or next-week CTAs. Original facts and editor opinions are supplied separately to the writer. Existing Markdown weekly requests remain supported.

Use a stable, unique `client_ref` for every local video job. Single-post retries with the same `client_ref`, post and options return the existing persistent job; concurrent same-process creates are serialized. Reusing a reference for different input returns HTTP 409. Intentional regeneration uses a new reference. The service runs as one process with one worker queue. On restart it requeues persisted nonterminal jobs and suppresses duplicate same-process enqueue attempts; interrupted work may repeat external generation steps.

Single-post videos open with a fully visible cover for the hook narration: an English title, the first source image (or a large key-point statement when no image is selected), presenter and source attribution. The cover does not fade in from an empty frame or add time to the existing audio. The worker exports the same composition at frame zero as a PNG, uploads it alongside the MP4, and exposes its `cover_url` in callbacks and authenticated job lookups. VidFlow uses this URL as the player poster and offers a separate cover download. Existing videos need regeneration to gain the new cover.

Callbacks and `GET /api/v1/render-jobs/:id` include `script` (`title`, `intro`, `cases: [{index, narration}]`, `closing`, `source`), `duration_seconds` and nullable `cover_url`, in addition to existing job/status/progress/video fields. Failed jobs may include the generated script and measured audio duration. The usual LLM, Azure Speech and Qiniu configuration is required.
