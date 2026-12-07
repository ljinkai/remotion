# 周刊网站实录设计

## Context

现有链路是 Markdown → WeeklyVideoProps → 可编辑逐字稿 → TTS → 普通周刊或 Host 分镜 → MP4。图片通过案例 `image/images` 传播，Host 的 `HostCaseRef`、`HostElement`、`tools/beat-spec.mjs` 仅接受受认可的素材；首个案例 beat 会注入原图。只给普通案例增加 videoSrc 无法覆盖数字人模板。

关联约束来自 `add-script-driven-beats`、`add-evidence-driven-host-visuals`、`improve-content-adaptive-host-scenes`、`continuous-narration-audio`、`english-weekly-locale`。新能力保持默认截图与 TTS 权威时间轴，仅在操作者明确选用可用录屏时改变视觉。当前无 canonical specs，采用不重名 ADDED 要求显式规定选用录屏的有限优先级，而非对不存在的基础 spec 使用 MODIFIED；来源截图证据和未选录屏行为继续遵守既有约束。

## Goals / Non-Goals

目标：为 Workbench 的 zh/en 周刊案例提供可重复预览、可取消、可回退的官网实录；普通周刊和 Host 使用同一受校验素材与播放计划。

非目标：自动操作业务表单、登录、接受条款、点击交易、绕过验证码；录制社交平台来源帖；外部任意 MP4 导入；单篇/知识视频；服务 v1 API 自动录制或回调扩展；把录屏变成逐字稿或 TTS 的依赖。

## Decisions

### 1. 产品网址和案例身份

- 新增 Markdown 字段 `产品网址:` / `Product URL:`，解析为 `WeeklyCase.productUrl?: string`。原文 URL 不被改写成产品网址。只接受不含凭据的 HTTP(S)，移除 fragment、规范 host/默认端口，保留有语义的 path/query。
- 无字段时提取可访问候选并展示来源；即使只有一个候选，也先由操作者明确确认，多个候选不靠链接顺序猜测。没有合法候选允许手填；既有文档缺字段继续走截图。
- Workbench sidecar 持久化 `caseId`（UUID），与可选 `案例ID:` / `Case ID:` 对接；重排保留 ID。旧文档初次导入生成 ID，重复/身份不确定时重新绑定而不按数组索引继承。`sourceRevision` 是网址、案例标题/来源正文的规范化指纹；用来拒绝过期结果，不使用当前时间。匹配不到原案例时结果仅存素材库，不能自动应用。
- `visualMode: screenshot | recording` 默认 screenshot；只有 ready 且显式选择的录屏可进入视频。选项放在工作台 sidecar/props 中，不改写用户正文或已确认网址。

### 2. 录制任务和 API 边界

建议 Workbench 同源接口沿用现有访问控制；不挂在 `/api/v1/render-jobs` 下：

| 接口 | 输入/输出与语义 |
| --- | --- |
| `POST /api/website-recording/jobs` | 输入 `issueId`、`items:[{caseId,sourceRevision,productUrl}]`、`viewportPreset`、`durationSeconds`、`force`；返回 202、batch `jobId`、每项 taskId。单案例也是长度 1 的批次。 |
| `GET /api/website-recording/jobs/:jobId` | 返回批次及逐项状态、阶段、错误码、原 sourceRevision、ready 素材描述；不返回任意文件系统路径。 |
| `POST /api/website-recording/jobs/:jobId/cancel` | 幂等取消未完成项目；关闭 context、转码进程，保留已完成素材；取消不等于删除共享缓存。 |

每项状态 `queued → preparing → recording → transcoding → ready`，另有 `failed/cancelled/interrupted` 终态。参数非法在建单时拒绝；逐项失败不取消其他案例。默认并发 1、最大并发 2；批量上限 20 项，重复项合并，共享 worker 的订阅者可独立取消，最后一个订阅者取消才终止 worker。客户端断线不会自动取消，重载用 jobId 查询。

准备上限 30 秒；用户选择录制时长 12–20 秒、默认 16 秒；单项准备+录制+转码总上限 90 秒（队列等待另算，最长 5 分钟）。转码最多 30 秒且受总预算约束。定时器覆盖 DNS/连接、页面与 ffmpeg；超时清理进程和临时文件。UI 显示可理解的错误（依赖缺失、网址不可用、网络策略、登录/验证、超时、转换失败）。

### 3. 浏览器录制与转码

