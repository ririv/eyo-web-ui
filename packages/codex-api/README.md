# Codex API

该包提供与 Codex app-server 通信所需的协议类型、JSON-RPC 基础能力和无界面副作用的领域 API。

包内只描述 Codex 协议与 RPC 调用，不依赖 Svelte、应用状态、国际化文案、Mock 控制或宿主平台能力。`app-ui` 负责把这些纯 API 组合进界面状态与桌面、移动端传输适配层。

## 边界

- `src/generated/app-server-protocol`：由 Codex 源码生成的协议类型。
- `src/protocol.ts`：前端实际使用的稳定类型别名和少量协议构造函数。
- `src/api`：按账号、配置、会话拆分的 RPC 方法。
- `src/jsonrpc.ts`：与传输无关的 JSON-RPC 编解码。

宿主扩展方法、会话渲染状态和通知映射不属于该包。

## 协议来源

生成类型对应 Codex `rust-v0.179.0`（`def35dcf1e`）的 app-server 协议。同步上游时，用对应源码的导出更新此目录；不手工修改生成的类型。

会话历史仍通过现有的分页接口读取。`clientTurnId` 与消息的 `clientId` 是不同字段；Mock 没有客户端轮次标识时明确返回 `null`。前端不跨恢复请求复用旧分页结果，因此不使用新增的 `itemsRevision` 来复用缓存。
