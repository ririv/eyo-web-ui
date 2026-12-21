import { describe, expect, it } from 'vitest';

const sources = import.meta.glob<string>(
  ['../index.ts', './**/*.{ts,svelte}', '!./paraglide/**', '!./**/*.test.ts'],
  { query: '?raw', import: 'default', eager: true },
);

describe('agent-ui 协议边界', () => {
  it('组件库不依赖后端协议、宿主应用或其别名', () => {
    const violations = Object.entries(sources)
      .filter(([, source]) =>
        /from\s+['"](?:@ririv\/codex-api|@ririv\/app-ui|\$lib\/)/.test(source),
      )
      .map(([file]) => file);

    expect(Object.keys(sources).length).toBeGreaterThan(50);
    expect(violations).toEqual([]);
  });
});
