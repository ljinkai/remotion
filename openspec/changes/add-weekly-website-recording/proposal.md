# Change: 为周刊案例增加可选的网站实录素材

## Why

当前周刊案例以截图和程序动画展示产品，不能直接呈现官网页面的布局、滚动和实际内容。希望在保留截图流程的同时，为选定案例录制短网站实录，供普通周刊与数字人主持人预览、导出使用。

## What Changes

- Markdown 支持明确的产品网址字段；普通链接仅作为候选，作者页、社交来源链接不自动视为产品网址。
- Workbench 增加单案例/批量异步录制、进度、取消、重录和截图/录屏选择。默认录制 16 秒，可选 12–20 秒；桌面和移动页面视口分别固定为 1440×900、390×844。
- 隔离的 Playwright Chromium 录制工作进程生成经过裁切的静音 H.264 MP4、poster 和受校验的素材清单。全链路阻止访问私网，不处理登录或绕过验证码。
- 用不可变素材 ID、稳定缓存键与修订号管理缓存，明确过期、引用保护、崩溃恢复和本地资源服务方式。
- 增加受信任的视频素材引用与 HostElement 视频类型，更新分镜白名单、案例首镜图片规则及跨 beat 播放连续性。语音时长仍是时间轴依据，录屏不拉伸填满案例。
- 首期仅支持 Workbench 中文/英文周刊的普通模板与数字人模板；不扩展单篇、知识视频，不给 `/api/v1/render-jobs` 增加自动录制。

## Impact

- Affected specs: `website-recording`、`markdown-workbench`、`weekly-video-composition`、`script-driven-beats`。
- 预计涉及：`src/markdown.ts`、`src/videoData.ts`、`src/Composition.tsx`、`src/host-explainer/hostTypes.ts`、`ElementStage.tsx`、`HostFromBeats.tsx`、`tools/beat-spec.mjs`、Workbench 客户端/服务端，以及新增录制 worker、素材存储与网络隔离模块。
- 运行依赖：Playwright 匹配版本的 Chromium、独立网络出口隔离、FFmpeg/ffprobe、可写持久卷及录制资源限额。录制依赖不可用时，既有截图、逐字稿、TTS 与渲染继续可用。
- 当前 `openspec/specs/` 为空，相关约束分布在既有 change 中；本提案采用不重名的 ADDED 要求，明确在选用 ready 录屏的产品展示路径中优先于既有 `Existing case images remain visible` 的首镜强制图片条款；未选录屏与来源截图证据场景保持原要求，语音和分镜其余约束不变。
- 本次仅交付提案、设计、任务与规格；所有功能任务待审阅批准后实施。
