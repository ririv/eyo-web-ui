import { describe, expect, it } from 'vitest';
import { BridgeRpcError } from './rpc-error';

describe('BridgeRpcError', () => {
  it('作为标准错误展示消息并保留协议诊断字段', () => {
    const data = { providerId: 'local:termux' };
    const error = new BridgeRpcError({ code: -32_000, message: '连接失败', data });

    expect(error).toBeInstanceOf(Error);
    expect(error.message).toBe('连接失败');
    expect(error.code).toBe(-32_000);
    expect(error.data).toBe(data);
  });
});
