export type JsonRpcId = number | string;

export type JsonRpcRequest = {
  jsonrpc: '2.0';
  id: JsonRpcId;
  method: string;
  params?: unknown;
};

export type JsonRpcNotification = {
  jsonrpc: '2.0';
  method: string;
  params?: unknown;
};

export type JsonRpcResponse = {
  jsonrpc: '2.0';
  id: JsonRpcId;
  result?: unknown;
  error?: { code: number; message: string; data?: unknown };
};

export type JsonRpcMessage = JsonRpcRequest | JsonRpcNotification | JsonRpcResponse;

export function buildJsonRpcRequest(
  id: JsonRpcId,
  method: string,
  params?: Record<string, unknown>,
) {
  return JSON.stringify({ jsonrpc: '2.0', id, method, params });
}

export function buildJsonRpcResponse(
  id: JsonRpcId,
  result?: unknown,
  error?: { code: number; message: string; data?: unknown },
) {
  const payload: JsonRpcResponse = { jsonrpc: '2.0', id };
  if (error) {
    payload.error = error;
  } else {
    payload.result = result ?? null;
  }
  return JSON.stringify(payload);
}

export function isJsonRpcMessage(message: unknown): message is JsonRpcMessage {
  if (typeof message !== 'object' || message === null) return false;
  if ('type' in message) return false;
  if ('method' in message || 'id' in message) return true;
  return false;
}

export function normalizeJsonRpcId(id: JsonRpcId) {
  return String(id);
}
