# Unlimited Works x BizyAir 接入边界

## 结论

BizyAir 可以直接提供：

- 用户身份和登录会话
- 模型目录、参数定义和价格
- 快捷创作与派生模型的表单协议
- 异步模型任务提交、查询、取消和历史
- 文件上传凭证

Unlimited Works 必须自己建设：

- SaaS 用户、团队、项目和权限体系
- 每位用户的 BizyAir 凭据安全存储
- 服务端任务编排、Webhook、重试和幂等
- 项目、画布、生成结果等长期资产存储
- 自有套餐、额度、订单、用量和审计

BizyHome 适合复用“接口协议、服务层、表单和交互组件”，不适合整套复制认证中间件或桌面相关代码。

---

## 一、可以直接引入

| 能力 | BizyAir 接口或参考实现 | Unlimited Works 现状 | 结论 |
| --- | --- | --- | --- |
| 邮箱/OAuth 登录 | BizyAir `/meta/v1/auth/email`、`/token`、OAuth | 已完成；服务端 HttpOnly 会话 | 直接使用 |
| 人机验证 | BizyAir reCAPTCHA v2 | 已完成 | 直接使用；生产域名需加入 BizyAir 白名单 |
| API 统一代理 | `meta`、`api`、`pricing`、`finance`、`comfy` | 已完成同源反向代理和 Authorization 注入 | 直接使用 |
| 模型目录 | `/meta/v1/modelzoo/filters`、`list`、`detail` | 尚未移植 | 复制 BizHome 的 `modelzooService` 和类型即可 |
| 模型价格 | `/pricing/v1/modelzoo/*` | 尚未移植 | 直接接；仅展示，不需要自建计费后端 |
| 模型参数结构 | `input_params`、payload 配置 | 当前画布模型结构与 BizyAir 不同 | 复制协议，再增加一层适配器 |
| Prompt 翻译 | `/v1/translate` | 尚未接入 | 直接接 |
| 快捷创作模型 | `/v1/playgrounds?media_type=IMAGE\|VIDEO` | 尚未接入 | 复制 `playgroundService` 和表单组件 |
| 快捷创作任务 | `/v1/playground/task/create`、查询、取消、历史 | 尚未接入 | 原型期可浏览器直连；SaaS 期统一走服务端任务入口 |
| 快捷创作询价 | `/pricing/v1/playground/indicative_price` | 尚未接入 | 直接接 |
| 派生模型能力 | `/v1/playground/derivations` | 尚未接入 | 可复制能力协议、分镜/打光/角度等前端组件 |
| 派生任务提交 | `/v1/playground/task/create` + `parent_output_id` | 尚未接入 | 前端链路可复用，父任务和输出必须由 UW 持久化 |
| 文件上传 | `/v1/upload/token` + OSS 临时 STS | UW 已有自己的上传抽象 | 可以接；上传完成后结果仍需转存到 UW 存储 |
| 官方模型 OpenAPI | `/v1/modelzoo/tasks/openapi/{endpoint}`、查询接口 | 尚未接入 | 协议可直接用，但必须由后端持有 API Key 并代理调用 |
| 社区作品/MCP 目录 | `/meta/v1/creations/*`、公开 MCP 接口 | 可选 | 可以直接读取；是否纳入 UW 产品需另行取舍 |

### 可直接复用的 BizHome 代码

- 服务协议和类型：
  - `src/services/modelzooService.ts`
  - `src/services/playgroundService.ts`
  - `src/components/playground/widgets/derivative/store/derivativeService.ts`
- 快捷创作 UI：
  - `src/components/playground/QuickCreatePanel.tsx`
  - `src/components/playground/shell/*`
  - `src/components/playground/widgets/*`
- 派生能力 UI：
  - 角度、灯光、扩图、遮罩和多角度表单组件
  - 历史任务的“做同款”和派生入口

这些代码需要去掉 BizHome 的 `next-intl`、主题变量和 `clientFetch` 全局耦合，转成 Unlimited Works 自己的服务接口与组件约定。

### 不要直接复制的部分

- BizHome 加密 Cookie 和 `clientFetch` 登录跳转逻辑：UW 已有更适合自己的 HttpOnly 会话。
- BizHome 中间件中的临时 `dev_user=bizyair`：属于临时放行逻辑，不能进入 SaaS。
- BizHome 的多站点路由、灰度发布和 WAP 部署逻辑：与当前 UW 架构无关。
- Electron、桌面文件桥、本机 Host Command 等代码：最终 SaaS 不采用桌面运行时。

---

## 二、需要后端开发

