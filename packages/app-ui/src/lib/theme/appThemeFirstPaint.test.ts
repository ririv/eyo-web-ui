// @vitest-environment jsdom

import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ThemeSchemeSource } from '@ririv/theme-runtime';
import indexHtml from '../../../index.html?raw';
import { installThemePresenter } from './presenter';
import { createAppThemeRuntime } from './definitions';
import { installAppThemeFirstPaintRecorder } from './appThemeFirstPaint';
import {
  APPEARANCE_FIRST_PAINT_STORAGE_KEY,
  APPEARANCE_SCHEME_STORAGE_KEY,
  APPEARANCE_THEMES_STORAGE_KEY,
} from '../storageKeys';

const systemLight: ThemeSchemeSource = {
  getScheme: () => 'light',
  subscribe: () => () => {},
};

function recorded(): unknown {
  return JSON.parse(localStorage.getItem(APPEARANCE_FIRST_PAINT_STORAGE_KEY) ?? 'null');
}

function runStartupScript(): void {
  const script = /<script>([\s\S]*?)<\/script>/.exec(indexHtml)?.[1];
  if (!script) throw new Error('index.html 缺少主题启动脚本');
  new Function(script)();
}

function storeRecord(themes: readonly string[], record: object): void {
  localStorage.setItem(APPEARANCE_THEMES_STORAGE_KEY, JSON.stringify(themes));
  localStorage.setItem(APPEARANCE_FIRST_PAINT_STORAGE_KEY, JSON.stringify(record));
}

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  delete window.WebUiThemeHost;
  document.getElementById('theme-first-paint')?.remove();
  localStorage.clear();
  document.documentElement.removeAttribute('style');
  document.documentElement.className = '';
});

describe('首帧主题记录', () => {
  const cache = {
    themes: ['custom'],
    light: { '--color-accent': '#ff0000' },
    dark: { '--color-accent': '#00ff00' },
  };

  it('只保存两套颜色中偏离默认的应用变量，明暗变化不重写缓存', () => {
    const theme = createAppThemeRuntime(systemLight);
    const dispose = installAppThemeFirstPaintRecorder(theme);
    expect(recorded()).toEqual({ themes: [], light: {}, dark: {} });
    theme.registerTheme({
      id: 'custom',
      name: { zh: '测试主题', en: 'Test theme' },
      tokens: { light: cache.light, dark: cache.dark },
    });
    theme.setThemeIds(['custom']);
    expect(recorded()).toEqual(cache);
    const write = vi.spyOn(Storage.prototype, 'setItem');
    theme.setSchemePreference('dark');
    expect(write).not.toHaveBeenCalled();
    dispose();
    theme.dispose();
  });

  it('系统明暗变化后直接使用对应的首帧配色，运行时接管后不残留', () => {
    storeRecord(cache.themes, cache);
    vi.stubGlobal('matchMedia', () => ({ matches: true }));
    runStartupScript();
    const root = document.documentElement;
    expect(root.classList.contains('dark')).toBe(true);
    expect(getComputedStyle(root).getPropertyValue('--color-accent')).toBe('#00ff00');

    const theme = createAppThemeRuntime(systemLight);
    const dispose = installThemePresenter(theme);
    expect(document.getElementById('theme-first-paint')).toBeNull();
    expect(root.style.getPropertyValue('--color-accent')).toBe('');
    expect(getComputedStyle(root).getPropertyValue('--color-accent')).toBe('#8e51ff');
    dispose();
    theme.dispose();
  });

  it('Android 首帧以宿主实际配色为准', () => {
    storeRecord(cache.themes, cache);
    window.WebUiThemeHost = { schemePreference: 'light', scheme: 'light', systemScheme: 'dark' };
    runStartupScript();
    expect(getComputedStyle(document.documentElement).getPropertyValue('--color-accent')).toBe('#ff0000');
  });

  it('主题列表变化后不使用旧记录', () => {
    localStorage.setItem(APPEARANCE_SCHEME_STORAGE_KEY, 'dark');
    storeRecord(['other'], cache);
    runStartupScript();
    expect(document.documentElement.classList.contains('dark')).toBe(true);
    expect(document.getElementById('theme-first-paint')).toBeNull();
  });
});
