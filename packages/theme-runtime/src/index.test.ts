import { describe, expect, it, vi } from 'vitest';
import {
  createThemeRuntime,
  type ThemeDefinition,
  type ThemeSchemeSource,
  type ThemeTokenDefinition,
} from '.';

const TOKEN: ThemeTokenDefinition = Object.freeze({
  variable: '--surface-primary',
  description: '主要表面。',
  valueType: 'color',
  defaults: Object.freeze({ light: 'white', dark: 'black' }),
});
const TEXT: ThemeTokenDefinition = Object.freeze({
  variable: '--text-primary',
  description: '主要文字。',
  valueType: 'color',
  defaults: Object.freeze({ light: 'black', dark: 'white' }),
});

function theme(id: string, tokens: ThemeDefinition['tokens']): ThemeDefinition {
  return { id, name: { en: id, zh: id }, tokens };
}

function systemSource(initial: 'light' | 'dark') {
  let scheme = initial;
  const listeners = new Set<() => void>();
  const source: ThemeSchemeSource = {
    getScheme: () => scheme,
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
  return {
    source,
    listeners,
    set(next: 'light' | 'dark') {
      scheme = next;
      for (const listener of listeners) listener();
    },
  };
}

describe('ThemeRuntime', () => {
  it('明暗偏好独立于主题：system 跟随系统，固定值不受系统变化影响', () => {
    const system = systemSource('dark');
    const runtime = createThemeRuntime({ tokens: [TOKEN], systemSchemeSource: system.source });
    expect(runtime.getSnapshot()).toMatchObject({
      schemePreference: 'system',
      scheme: 'dark',
      tokens: { '--surface-primary': 'black' },
    });

    const pair = runtime.getSnapshot().tokensByScheme;
    expect(pair.dark).toBe(runtime.getSnapshot().tokens);
    system.set('light');
    expect(runtime.getSnapshot().scheme).toBe('light');
    expect(runtime.getSnapshot().tokensByScheme).toBe(pair);
    expect(runtime.getSnapshot().tokens).toBe(pair.light);

    runtime.setSchemePreference('dark');
    expect(runtime.getSnapshot().tokensByScheme).toBe(pair);
    system.set('light');
    expect(runtime.getSnapshot()).toMatchObject({ schemePreference: 'dark', scheme: 'dark' });
    expect(() => runtime.setSchemePreference('sepia' as never)).toThrow('明暗偏好无效：sepia');

    runtime.dispose();
    expect(system.listeners.size).toBe(0);
  });

  it('主题列表从下往上叠加，每个主题只覆盖自己写了的 token', () => {
    const runtime = createThemeRuntime({
      tokens: [TOKEN, TEXT],
      systemSchemeSource: systemSource('light').source,
      themes: [
        theme('base', { light: { '--surface-primary': 'ivory', '--text-primary': 'brown' } }),
        theme('accent', { light: { '--surface-primary': 'pink' } }),
      ],
      themeIds: ['base', 'accent'],
    });
    expect(runtime.getSnapshot().tokens).toEqual({
      '--surface-primary': 'pink',
      '--text-primary': 'brown',
    });
    expect(runtime.getSnapshot().activeThemes.map((entry) => entry.id)).toEqual(['base', 'accent']);

    runtime.setThemeIds(['accent', 'base']);
    expect(runtime.getSnapshot().tokens['--surface-primary']).toBe('ivory');
    expect(() => runtime.setThemeIds(['base', 'base'])).toThrow('主题列表重复：base');
    runtime.dispose();
  });

  it('只写一种模式的主题在另一种模式下不起作用', () => {
    const runtime = createThemeRuntime({
      tokens: [TOKEN],
      systemSchemeSource: systemSource('light').source,
      themes: [theme('night', { dark: { '--surface-primary': 'navy' } })],
      themeIds: ['night'],
    });
    expect(runtime.getSnapshot().tokens['--surface-primary']).toBe('white');
    runtime.setSchemePreference('dark');
    expect(runtime.getSnapshot().tokens['--surface-primary']).toBe('navy');
    expect(() => runtime.registerTheme(theme('empty', {}))).toThrow(
      '主题至少要提供 light 或 dark：empty',
    );
    runtime.dispose();
  });

  it('列表里未注册的主题被跳过，注册后自动生效，撤销后列表不变', () => {
    const runtime = createThemeRuntime({
      tokens: [TOKEN],
      systemSchemeSource: systemSource('light').source,
      themeIds: ['plugin'],
    });
    expect(runtime.getSnapshot()).toMatchObject({
      themeIds: ['plugin'],
      activeThemes: [],
      tokens: { '--surface-primary': 'white' },
    });

    const definition = theme('plugin', { light: { '--surface-primary': 'beige' } });
    const unregister = runtime.registerTheme(definition);
    expect(runtime.getSnapshot().tokens['--surface-primary']).toBe('beige');
    expect(() => runtime.registerTheme(definition)).toThrow('主题重复：plugin');

    unregister();
    expect(runtime.getSnapshot()).toMatchObject({
      themeIds: ['plugin'],
      activeThemes: [],
      tokens: { '--surface-primary': 'white' },
    });
    expect(() => runtime.registerTheme(definition)).not.toThrow();
    runtime.dispose();
  });

  it('撤销变量后结果不再输出仍被主题引用的变量', () => {
    const runtime = createThemeRuntime({
      tokens: [TOKEN],
      systemSchemeSource: systemSource('light').source,
    });
    const extra = { ...TOKEN, variable: '--extra' as const, description: 'extra' };
    const removeToken = runtime.registerToken(extra);
    runtime.registerTheme(theme('uses-extra', { light: { '--extra': 'pink' } }));
    runtime.setThemeIds(['uses-extra']);
    expect(runtime.getSnapshot().tokens['--extra']).toBe('pink');
    removeToken();
    expect(runtime.getSnapshot().tokens).not.toHaveProperty('--extra');
    expect(runtime.getSnapshot().tokensByScheme.dark).not.toHaveProperty('--extra');
    expect(() => runtime.registerTheme(theme('late', { light: { '--extra': 'red' } }))).toThrow(
      '主题引用了未注册 Token：--extra',
    );
    runtime.dispose();
  });

  it('偏好层叠在所有主题之上，before-preference 可取到主题本身的值', () => {
    const listeners = new Set<() => void>();
    let preferred = { '--surface-primary': { light: 'gold', dark: 'olive' } } as const;
    const runtime = createThemeRuntime({
      tokens: [TOKEN],
      systemSchemeSource: systemSource('light').source,
      themes: [theme('base', { light: { '--surface-primary': 'ivory' } })],
      themeIds: ['base'],
      preferredTokenSource: {
        getTokens: () => preferred,
        subscribe(listener) {
          listeners.add(listener);
          return () => listeners.delete(listener);
        },
      },
    });
    expect(runtime.getSnapshot().tokens['--surface-primary']).toBe('gold');
    expect(runtime.resolveTokens('light', 'before-preference')['--surface-primary']).toBe('ivory');
    expect(runtime.resolveTokens('dark')['--surface-primary']).toBe('olive');

    preferred = { '--surface-primary': { light: 'teal', dark: 'olive' } };
    for (const listener of listeners) listener();
    expect(runtime.getSnapshot().tokens['--surface-primary']).toBe('teal');
    runtime.dispose();
    expect(listeners.size).toBe(0);
  });

  it('单个监听器抛错不阻断其余监听器，错误异步重新抛出', () => {
    const deferred = vi.spyOn(globalThis, 'queueMicrotask').mockImplementation(() => {});
    const runtime = createThemeRuntime({
      tokens: [TOKEN],
      systemSchemeSource: systemSource('light').source,
    });
    const reached = vi.fn();
    runtime.subscribe(() => {
      throw new Error('boom');
    });
    runtime.subscribe(reached);
    runtime.setSchemePreference('dark');
    expect(reached).toHaveBeenCalledOnce();
    expect(deferred).toHaveBeenCalledOnce();
    deferred.mockRestore();
    runtime.dispose();
  });

  it('Token 自省按变量名排序', () => {
    const runtime = createThemeRuntime({
      tokens: [TOKEN, TEXT],
      systemSchemeSource: systemSource('light').source,
    });
    expect(runtime.inspectTokens()).toEqual([
      { variable: '--surface-primary', description: '主要表面。', valueType: 'color' },
      { variable: '--text-primary', description: '主要文字。', valueType: 'color' },
    ]);
    runtime.dispose();
  });
});
