import { afterEach, beforeEach, vi } from 'vitest';

vi.mock('../../stores/sharedMessageStore.svelte', () => ({
  sharedMessageStore: {
    info: vi.fn(),
    success: vi.fn(),
    warning: vi.fn(),
    error: vi.fn(),
  },
}));
vi.mock('../../stores/serverRetryStore.svelte', () => ({
  serverRetryStore: {
    setTurnRetry: vi.fn(),
    clear: vi.fn(),
  },
}));

export function useMockBridgeTimers() {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.stubGlobal('window', globalThis);
    // 此组用例模拟浏览器，语言运行时也需要对应的存储端口。
    vi.stubGlobal('localStorage', { getItem: vi.fn(() => null), setItem: vi.fn() });
  });

  afterEach(() => {
    vi.clearAllTimers();
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });
}
