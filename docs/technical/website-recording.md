# 周刊网站录屏

## 操作流程

1. 在 Workbench 导入中文或英文周刊。案例正文可写 `产品网址: https://example.com` 或 `Product URL: https://example.com`；也可写 `案例ID:` / `Case ID:` 固定案例身份。
2. 点击顶部工具栏「网站素材 · 已选 N/M」打开双栏素材管理弹窗。左侧切换案例，右侧核对官网、播放预览和选用素材；关闭弹窗后后台任务继续跟踪。正文普通链接只作为候选，即使只有一个也需要点击确认；不要把来源推文当成产品地址。
3. 服务未配置时仅显示提示和配置说明，仍可管理原截图。启用后，在默认收起的「录制设置」中选择桌面网页（1440×900）或移动网页（390×844），录制 12、16 或 20 秒，支持单案例及批量录制。准备、录制、处理视频会分别显示进度。
4. 录制完成先播放预览，再选择「使用录屏」。重录不会自动替换上一次已选素材，可随时切回原截图。修改网址或案例来源后，旧任务结果不会自动挂到新案例上。
5. 按原流程生成逐字稿、语音与数字人分镜并导出。素材选择不重新生成 AI 文稿或语音；录屏静音、原速只播一次，结束后回到截图，无截图则使用录屏封面。连续分镜续播，不随字幕换行重播。

录制前会等待常见延迟活动弹窗，尝试点击明确的关闭按钮或按 Esc，并确认遮罩消失；无法关闭时返回弹窗遮挡错误，保留原截图。登录框和验证码不自动操作。录制过程中再次出现遮挡会终止本次素材生成，避免导出遮挡视频。已有遮挡录屏需点击「重新录制」，不会自动修复旧视频。

这是公开网页浏览素材，不会自动登录、提交表单、处理验证码或进入产品账号。需要登录、无法加载、被站点拦截时请使用原截图。普通周刊没有选录屏时保持原行为；单篇、知识视频及 v1 渲染 API 不会自动录制网站。

## 本地命令启动（无需 Docker）

macOS 已安装 Google Chrome 时，本地启动会在专用 Chromium 缺失时自动使用 Chrome，创建全新临时会话，不读取个人浏览器资料。无需等待 Chromium 下载，但首次仍需运行 `npx playwright install ffmpeg` 安装 Playwright 的小型录屏编码组件（不同于系统 FFmpeg）。其他环境或希望使用专用浏览器时，首次准备依赖：

```sh
npm install
npx playwright install chromium
# macOS 尚未安装 FFmpeg 时：
brew install ffmpeg
```

日常运行 `npm run workbench`，打开 http://localhost:5177。该命令自动管理录制 worker 和公共网络代理：内部端口随机分配、仅监听本机，临时认证 token 自动生成，无需手动配置。Ctrl+C 会停止整组录制进程。只需编辑、配音时可运行 `npm run workbench:basic`。

本地模式使用独立进程、临时 HOME 和环境变量白名单，浏览器使用全新会话及公共网址校验代理，不继承 Azure、LLM 或七牛密钥。它没有容器的文件系统及内核网络隔离，仅用于自己操作的本地工作台；面向外部用户的部署继续使用下述 Docker 模式。已有 `WEBSITE_RECORDING_RUNNER_URL` 时继续使用远程服务，不启动本地 worker。

## 隔离服务部署

录制不能直接运行在持有 Azure/七牛等凭据的 Workbench 进程里。本仓库提供三服务配置：Workbench、录制 worker、公共网络代理。需要支持容器内 iptables/ip6tables 的 Linux Docker（Docker Desktop 需 Linux 容器引擎）。

在项目 `.env` 中设置至少 24 字符的随机 `WEBSITE_RECORDING_RUNNER_TOKEN`，保留原有 LLM/TTS 配置。然后运行：

```sh
docker compose -f compose.recording.yaml up --build
```