| 后端模块 | 为什么不能只靠前端 | 最小交付 |
| --- | --- | --- |
| SaaS 身份与租户 | BizyAir 只证明“是谁”，不提供 UW 的团队、项目、角色和权限 | `users`、`organizations`、`members`、`projects`、`roles`；保存 `bizyair_user_id` 映射 |
| 凭据服务 | BizyAir 会话或 API Key 不能长期明文放在浏览器/数据库 | 按用户加密保存 Token/API Key；支持重新授权、吊销、审计和密钥轮换 |
| 统一任务服务 | BizyAir 只返回 `request_id`；页面关闭后不能依赖浏览器轮询 | `POST /tasks`、`GET /tasks/:id`、取消、幂等键、并发限制、重试、Webhook 回调 |
| Webhook 回调 | 官方 API 支持任务完成回调，但必须自行接收和鉴权 | 公网 HTTPS 回调路由、签名/自定义 Authorization 校验、重复回调幂等 |
| 文件与结果服务 | 官方文档明确输出 CDN URL 不保证长期可用 | 任务完成后自动转存对象存储、计算校验值、生成缩略图、签名 URL 和生命周期策略 |
| 项目/画布持久化 | 当前数据主要在 IndexedDB/localStorage，无法跨设备和多人协作 | 服务端保存项目、画布、版本和自动保存快照；前端 Repository 改为 API 实现 |
| 用量与计费 | BizyAir 扣的是 BizyAir 账户余额，不是 UW 自己的套餐 | 若 UW 收费：套餐、额度账本、订单、支付回调、退款、对账；若纯透传：至少记录 BizyAir 实际成本 |
| 资产归属 | BizyAir 任务输出属于外部资源，UW 仍需知道它属于哪个用户和项目 | `task -> output -> asset -> project/owner` 关联，支持删除、导出和审计 |
| 安全与运维 | 浏览器直连模式缺少统一限流、审计和异常收敛 | 速率限制、SSRF 防护、日志脱敏、模型/token 脱敏、指标告警、失败补偿 |
| Agent/技能/插件运行时 | UI 可以复用，但执行需要隔离环境和权限 | 服务端沙箱、资源限制、工具白名单、运行日志和结果回收 |

### 建议的最小后端接口

```text
POST   /api/tasks                 创建统一生成任务（含幂等键）
GET    /api/tasks/:id             查询任务和输出
POST   /api/tasks/:id/cancel      取消任务
POST   /api/webhooks/bizyair      接收 BizyAir 完成回调
GET    /api/projects              项目与画布列表
PUT    /api/projects/:id/canvas   画布版本和自动保存
GET    /api/assets                用户/项目资产
GET    /api/usage                 用户额度与成本明细
```

---

## 三、两种接入路线

### 路线 A：快速研究版

适合当前 1:1 还原和功能验证。

1. 使用现有 BizyAir 登录和 HttpOnly 会话。
2. 移植 Model Zoo、快捷创作和派生模型服务及 UI。
3. 浏览器通过 UW 同源代理直接调用 BizyAir 网站接口。
4. 项目、画布和结果先保留本地存储。
5. 暂不建设 UW 自有计费和团队体系。

优点是上线快；缺点是依赖 BizyAir 网站接口、无法跨设备，也不能作为正式 SaaS。

### 路线 B：正式 SaaS

推荐作为产品化目标。

1. 登录仍可使用 BizyAir OAuth/邮箱，但 UW 建立自己的用户和租户。
2. 生产模型调用优先使用 BizyAir 官方 OpenAPI，API Key 只存在服务端。
3. 所有模型调用统一进入 UW Task Service。
4. 任务结果通过 Webhook 或服务端轮询落库，并立即转存 UW 对象存储。
5. 画布、项目、资产全部改为服务端 Repository。
6. UW 计费与 BizyAir 成本分开建模，通过用量和成本账本对账。

**推荐原则：网站会话接口用于快速复刻；正式 SaaS 使用官方 OpenAPI + UW Task Service。**

---

## 四、实施优先级

1. `P0`：移植 Model Zoo、快捷创作、派生模型和文件上传到 UW 前端。
2. `P0`：建立统一 Provider/Model 适配层，把 BizyAir 参数 schema 映射到 UW 画布节点。
3. `P1`：建立 Task Service、凭据加密、幂等提交和状态查询。
4. `P1`：建立生成结果转存与项目/画布服务端持久化。
5. `P2`：建立团队权限、用量账本、套餐/订单和支付回调。
6. `P2`：接入 Agent、技能和插件服务端运行时。