- 独立无会话 Chromium context，无已有 cookie、存储、凭证或持久 profile。禁止下载、弹窗、权限授权；不点击页面控件、不提交表单。网站自行产生的临时 cookie 仅存在本次隔离 context，不复用、不注入账号 cookie。
- 固定 viewport 与 recordVideo size：desktop 1440×900，mobile 390×844；deviceScaleFactor=1。mobile 是移动布局预设，不承诺真实设备模拟。与最终横/竖视频尺寸解耦，播放器 contain，不裁掉页面关键信息。
- 录制从 context 创建即开始。导航使用有限等待（如 domcontentloaded + 字体/图片有界稳定检测），不能依赖无限 networkidle。到达可展示状态时记录单调时间 marker；用同源可控测试页标定 marker 到录制帧时间的偏移，再按 marker 裁掉导航、空白、加载帧。无法可靠定位、页面为空、登录/验证页时标失败，不能发布带加载画面的“成功”素材。
- 成品从首屏静止约 2 秒开始；最多 3 次有限滚动，每次不超过 0.8 屏，累计不超过 2.4 屏，步间暂停；尾部静止至少 2 秒。到页底不反复跳动。按选择的总时长编排，短页可静止，不额外点击链接。
- 关闭 context 后确认录制文件完成，再转码并验证：H.264、yuv420p、30fps、MP4 faststart、无音轨，生成首个可展示帧的 JPEG poster。输出时长与请求误差不超过 1 帧；元数据必须通过 ffprobe。封装、截断、空白、异常尺寸或超额文件（默认 MP4 50MiB、poster 2MiB）均不发布。
- FFmpeg 只读取 worker 生成的本地文件，使用结构化进程参数、禁止 shell 拼接；不把远程 URL 直接交给 FFmpeg。

### 4. 网络隔离是前置条件

URL 校验只解决输入，不是 SSRF 边界。浏览器放入专用低权限进程/容器，无主机密钥和业务环境变量；全部出站流量经过允许公网 HTTP(S) 的网关，拒绝绕过代理的网络出口。

每次连接由出口网关解析并检查所有 IPv4/IPv6 结果，阻止 loopback、私网、link-local、ULA、unspecified、multicast、reserved、IPv4-mapped IPv6、云 metadata 与本机/容器管理网段；固定连接到检查过的地址，重解析也重验，避免 DNS rebinding。首个导航、重定向、iframe、脚本、图片、fetch/XHR、WebSocket 及其他子资源均执行相同边界。只允许 HTTP(S) 目标（首期仅标准端口 80/443），拒绝凭据、混淆编码、非 HTTP(S) 跳转、WebSocket/下载；关闭 Service Worker，限制 WebRTC/非代理 UDP，网关仍是最终防线。浏览器路由拦截用于补充可观测和快速报错，不被当成隔离保证。

站点引用私网子资源可阻止该资源并继续安全页面；若主导航/重定向被拒或核心页面不可展示则任务失败。测试必须证明目标内网服务未收到连接，而不只断言 URL 字符串被拒。日志对 query、token 等脱敏，原始浏览器录制中间文件不公开。无法部署可靠出口隔离时录制功能禁用并保留截图；不降级成无隔离本机抓取。

### 5. 素材、缓存与持久化

`WebsiteRecordingAsset`：`assetId`、`revision`、`sourceUrl`、`finalUrl`（脱敏显示）、`cacheKey`、`viewportPreset`、`width/height`、`durationMs`、`fps`、`codec`、`muted:true`、`videoPath`、`posterPath`、`createdAt`、`expiresAt`、`recorderVersion`、`status:ready`。对客户端仅返回受控公共相对路径，不能从 URL 拼接磁盘路径。

稳定 cacheKey = 规范化 URL + viewport + duration + scrollRecipeVersion + recorder/browser/transcodeVersion 的 hash。createdAt/expiresAt 单独保存，绝不把“当前时间”混入查找键。默认 TTL 7 天；非过期同键命中直接复用，force 创建新 revision/assetId，不覆盖旧文件。不同案例可共享同键资产；同键并发合并，在租约/锁释放前完成 manifest 原子发布。

任务/清单存 `.workbench/website-recordings/`；成品位于 `public/generated/website-recordings/<assetId>/clip.mp4` 与 `poster.jpg`，新增同源 `GET/HEAD /api/website-recording/assets/:assetId/:file` 受控路由，按 ready 清单校验文件，只允许 clip.mp4/poster.jpg，提供正确 Content-Type、Content-Length、Range/206 与缓存头。Player src 使用该同源 URL；导出 props 转成 `generated/website-recordings/<assetId>/...` 静态路径，由 Remotion `--public-dir public` 提供相同字节，不能假定 Workbench 原本会服务任意 public 相对路径。容器必须把这两个位置映射到协调的持久卷。使用随机 ID、路径约束、按清单允许资源访问，禁止目录遍历。临时目录不映射到静态服务。

