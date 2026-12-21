import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createThemeRuntime, type ThemeDefinition } from '@ririv/theme-runtime';
import { APPEARANCE_SCHEME_STORAGE_KEY, APPEARANCE_THEMES_STORAGE_KEY } from '../storageKeys';

vi.mock('./preferences', () => ({ initLocale: vi.fn() }));
vi.mock('../theme/presenter', () => ({ installThemePresenter: () => vi.fn() }));
vi.mock('../theme/appThemeFirstPaint', () => ({
  installAppThemeFirstPaintRecorder: () => vi.fn(),
}));
vi.mock('../stores/settings.svelte', () => ({
  settings: { bindThemes: () => vi.fn() },
}));

import { createThemeStartup, type CoreStartupState } from './themeStartup';

const custom: ThemeDefinition = {
  id: 'custom',
  name: { en: 'Custom', zh: '自定义' },
  tokens: { light: { '--color-accent': 'pink' } },
};

let storage: Map<string, string>;

function startup() {
  const theme = createThemeRuntime({
    tokens: [{ variable: '--color-accent', defaults: { light: 'blue', dark: 'blue' }, description: '强调色', valueType: 'color' }],
    systemSchemeSource: { getScheme: () => 'light', subscribe: () => () => {} },
  });
  const states: CoreStartupState[] = [];
  const controller = createThemeStartup(theme, (state) => states.push(state));
  return { theme, states, controller };
}

describe('主题启动', () => {
  beforeEach(() => {
    storage = new Map();
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => storage.get(key) ?? null,
      setItem: (key: string, value: string) => storage.set(key, value),
      removeItem: (key: string) => storage.delete(key),
    });
  });

  it('主题都已注册时直接激活，不等待插件', async () => {
    storage.set(APPEARANCE_SCHEME_STORAGE_KEY, 'dark');
    storage.set(APPEARANCE_THEMES_STORAGE_KEY, '["custom"]');
    const { theme, states, controller } = startup();
    theme.registerTheme(custom);
    const resolveExternalThemes = vi.fn();

    await controller.start(resolveExternalThemes);

    expect(resolveExternalThemes).not.toHaveBeenCalled();
    expect(theme.getSnapshot()).toMatchObject({ schemePreference: 'dark', themeIds: ['custom'] });
    expect(states.at(-1)).toEqual({ type: 'ready' });
  });

  it('未注册的主题先等待插件；插件失败时仍启动并跳过该主题', async () => {
    storage.set(APPEARANCE_THEMES_STORAGE_KEY, '["custom"]');
    const { theme, states, controller } = startup();
    vi.spyOn(console, 'error').mockImplementation(() => {});

    await controller.start(async () => {
      throw new Error('plugin registry failed');
    });

    expect(states.at(-1)).toEqual({ type: 'ready' });
    expect(theme.getSnapshot().activeThemes).toEqual([]);
    theme.registerTheme(custom);
    expect(theme.getSnapshot().tokens['--color-accent']).toBe('pink');
  });

  it('存储损坏时进入恢复状态，重置后以默认外观启动', async () => {
    storage.set(APPEARANCE_SCHEME_STORAGE_KEY, 'sepia');
    storage.set(APPEARANCE_THEMES_STORAGE_KEY, '["custom"]');
    const { theme, states, controller } = startup();

    await controller.start(vi.fn());
    expect(states.at(-1)).toMatchObject({ type: 'themeRecovery' });

    controller.resetAppearance();
    expect(storage.has(APPEARANCE_SCHEME_STORAGE_KEY)).toBe(false);
    expect(storage.has(APPEARANCE_THEMES_STORAGE_KEY)).toBe(false);
    expect(theme.getSnapshot()).toMatchObject({ schemePreference: 'system', themeIds: [] });
    expect(states.at(-1)).toEqual({ type: 'ready' });
  });
});
