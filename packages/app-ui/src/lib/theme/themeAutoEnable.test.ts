import { describe, expect, it } from 'vitest';
import { createThemeRuntime } from '@ririv/theme-runtime';
import { installThemeAutoEnable } from './themeAutoEnable';

describe('主题自动启用', () => {
  it('首次出现时加到列表顶部，用户移除后不再加回', async () => {
    const theme = createThemeRuntime({
      tokens: [],
      systemSchemeSource: { getScheme: () => 'light', subscribe: () => () => {} },
      themeIds: ['base'],
    });
    let recorded: readonly string[] = [];
    let stored: readonly string[] = [];
    const dispose = installThemeAutoEnable(theme, {
      readRecorded: () => recorded,
      writeRecorded: (ids) => { recorded = ids; },
      writeThemeIds: (ids) => { stored = ids; },
    });

    theme.registerTheme({ id: 'auto', name: { en: 'Auto', zh: '自动' }, tokens: { light: {} }, autoEnable: true });
    await Promise.resolve();
    expect(theme.getSnapshot().themeIds).toEqual(['base', 'auto']);
    expect(stored).toEqual(['base', 'auto']);
    expect(recorded).toEqual(['auto']);

    theme.setThemeIds(['base']);
    await Promise.resolve();
    expect(theme.getSnapshot().themeIds).toEqual(['base']);
    dispose();
    theme.dispose();
  });
});
