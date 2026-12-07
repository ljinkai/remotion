## ADDED Requirements

### Requirement: Explicit product URL recording source

系统 MUST 只为操作者确认的 HTTP(S) 产品网址建单。Markdown 的 `产品网址:` / `Product URL:` SHALL 解析为独立 productUrl；普通链接仅作为候选，即使只有一个候选也 MUST 明确确认，多个或无候选 MUST 要求选择/填写，不按链接顺序猜测。无产品网址的旧文档 MUST 保持截图流程。

#### Scenario: Source post is not a product URL

- **WHEN** 案例包含作者链接、来源帖和两个产品候选链接，未填写产品网址字段
- **THEN** Workbench 展示候选并等待明确选择，不自动录制来源帖

### Requirement: Bounded asynchronous website capture

系统 SHALL 提供单案例/批量异步任务，逐项包含 queued、preparing、recording、transcoding、ready、failed、cancelled、interrupted 状态及错误。录制 MUST 支持 desktop 1440×900 和 mobile 390×844，默认 16 秒、可选 12–20 秒；准备最多 30 秒、单项执行最多 90 秒、转码最多 30 秒、排队最多 5 分钟；最大批次 20 项，默认并发 1、最多 2。录制 SHALL 只做有界滚动/暂停，不做登录、表单提交、验证码绕过或自动点击业务控件。

#### Scenario: Batch has a failed website

- **WHEN** 一个案例超时，另一个成功，操作者取消尚未完成的项目
- **THEN** 各项分别终结，ready 素材保留，取消项目释放浏览器/转换资源，截图流程仍可用

### Requirement: Publish only verified displayable recordings

系统 MUST 在 context 完整关闭后裁掉导航/加载帧，依据已标定的 marker 生成 30fps H.264/yuv420p 静音 MP4（faststart）与 poster；成品时长与请求误差 MUST 不超过 1 帧。媒体 MUST 通过格式、尺寸、时长及大小校验（MP4 最多 50MiB、poster 2MiB）才原子发布为 ready，临时文件 MUST 不公开。

#### Scenario: Loading finishes after the recording context starts

- **WHEN** 页面在 context 开始录制数秒后才可展示
- **THEN** 成品从可展示帧开始，持续请求的展示时长，不包含加载画面
- **AND** 无法定位展示帧、遇登录/验证或转换失败时任务失败，不产生 ready 资产

### Requirement: Enforced public network egress boundary

录制器 MUST 无已有身份会话/业务密钥并通过强制出口隔离只访问公网 HTTP(S) 标准端口。网关 MUST 在每次连接前检查全部 DNS 结果并绑定已检查目标，覆盖 IPv4/IPv6、映射地址、重解析、主导航、重定向及全部子资源，拒绝私网、loopback、link-local、reserved、metadata 和容器管理地址。系统 MUST 禁止非代理出口、WebSocket、下载、Service Worker 及 WebRTC/UDP 绕过；仅浏览器路由拦截 MUST NOT 被视为安全边界。无法保证该隔离时 MUST 禁用录制。

#### Scenario: Public URL redirects or fetches internal targets

- **WHEN** 公网首个页面通过重定向、DNS rebinding、iframe 或 fetch 请求 metadata/私网 IPv6 目标
- **THEN** 出口拒绝连接且禁止目标实际未收到网络访问
- **AND** 主导航拒绝使任务失败，非必要子资源拒绝可继续但不能绕过隔离

### Requirement: Immutable cache and recoverable asset lifecycle

系统 MUST 使用网址、视口、时长、录制配方及工具版本构成稳定 cacheKey，不把当前时间放入查找键。缓存 TTL SHALL 默认 7 天，force 重录 MUST 生成新 assetId/revision，不覆盖旧资产；同键并发 MUST 合并。项目、预览与渲染引用 MUST pin 素材，只有未 pin 过期资产可回收；ready 清单和公共成品 MUST 协调持久化。重启 MUST 恢复 queued、把运行中任务标 interrupted，禁止不完整资产恢复成 ready。

#### Scenario: Retry and pinned asset expiry

- **WHEN** 相同参数并发请求且已有未过期缓存，随后操作者 force 重录
- **THEN** 普通请求复用缓存，重录生成独立 revision，已选旧 revision 保持可用
- **AND** TTL 到期不会删除被项目或渲染 pin 的版本，释放引用后才可回收
