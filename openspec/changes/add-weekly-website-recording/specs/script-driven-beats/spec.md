## ADDED Requirements

### Requirement: Case-scoped verified recording elements

HostCaseRef SHALL 保留图片并增加可选录屏引用；HostElement SHALL 增加受信 video 类型。beat normalizer MUST 对当前案例选用的 ready assetId/revision、受控路径和有限时间偏移做白名单验证，不信任 LLM 或客户端提交的任意 URL。无效/别案例/未知视频 MUST 删除并以原图或文本回退；元素数量限制 MUST 保持有效。选用视频 MUST 不被旧图片优先排序挤出元素上限。

#### Scenario: Model supplies an unrelated video URL

- **WHEN** 模型输出不在当前案例已选素材清单内的 video
- **THEN** 该元素被丢弃，beat 仍有原图或文字，不向外网请求模型生成的视频 URL

### Requirement: Frame-determined recording continuity across beats

系统 MUST 为同一案例连续视频展示区间分配共享 playbackGroupId 和累计媒体偏移，MUST NOT 因字幕换行/beat 更换而从零重播。跨非视频区间后的明确续播 SHALL 累计已播放时间，超过片长改用 fallback；预览/导出与 seek MUST 使用相同 frame 计算。

#### Scenario: A product segment spans three narration beats

- **WHEN** 连续三条案例 beat 使用同一录屏
- **THEN** 第二、三条从累计媒体位置继续，而非重新展示首屏
- **AND** 中间插入图表再续播时不自动重复已播放内容

### Requirement: Selected recording product visual precedence

本条 SHALL 仅在案例明确选用 ready 录屏时，优先于 `improve-host-visual-scenes` 的 `Existing case images remain visible` 首镜强制图片条款：首个产品展示 beat MUST 优先录屏，原图 MUST 保留为结束/失败回退；指标或关系证据场景仍 MUST 显示其来源截图。未选录屏时首 beat MUST 保留已有图片，既有元素限制不能挤掉有效来源图。系统 MUST NOT 编造未知图片，加载失败 MUST 回退可读内容。此例外不改变语音、字幕、已确认数据图表及其他分镜约束。

#### Scenario: First case line does not mention a screenshot

- **WHEN** 案例有图片、未选用录屏且旁白不含截图关键词
- **THEN** 至少首条案例 beat 包含该图片，预览和 MP4 使用同一 enriched beat

#### Scenario: Selected recording leads the product display

- **WHEN** 案例明确选用 ready 录屏且有原图
- **THEN** 首个产品展示 beat 优先录屏，不被原图注入规则挤掉，片段结束/不可用时原图可回退
- **AND** 后续图表证据场景需要的来源截图仍保持可见

#### Scenario: Existing cached beats are reopened

- **WHEN** 匹配原稿的旧分镜被恢复，且项目未选录屏
- **THEN** 原图和内容感知场景保持原逻辑，不删除逐字稿或语音，预览与导出使用相同 prepared beats
