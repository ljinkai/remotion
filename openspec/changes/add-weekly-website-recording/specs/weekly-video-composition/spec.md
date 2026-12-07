## ADDED Requirements

### Requirement: Trusted local weekly recording playback

普通周刊与 Host 的预览/导出 MUST 使用受清单校验的本地 MP4 与 poster，不在 composition 内访问官网。录屏 MUST 静音、原速、默认仅播放一次，显示完整视口；素材不存在/损坏 MUST 在预检时提示，不能静默输出不同成片。录制依赖缺失 MUST NOT 影响未选录屏周刊的渲染。

#### Scenario: Local media is available to both render paths

- **WHEN** 项目选用一项 ready recording
- **THEN** Player 和 Remotion publicDir 均可访问相同不可变成品，渲染持有素材 pin
- **AND** 播放媒体计划与视觉选择相同

### Requirement: Narration timing governs recording windows

录屏 MUST NOT 更改 TTS 决定的场景边界、字幕和总长。播放窗口 SHALL 为 clip 与可用展示区间的较短者；片段结束后回到原图，无原图则 poster。系统 MUST NOT 为覆盖较长旁白而自动慢放、循环或拉伸录屏；seek/pause MUST 由 composition frame 推导媒体时间。

#### Scenario: Sixteen-second capture in thirty-five-second narration

- **WHEN** 一个案例旁白 35 秒，录屏 16 秒
- **THEN** 录屏以原速播放一次，剩余时间使用截图/poster，旁白和字幕仍是 35 秒

#### Scenario: Narration ends before the clip

- **WHEN** 录屏长于案例可展示时间
- **THEN** 在场景结束处裁短媒体播放，不延长场景或语音

### Requirement: Recording compatibility boundaries

不选录屏、旧 props 或没有网址的周刊 MUST 保持原图片/固定时间轴兼容行为。新录屏能力 MUST 仅由 Workbench 周刊显式启用，不改变英文周刊文本语言、单篇、知识视频或 v1 渲染请求契约。

#### Scenario: Existing API request contains no recording fields

- **WHEN** 既有 `/api/v1/render-jobs` 请求按原契约提交
- **THEN** 继续使用原链路，不建录制任务，也不要求安装录制依赖
