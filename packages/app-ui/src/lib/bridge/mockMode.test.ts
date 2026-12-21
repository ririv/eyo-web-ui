import { afterEach, describe, expect, it, vi } from 'vitest';

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe('Mock 启动边界', () => {
  it.each([
    { mode: 'mock', dev: false, search: '', expected: true },
    { mode: 'production', dev: false, search: '?mock', expected: false },
    { mode: 'development', dev: true, search: '?mock', expected: true },
    { mode: 'development', dev: true, search: '', expected: false },
  ])('$mode / $search → $expected', async ({ mode, dev, search, expected }) => {
    vi.resetModules();
    vi.stubEnv('MODE', mode);
    vi.stubEnv('DEV', dev);
    vi.stubGlobal('window', { location: { search } });
    expect((await import('./mockMode')).isMock).toBe(expected);
  });
});
