## ADDED Requirements

### Requirement: Opt-in weekly recording controls

Workbench SHALL 为 zh/en 周刊普通模板和数字人模板提供单案例/批量录制、网址确认、视口/时长、进度、取消、重录和素材预览。案例视觉 MUST 默认截图；只有操作者明确选用的 ready 录屏才能替换产品展示。录制失败 MUST 显示可重试错误并保留原图和上一可用选项，不自动把失败结果选入视频。单篇/知识模式及 v1 API MUST NOT 触发本能力。

#### Scenario: Switch a completed capture back to screenshot

- **WHEN** 操作者预览录屏后选用它，再切回截图
- **THEN** 当前模板预览和导出按该选择更新，原图继续可用，不重新生成录屏

### Requirement: Reject stale case recording results

系统 MUST 将任务和选用状态绑定持久 caseId、sourceRevision、产品网址、参数及重录 generation，MUST NOT 仅凭案例数组 index 回填。重排可识别时保留对应关系；删除、内容/网址变化、身份歧义或较新重录 MUST 阻止旧结果覆盖当前选择。重载 SHALL 可查询持久任务状态。

#### Scenario: A case moves while capture is running

- **WHEN** A 案例移动到 B 的位置，B 删除，A 更换网址后旧任务完成
- **THEN** 不把 B 的素材填入 A，也不将 A 旧网址素材应用到新网址
- **AND** 合法旧成品可留素材库，但需要重新确认才能选用

### Requirement: Recording does not invalidate narration

建单、失败、取消、选用或切回截图 MUST NOT 清空/改写人工逐字稿、TTS 或字幕时长，MUST NOT 自动重新调用 AI/TTS。系统 SHALL 只刷新受影响视觉计划与素材 beats，并保存选用引用及 pin。

#### Scenario: Change visuals after synthesis

- **WHEN** 周刊已合成完整语音且操作者换用 ready 录屏
- **THEN** 原语音和字幕时间保持不变，普通/Host 预览及导出使用同一选择