Workbench 项目选择保存后持久 pin；预览 session 使用可续租 pin；渲染在开始前解析/检查所引用清单并持有作业 pin，成功、失败或取消后释放。TTL 只淘汰未 pin 的资产；切换回截图/项目删除解除项目 pin，超时租约与未 pin 超期资源由定时清理任务回收。过期未被清理的缓存不被当作新缓存命中，已 pin 的选用版本仍可复现。外部删除或损坏清单在预览前标不可用并提示重录，渲染预检失败而非悄悄输出不同画面。

重启时扫描持久任务：未运行 queued 可恢复；preparing/recording/transcoding 标 interrupted、清理临时产物并允许显式重试，不将不完整 MP4 发布。旧客户端回包可查询，但只有 caseId、sourceRevision、URL、预设、当前选用意图仍匹配才应用；重录产生新 generation，旧 generation 不得覆盖新结果。

### 6. 视觉集成与时间轴

- `WeeklyCase` 和 `HostCaseRef` 增加可选产品 URL 与经过服务器解析的 recording 引用（assetId、revision、poster、durationMs、尺寸）；旧 image/images 不移除。浏览器提交的本地路径、任意远程 MP4 或 LLM 编造 URL 不成为受信素材。
- HostElement 增加 `video`（assetId、受控 src/poster、mediaStartMs、playbackGroupId）；beat 提示仅看到当前案例 ready 且选用的允许素材。normalizer 对 caseId→assetId/revision 清单校验，维持 1–4 元素等既有上限，未知/过期/别案例视频被丢弃，回退原图或文本。
- 案例首 beat：默认仍保留原图；当该案例显式选中有效 recording 时，原“强制首镜图片”改为优先插入受认可视频，再以原图作为失败/片段播放结束后的 fallback。不得因为旧图片优先级把视频从前 4 个元素中挤掉；未选择录屏的所有周刊保持原样。
- 普通周刊在案例段内从 0 开始播选用 clip；Host 根据案例内连续视频展示区间分配共享 playbackGroupId 和累计偏移，不按每个字幕 beat 重启。跳转播放、暂停、模板切换与导出均根据全局 frame 推导媒体时间，不依赖 wall clock。
- 默认仅一次、原速、静音播放，播放窗口 `min(clipDuration, availableSceneDuration)`；语音更长时在片段结束后切回原图（无原图用 poster），语音更短则裁短。Host 中间切到图表后不自动重复整段录屏；后续明确继续的视频区间累计续播，超过片长用 fallback。不循环、不慢放、不把 16 秒 clip 拉成 35 秒。TTS 场景/字幕时间、总长、配音不改变。
- 预览和导出复用同一媒体计划；采用项目 Remotion 4.0.523 支持的 OffthreadVideo 参数（实现时核对版本），缺帧/不可解码先报错或受控 fallback，不能依赖 iframe 实时访问官网。录屏选择改变时更新视觉/媒体计划及必要的素材 beats，不清空人工逐字稿、TTS 或重新请求 AI。

### 7. 部署、迁移和回退

依赖启动自检：Playwright/Chromium、FFmpeg H.264 编码及 ffprobe、字体、持久卷权限、出口隔离健康与并发/磁盘配额。录制 worker 与 Remotion render 的 CPU/内存/进程额度独立。升级镜像时固定浏览器版本并更新 recorderVersion；提供配置开关可立即隐藏录制入口，已有图片 props 无需迁移。

首期不要求既有 v1 调用者提供任何新字段，不在渲染时偷偷录制。失败录制保留上一 ready revision 与截图选择；用户显式重试才新建任务。移除功能开关后可切回截图，不删除已 pin 资产。

## Risks / Trade-offs

- 外站不可控：可能空白、拒绝自动化、弹隐私提示；标明失败/提示操作者选截图，不实现通用点击绕过。
- 页面包含个人信息：不注入用户账号状态；录制完成需操作者预览确认再选用。
- 隔离与转码增加运维成本：依赖不全则禁用录制，不能让普通渲染同时失败。
- 16 秒展示无法覆盖全部产品操作：只展示公开页面及有界滚动，产品演示交互留待后续提案。

## Official References

以下是设计依据，不表示当前仓库已经实现对应能力；实际接入须按项目锁定版本核对 API：

- [Playwright 视频录制](https://playwright.dev/docs/videos)：context 关闭后录制才完成；支持固定录制尺寸。
- [Playwright 网络控制](https://playwright.dev/docs/network)：可观察/拦截页面网络，Service Worker 需要额外处理；并非系统级防火墙。
- [Remotion OffthreadVideo](https://www.remotion.dev/docs/offthreadvideo)：视频媒体的渲染组件；预览与导出需验证项目版本参数。
- [FFmpeg 官方文档](https://ffmpeg.org/ffmpeg.html)：媒体裁切、编码、帧率与音轨处理；时间/文件校验由工作进程负责。
