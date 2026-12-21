/** Codex API 只依赖 RPC 调用能力，不感知具体传输和界面状态。 */
export interface CodexRpcClient {
  rpc<TResponse = unknown>(method: string, params?: Record<string, unknown>): Promise<TResponse>;
}
