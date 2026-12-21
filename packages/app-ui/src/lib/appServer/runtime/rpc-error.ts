export type JsonRpcErrorPayload = {
  code: number;
  message: string;
  data?: unknown;
};

/** 将协议错误转换成标准 Error，同时保留 JSON-RPC 诊断字段。 */
export class BridgeRpcError extends Error {
  readonly code: number;
  readonly data?: unknown;

  constructor(payload: JsonRpcErrorPayload) {
    super(payload.message);
    this.name = 'BridgeRpcError';
    this.code = payload.code;
    this.data = payload.data;
  }
}

/** 上游在初始化门禁只提供通用错误码和固定消息，在协议边界识别。 */
export function isAppServerNotInitialized(error: unknown): boolean {
  return (
    error instanceof BridgeRpcError && error.code === -32600 && error.message === 'Not initialized'
  );
}