打开 http://localhost:5178 的 Docker Workbench（可用 `RECORDING_WORKBENCH_PORT` 修改宿主机端口）。本地 `npm run workbench` 仍使用 5177，两者可以同时运行；录制功能应在 Docker 的 5178 页面使用，本地命令使用自己启动的 worker，不连接容器内部录制服务。仅 Workbench 对外映射端口，worker 和代理不对外发布。Compose 自动设置 `WEBSITE_RECORDING_RUNNER_URL=http://recording-runner:8091`；独立部署 Workbench 时需配置它与相同 token。不要将 worker URL 指向不受信任服务。

`Dockerfile.recording` 安装项目精确版本 Playwright 对应 Chromium、FFmpeg/libx264、ffprobe 和中文字体。worker 没有 `.env` 文件、用户浏览器配置或业务密钥挂载；运行前入口脚本配置出口限制，写入只读隔离标记，然后降为普通用户并丢弃能力。

- worker 只连内部网络，禁止新的直接出站连接，仅可访问固定公共代理 IP 的 3128 端口；IPv6 也限制。
- 代理每次连接解析全部 DNS 答案、拒绝特殊/私网地址，并连接校验过的 IP；HTTP/HTTPS 仅标准端口。重定向、iframe、图片和脚本同样走此边界。
- 浏览器阻止 Service Worker、WebSocket、下载、弹窗并限制非代理 UDP，不复用账号会话。浏览器环境变量使用允许清单，不继承 worker 控制 token。
- 缺少隔离标记、权限降级、浏览器或转码依赖时，capabilities 返回 disabled；容器模式不能通过环境开关绕过隔离检查；本地命令使用单独的 loopback worker 和本地能力标识。

不要把录制容器接入额外网络、host 网络，或移除入口脚本/防火墙。托管环境不支持上述隔离时应关闭录制入口，继续使用截图；需要另行部署隔离 worker，而不是放宽检查。

## 缓存、存储与故障

任务/清单位于 `.workbench/website-recordings/`，成品位于 `public/generated/website-recordings/`。Compose 为状态和成品设置两个配套持久卷，迁移/备份时一并处理。中间录制文件只在 worker 临时空间，不公开。

稳定缓存键包含网址、视口、时长与录制规则版本，默认保留 7 天。重录产生新的不可变 ID，不覆盖旧素材。项目选用、预览租约和正在渲染的素材受引用保护；切回截图后释放对应项目引用，未被引用的过期素材自动回收。不要手动删除正在使用的成品目录。

默认并发为 1，可通过 `WEBSITE_RECORDING_CONCURRENCY` 设置为 1–2；单批最多 20 案例。准备上限 30 秒，单项执行上限 90 秒，排队上限 5 分钟。重启后未完成录制显示中断，可以重试，排队任务可恢复。取消批次保留已完成素材，不会删除其他项目共享的缓存。

成品总配额默认 2048 MiB，可通过 `WEBSITE_RECORDING_DISK_LIMIT_MB` 调整（最小 64 MiB）。达到限额时会拒绝新增成品并提示，不删除仍被项目引用的素材。临时录制空间另由容器 tmpfs 限制。

预览使用受控 `/api/website-recording/assets/:id/clip.mp4` 和 `poster.jpg`（支持 GET/HEAD 与 Range）。导出先校验清单和文件完整性，再把同一素材映射到 Remotion publicDir；素材缺失或损坏会报告错误，需重录或切回截图。不要手写外部 MP4 URL 冒充录屏引用。

## 验证边界

常规检查：`npm test`、`npx tsc --noEmit`、`npm run lint`。安全集成测试会启动本地测试服务器，需允许本地端口绑定。真实受控页面录制需要匹配版本 Playwright 浏览器及 FFmpeg；完整部署验收还必须在运行上述 Compose 的环境中验证出口封锁及端到端成片，不能用单独主机录制测试替代隔离验证。

运行真实录制测试（默认常规测试跳过耗时的真实录制）：

```sh
npx playwright install chromium
WEBSITE_RECORDING_CAPTURE_TEST=1 node --test tools/website-recording-integration.test.mjs
```

该测试只连接受控测试网页，验证 12/16/20 秒、桌面/移动视口、加载画面裁切、滚动、静音 H.264 与时间精度，并确认测试私网端点未收到连接。它直接验证录制引擎和代理，不会假装部署了 Linux 容器隔离。
