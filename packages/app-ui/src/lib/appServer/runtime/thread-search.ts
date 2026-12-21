import type { JsonRpcId } from '@ririv/codex-api/jsonrpc';
import type { AppServerThreadSearchPartialNotification } from '@ririv/codex-api';
import type { AppServerThreadSearchResponse } from '@ririv/codex-api';
import type { AppServerThreadSearchResult } from '@ririv/codex-api';

export type ThreadSearchRequest = {
  result: Promise<AppServerThreadSearchResponse>;
  cancel: () => Promise<void>;
};

export type ThreadSearchPartial = (rows: AppServerThreadSearchResult[]) => void;

const listeners = new Map<JsonRpcId, ThreadSearchPartial>();

export function dispatchThreadSearchPartial(params: AppServerThreadSearchPartialNotification) {
  listeners.get(params.requestId)?.(params.data);
}

export function openThreadSearchRequest(
  id: JsonRpcId,
  onPartial: ThreadSearchPartial,
  send: () => Promise<AppServerThreadSearchResponse>,
  sendCancel: () => Promise<unknown>,
): ThreadSearchRequest {
  let isPending = true;
  const stop = () => {
    isPending = false;
    listeners.delete(id);
  };
  // 在真正发出请求前订阅。同一请求的最终响应或取消一律终止增量订阅。
  listeners.set(id, onPartial);
  const result = send().finally(stop);
  return {
    result,
    async cancel() {
      if (!isPending) return;
      stop();
      await sendCancel();
    },
  };
}
