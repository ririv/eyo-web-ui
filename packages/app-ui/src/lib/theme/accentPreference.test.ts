import { describe, expect, it, vi } from 'vitest';
import type { ThemeScheme, ThemeSchemeSource } from '@ririv/theme-runtime';
import { ACCENT_PREFERENCES_STORAGE_KEY } from '../storageKeys';
import { ACCENT_COLORS, createAccentPreference, parseCustomAccent } from './accentPreference';
import { createAppThemeRuntime } from './definitions';

function storage() {
  const saved = new Map<string, string>();
  return {
    getItem: (key: string) => saved.get(key) ?? null,
    setItem: vi.fn((key: string, value: string) => { saved.set(key, value); }),
  };
}

function systemScheme(initial: ThemeScheme) {
  let current = initial;
  let listener: (() => void) | undefined;
  const source: ThemeSchemeSource = {
    getScheme: () => current,
    subscribe(callback) {
      listener = callback;
      return () => { listener = undefined; };
    },
  };
  return { source, change(next: ThemeScheme) { current = next; listener?.(); } };
}

function customAccent(light: string, dark = '') {
  const parsed = parseCustomAccent(light, dark);
  if (parsed.type !== 'custom') throw new Error('测试色值无效');
  return parsed;
}

function addAccent(
  preference: ReturnType<typeof createAccentPreference>,
  saved: ReturnType<typeof storage>,
  light: string,
  dark = '',
) {
  const entry = preference.add(customAccent(light, dark), saved);
  if (!entry) throw new Error('测试色值重复');
  return entry;
}

