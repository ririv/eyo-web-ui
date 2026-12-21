import { describe, expect, it, vi } from 'vitest';

import { randomId } from './randomId';

const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

describe('randomId', () => {
  it('安全上下文下直接用 randomUUID', () => {
    const randomUUID = vi.fn(() => '11111111-2222-4333-8444-555555555555');
    vi.stubGlobal('crypto', { randomUUID, getRandomValues: vi.fn() });

    expect(randomId()).toBe('11111111-2222-4333-8444-555555555555');
    expect(randomUUID).toHaveBeenCalledOnce();

    vi.unstubAllGlobals();
  });

  it('非安全上下文缺少 randomUUID 时仍能生成合法 UUID v4', () => {
    // 局域网 IP 走 HTTP 时的真实形态：randomUUID 不存在，getRandomValues 可用。
    vi.stubGlobal('crypto', {
      getRandomValues: (bytes: Uint8Array) => {
        for (let index = 0; index < bytes.length; index += 1) bytes[index] = index * 17;
        return bytes;
      },
    });

    expect(randomId()).toMatch(UUID_V4);

    vi.unstubAllGlobals();
  });

  it('连续生成不重复', () => {
    const ids = new Set(Array.from({ length: 512 }, () => randomId()));
    expect(ids.size).toBe(512);
  });

  it('完全没有 Web Crypto 时明确报错，不静默返回弱随机值', () => {
    vi.stubGlobal('crypto', undefined);
    expect(() => randomId()).toThrow('无法生成随机标识');
    vi.unstubAllGlobals();
  });
});
