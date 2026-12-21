import { BackendReplyLostError } from '../runtime/pending';

export class UnconfirmedMessageDeliveryError extends Error {
  constructor(cause: BackendReplyLostError) {
    super('消息请求没有收到服务端回执', { cause });
    this.name = 'UnconfirmedMessageDeliveryError';
  }
}

// 只包装真正的发消息 RPC。准备模型、环境或文件时断线并不表示消息已经发出。
export function trackMessageDelivery<T>(request: Promise<T>): Promise<T> {
  return request.catch((error: unknown) => {
    if (error instanceof BackendReplyLostError) throw new UnconfirmedMessageDeliveryError(error);
    throw error;
  });
}