describe('强调色偏好', () => {
  it.each([
    ['blue', '#4c82f3', '#77a7ff'],
    ['teal', '#39a79a', '#5eead4'],
    ['green', '#3ba564', '#6bdc95'],
    ['orange', '#da733e', '#ffae70'],
    ['pink', '#db6094', '#f995c1'],
  ] as const)('预设 %s 的悬浮色和淡底色跟随当前主题主色', (preset, lightColor, darkColor) => {
    const preference = createAccentPreference();
    const theme = createAppThemeRuntime(systemScheme('light').source, preference);
    try {
      preference.select(preset, storage());
      const light = theme.resolveTokens('light');
      const dark = theme.resolveTokens('dark');
      expect(light['--color-accent']).toBe(lightColor);
      expect(dark['--color-accent']).toBe(darkColor);
      expect(light['--color-accent-hover']).toBe(`color-mix(in srgb, ${lightColor} 88%, black)`);
      expect(dark['--color-accent-hover']).toBe(`color-mix(in srgb, ${darkColor} 82%, white)`);
      expect(light['--color-accent-soft']).toBe(`color-mix(in srgb, ${lightColor} 8%, transparent)`);
      expect(dark['--color-accent-soft']).toBe(`color-mix(in srgb, ${darkColor} 12%, transparent)`);
      expect(light['--color-primary-button-foreground']).toBe('#ffffff');
      expect(dark['--color-primary-button-foreground']).toBe('#1a1b1e');
    } finally {
      theme.dispose();
    }
  });

  it.each([
    '{broken',
    '{"selected":"blue","custom":"#33aa77"}',
    '{"selected":"#33aa77","custom":[]}',
  ])('无效色板不阻断主题，原数据只在显式重置后更新：%s', (raw) => {
    const saved = storage();
    saved.setItem(ACCENT_PREFERENCES_STORAGE_KEY, raw);
    saved.setItem('theme', 'dark');
    saved.setItem.mockClear();
    const preference = createAccentPreference();
    const theme = createAppThemeRuntime(systemScheme('dark').source, preference);
    const initialTheme = theme.getSnapshot();
    preference.restore(saved);

    expect(preference.getState()).toEqual({ type: 'invalid' });
    expect(theme.getSnapshot().tokens).toEqual(initialTheme.tokens);
    expect(saved.getItem(ACCENT_PREFERENCES_STORAGE_KEY)).toBe(raw);
    expect(saved.setItem).not.toHaveBeenCalled();

    preference.resetInvalid(saved);
    expect(preference.getState()).toEqual({
      type: 'ready', preferences: { selected: 'theme', custom: [] },
    });
    expect(saved.setItem).toHaveBeenCalledExactlyOnceWith(
      ACCENT_PREFERENCES_STORAGE_KEY, JSON.stringify({ selected: 'theme', custom: [] }),
    );
    expect(saved.getItem('theme')).toBe('dark');
    preference.select('blue', saved);
    expect(theme.getSnapshot().tokens['--color-accent']).toBe(ACCENT_COLORS.blue.dark);
    theme.dispose();
  });

  it.each([
    [' #AbC ', '', '#aabbcc', '#aabbcc', '#000000', '#000000', '#aabbcc', null],
    ['', '161F2C', '#161f2c', '#161f2c', '#ffffff', '#ffffff', null, '#161f2c'],
    [' #AbC ', '161F2C', '#aabbcc', '#161f2c', '#000000', '#ffffff', '#aabbcc', '#161f2c'],
  ] as const)('自定义色 %s / %s 切换主题后按模式生效，未填写的一侧刷新后仍留空', (
    light, dark, lightColor, darkColor, lightForeground, darkForeground, savedLight, savedDark,
  ) => {
    const saved = storage();
    const preference = createAccentPreference();
    const selection = addAccent(preference, saved, light, dark);
    expect(saved.setItem).toHaveBeenCalledExactlyOnceWith(
      ACCENT_PREFERENCES_STORAGE_KEY,
      JSON.stringify({
        selected: selection.id,
        custom: [{ id: selection.id, light: savedLight, dark: savedDark }],
      }),
    );

    const restored = createAccentPreference();
    restored.restore(saved);
    const theme = createAppThemeRuntime(systemScheme('light').source, restored);
    for (const [scheme, color, foreground, amount] of [
      ['light', lightColor, lightForeground, 88],
      ['dark', darkColor, darkForeground, 82],
    ] as const) {
      const tokens = theme.resolveTokens(scheme);
      expect(tokens['--color-accent']).toBe(color);
      expect(tokens['--color-primary-button-foreground']).toBe(foreground);
      const hoverMix = foreground === '#ffffff' ? 'black' : 'white';
      expect(tokens['--color-accent-hover']).toBe(`color-mix(in srgb, ${color} ${amount}%, ${hoverMix})`);
    }
    expect(restored.getSelection()).toEqual(selection);
    theme.dispose();
  });

  it.each(['#12', '#abcd', '#xyz', 'rgb(1, 2, 3)', '#123456ff'])(
    '拒绝用户输入的非三位或六位十六进制色值 %s',
    (input) => {
      expect(parseCustomAccent(input, '#abc')).toEqual({ type: 'invalid', scheme: 'light' });
      expect(parseCustomAccent('#abc', input)).toEqual({ type: 'invalid', scheme: 'dark' });
    },
  );

  it('不接受两栏都未填写', () => {
    expect(parseCustomAccent('', '  ')).toEqual({ type: 'empty' });
  });

  it('只在用户选色时保存，重新读取后初始快照就是该颜色', () => {
    const saved = storage();
    const preference = createAccentPreference();
    preference.restore(saved);
    expect(preference.getSelection()).toBe('theme');
    expect(saved.setItem).not.toHaveBeenCalled();
    preference.select('teal', saved);
    expect(saved.setItem).toHaveBeenCalledExactlyOnceWith(
      ACCENT_PREFERENCES_STORAGE_KEY, JSON.stringify({ selected: 'teal', custom: [] }),
    );

    const restored = createAccentPreference();
    restored.restore(saved);
    const theme = createAppThemeRuntime(systemScheme('light').source, restored);
    expect(restored.getSelection()).toBe('teal');
    expect(theme.getSnapshot().tokens['--color-accent']).toBe(ACCENT_COLORS.teal.light);
    expect(saved.setItem).toHaveBeenCalledTimes(1);
    theme.dispose();
  });

  it('按添加顺序保留多个自定义色，切换预设或默认不会删除，刷新后可直接选回', () => {
    const saved = storage();
    const preference = createAccentPreference();
    const first = addAccent(preference, saved, '#3a7');
    const second = addAccent(preference, saved, '', '#123456');
    preference.select('blue', saved);

    const restored = createAccentPreference();
    restored.restore(saved);
    const theme = createAppThemeRuntime(systemScheme('light').source, restored);
    expect(restored.getPreferences()).toEqual({ selected: 'blue', custom: [first, second] });
    expect(theme.getSnapshot().tokens['--color-accent']).toBe(ACCENT_COLORS.blue.light);

    restored.select('theme', saved);
    expect(restored.getPreferences()).toEqual({ selected: 'theme', custom: [first, second] });
    expect(saved.getItem(ACCENT_PREFERENCES_STORAGE_KEY)).toBe(
      JSON.stringify({
        selected: 'theme',
        custom: [
          { id: first.id, light: '#33aa77', dark: null },
          { id: second.id, light: null, dark: '#123456' },
        ],
      }),
    );
    restored.select(first, saved);
    expect(theme.getSnapshot().tokens['--color-accent']).toBe(first.light);
    expect(restored.getPreferences()).toEqual({ selected: first, custom: [first, second] });
    theme.dispose();
  });

  it('编辑只替换指定色块，不允许用重复值覆盖其它色块', () => {
    const replacement = customAccent('', '#def');
    const preference = createAccentPreference();
    const saved = storage();
    const first = addAccent(preference, saved, '#def');
    const second = addAccent(preference, saved, '#def', '#234');

    expect(preference.add(customAccent('#def', '#234'), saved)).toBeNull();
    expect(preference.replace(first.id, second, saved)).toBe(false);
    expect(preference.getPreferences()).toEqual({ selected: second, custom: [first, second] });
    expect(preference.replace(first.id, replacement, saved)).toBe(true);
    const updatedFirst = { ...replacement, id: first.id };
    expect(preference.getPreferences()).toEqual({ selected: second, custom: [updatedFirst, second] });
    expect(preference.replace(second.id, first, saved)).toBe(true);
    const updatedSecond = { ...first, id: second.id };
    expect(preference.getPreferences()).toEqual({ selected: updatedSecond, custom: [updatedFirst, updatedSecond] });
  });

  it('新增后连续保存两栏并清空一栏，仍是同一个色块', () => {
    const saved = storage();
    const preference = createAccentPreference();
    const { id } = addAccent(preference, saved, '#abc');
    preference.replace(id, customAccent('#abc', '#234'), saved);
    preference.replace(id, customAccent('', '#234'), saved);

    const restored = createAccentPreference();
    restored.restore(saved);
    const finalColor = { ...customAccent('', '#234'), id };
    expect(restored.getPreferences()).toEqual({ selected: finalColor, custom: [finalColor] });
    expect(restored.getTokens()['--color-accent']).toEqual({ light: '#223344', dark: '#223344' });
  });

  it('只删除指定自定义色，删除在用颜色时恢复主题默认', () => {
    const preference = createAccentPreference();
    const saved = storage();
    const first = addAccent(preference, saved, '#def');
    const second = addAccent(preference, saved, '#234');
    preference.select('blue', saved);
    preference.remove(first, saved);
    expect(preference.getPreferences()).toEqual({ selected: 'blue', custom: [second] });

    const addedAgain = addAccent(preference, saved, '#def');
    preference.remove(addedAgain, saved);
    const restored = createAccentPreference();
    restored.restore(saved);
    expect(restored.getPreferences()).toEqual({ selected: 'theme', custom: [second] });
  });

  it('选色独立于明暗变化，仅覆盖四个强调色变量', () => {
    const system = systemScheme('light');
    const preference = createAccentPreference();
    const theme = createAppThemeRuntime(system.source, preference);
    const original = theme.getSnapshot();
    const listener = vi.fn();
    theme.subscribe(listener);
    preference.select('blue', storage());
    const selected = theme.getSnapshot();
    expect(listener).toHaveBeenCalledTimes(1);
    expect(selected.themeIds).toEqual(original.themeIds);
    expect(selected.tokens).toEqual({
      ...original.tokens,
      '--color-accent': ACCENT_COLORS.blue.light,
      '--color-accent-hover': 'color-mix(in srgb, #4c82f3 88%, black)',
      '--color-accent-soft': 'color-mix(in srgb, #4c82f3 8%, transparent)',
      '--color-primary-button-foreground': '#ffffff',
    });

    system.change('dark');
    expect(theme.getSnapshot().tokens['--color-accent']).toBe(ACCENT_COLORS.blue.dark);
    expect(theme.getSnapshot().tokens['--color-primary-button-foreground']).toBe('#1a1b1e');
    expect(theme.resolveTokens('light')['--color-accent']).toBe(ACCENT_COLORS.blue.light);
    theme.dispose();
    preference.select('green', storage());
    expect(listener).toHaveBeenCalledTimes(2);
  });

  it('用户选色优先于主题，恢复主题默认后使用主题色', () => {
    const preference = createAccentPreference();
    const theme = createAppThemeRuntime(systemScheme('light').source, preference);
    const saved = storage();
    preference.select('pink', saved);
    theme.registerTheme({
      id: 'gray-accent',
      name: { en: 'Gray accent', zh: '灰色强调' },
      tokens: { light: { '--color-accent': '#414141' }, dark: { '--color-accent': '#adadad' } },
    });
    theme.setThemeIds(['gray-accent']);
    const selected = theme.getSnapshot();
    expect(selected.tokens['--color-accent']).toBe(ACCENT_COLORS.pink.light);
    expect(theme.resolveTokens('light', 'before-preference')['--color-accent'])
      .toBe('#414141');
    expect(theme.getSnapshot()).toBe(selected);
    preference.select('theme', saved);
    expect(theme.getSnapshot().tokens['--color-accent']).toBe('#414141');
    theme.dispose();
  });
});
