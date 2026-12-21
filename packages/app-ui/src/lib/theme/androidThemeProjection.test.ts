// @vitest-environment jsdom

import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ThemeSchemeSource, ThemeScheme, ThemeTokenValues } from '@ririv/theme-runtime';
import { createAppThemeRuntime } from './definitions';
import { ACCENT_COLORS, createAccentPreference } from './accentPreference';
import { installAndroidThemeProjection, projectAndroidTheme } from './androidThemeProjection';
import { argb, mapNativePalette } from './nativePalette';
import * as nativeTheme from '../bridge/nativeTheme';
import {
  androidSystemThemeSource,
  readStoredAppearance,
  writeBrowserSchemePreference,
} from './appThemePreferenceStorage';
import { ACCENT_PREFERENCES_STORAGE_KEY, APPEARANCE_SCHEME_STORAGE_KEY } from '../storageKeys';

const rpc = vi.hoisted(() => vi.fn(() => Promise.resolve({})));
vi.mock('../appServer/runtime/dispatcher', () => ({ callNativeUiHost: rpc }));

const systemLight: ThemeSchemeSource = {
  getScheme: () => 'light',
  subscribe: () => () => {},
};

const red = argb(255, 0, 0, 255);
const green = argb(0, 255, 0, 255);
const readAccent = (_scheme: ThemeScheme, tokens: ThemeTokenValues) =>
  mapNativePalette(() => (tokens['--color-accent'] === '#ff0000' ? red : green));

afterEach(() => {
  vi.restoreAllMocks();
  delete window.WebUiThemeHost;
  localStorage.removeItem(APPEARANCE_SCHEME_STORAGE_KEY);
  localStorage.removeItem(ACCENT_PREFERENCES_STORAGE_KEY);
  rpc.mockClear();
});

describe('Android 主题投影', () => {
  it('没有主题改色时只保存明暗偏好，不保存随包色值的副本', () => {
    const theme = createAppThemeRuntime(systemLight);
    expect(projectAndroidTheme(theme)).toEqual({ scheme: 'system', colors: null });
    theme.setSchemePreference('dark');
    expect(projectAndroidTheme(theme)).toEqual({ scheme: 'dark', colors: null });
    theme.dispose();
  });

  it('主题叠层改色时解析两套色值，不改变当前 Web 外观', () => {
    const theme = createAppThemeRuntime(systemLight);
    theme.registerTheme({
      id: 'custom',
      name: { zh: '测试主题', en: 'Test theme' },
      tokens: { light: { '--color-accent': '#ff0000' }, dark: { '--color-accent': '#00ff00' } },
    });
    theme.setThemeIds(['custom']);
    const before = theme.getSnapshot();
    expect(projectAndroidTheme(theme, readAccent)).toEqual({
      scheme: 'system',
      colors: { light: mapNativePalette(() => red), dark: mapNativePalette(() => green) },
    });
    expect(theme.getSnapshot()).toBe(before);
    theme.dispose();
  });

  it('用户强调色投影到 Android 两套配色', () => {
    const accent = createAccentPreference();
    const theme = createAppThemeRuntime(systemLight, accent);
    accent.select('green', localStorage);
    const read = vi.fn(readAccent);
    expect(projectAndroidTheme(theme, read)).toMatchObject({ scheme: 'system', colors: {} });
    expect(read.mock.calls.map(([, tokens]) => tokens['--color-accent']))
      .toEqual([ACCENT_COLORS.green.light, ACCENT_COLORS.green.dark]);
    accent.select('theme', localStorage);
    expect(projectAndroidTheme(theme)).toEqual({ scheme: 'system', colors: null });
    theme.dispose();
  });

  it('有宿主时明暗偏好从宿主读取，浏览器写入本地存储', () => {
    localStorage.setItem(APPEARANCE_SCHEME_STORAGE_KEY, 'light');
    window.WebUiThemeHost = { schemePreference: 'dark', scheme: 'dark', systemScheme: 'light' };
    expect(readStoredAppearance().schemePreference).toBe('dark');
    writeBrowserSchemePreference('system');
    expect(localStorage.getItem(APPEARANCE_SCHEME_STORAGE_KEY)).toBe('light');
    delete window.WebUiThemeHost;
    writeBrowserSchemePreference('system');
    expect(readStoredAppearance().schemePreference).toBe('system');
  });

  it('用宿主配置变化通知更新跟随系统的配色', () => {
    window.WebUiThemeHost = { schemePreference: 'system', scheme: 'light', systemScheme: 'light' };
    const theme = createAppThemeRuntime(androidSystemThemeSource());
    expect(theme.getSnapshot().scheme).toBe('light');
    window.dispatchEvent(
      new CustomEvent('web-ui:system-configuration', { detail: { systemScheme: 'dark' } }),
    );
    expect(theme.getSnapshot().scheme).toBe('dark');
    theme.setSchemePreference('dark');
    window.dispatchEvent(
      new CustomEvent('web-ui:system-configuration', { detail: { systemScheme: 'light' } }),
    );
    expect(theme.getSnapshot().scheme).toBe('dark');
    theme.dispose();
  });

  it('系统明暗切换不重复探测原生颜色，手动切换只同步新偏好', () => {
    window.WebUiThemeHost = { schemePreference: 'system', scheme: 'light', systemScheme: 'light' };
    const theme = createAppThemeRuntime(androidSystemThemeSource());
    theme.registerTheme({
      id: 'custom',
      name: { zh: '测试', en: 'Test' },
      tokens: { dark: { '--color-accent': '#ff0000' } },
    });
    theme.setThemeIds(['custom']);
    const read = vi.spyOn(nativeTheme, 'readNativePalette').mockReturnValue(mapNativePalette(() => red));
    const dispose = installAndroidThemeProjection(theme, vi.fn());
    expect(read).toHaveBeenCalledTimes(2);
    window.dispatchEvent(
      new CustomEvent('web-ui:system-configuration', { detail: { systemScheme: 'dark' } }),
    );
    expect(rpc).toHaveBeenCalledTimes(1);
    theme.setSchemePreference('light');
    expect(read).toHaveBeenCalledTimes(2);
    expect(rpc).toHaveBeenLastCalledWith('i-platform/appTheme/update', {
      scheme: 'light', colors: expect.any(Object),
    });
    dispose();
    theme.dispose();
  });

  it('插件准备完成后只同步最新选择，销毁后不写入', async () => {
    window.WebUiThemeHost = { schemePreference: 'system', scheme: 'light', systemScheme: 'light' };
    const theme = createAppThemeRuntime(systemLight);
    const prep = Promise.withResolvers<void>();
    const report = vi.fn();
    const dispose = installAndroidThemeProjection(theme, report, () => prep.promise);
    theme.setSchemePreference('dark');
    expect(rpc).not.toHaveBeenCalled();
    prep.resolve();
    await prep.promise;
    expect(rpc).toHaveBeenCalledExactlyOnceWith('i-platform/appTheme/update', {
      scheme: 'dark',
      colors: null,
    });
    dispose();
    theme.setSchemePreference('system');
    expect(rpc).toHaveBeenCalledTimes(1);
    expect(report).not.toHaveBeenCalled();
    theme.dispose();
  });
});
