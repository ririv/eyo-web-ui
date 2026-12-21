// @vitest-environment jsdom

import { afterEach, describe, expect, it, vi } from 'vitest';
import { AppPluginRuntime } from '@ririv/app-plugin-runtime';
import { createAppThemeRuntime } from './definitions';
import { appPluginCatalog } from '../plugins/appPluginCatalog';
import { installThemePresenter, THEME_SWITCHING_CLASS } from './presenter';

function createRuntime(): AppPluginRuntime {
  return new AppPluginRuntime(createAppThemeRuntime());
}

function themeRules() {
  const style = document.head.querySelector<HTMLStyleElement>('style[data-theme-tokens]')!;
  return Array.from(style.sheet!.cssRules, (rule) => (rule as CSSStyleRule).style);
}

function activeRule() {
  return themeRules()[document.documentElement.classList.contains('dark') ? 1 : 0];
}

afterEach(() => {
  vi.restoreAllMocks();
  document.documentElement.className = '';
  document.head.querySelector('style[data-theme-tokens]')?.remove();
});

describe('ThemePresenter', () => {
  it('投影配色和 CSS 变量', async () => {
    const runtime = createRuntime();
    await runtime.ready();
    const dispose = installThemePresenter(runtime.theme);

    runtime.theme.setSchemePreference('light');
    expect(activeRule().getPropertyValue('--color-text-primary')).toBe('#111827');
    expect(activeRule().getPropertyValue('--color-text-secondary')).toBe('#4b5563');
    expect(activeRule().getPropertyValue('--color-text-tertiary')).toBe('#657083');
    expect(activeRule().getPropertyValue('--color-text-muted')).toBe('#8a94a6');
    expect(activeRule().getPropertyValue('--color-text-faint')).toBe(
      'color-mix(in srgb, var(--color-text-muted) 50%, transparent)',
    );
    expect(activeRule().getPropertyValue('--color-composer-background')).toBe(
      'color-mix(in srgb, var(--color-surface-input) 80%, transparent)',
    );
    expect(activeRule().getPropertyValue('--color-floating-panel-background')).toBe(
      'color-mix(in srgb, var(--color-surface-input) 53%, transparent)',
    );
    expect(activeRule().getPropertyValue('--composer-backdrop-filter')).toBe('var(--glass-backdrop-filter)');

    runtime.theme.setSchemePreference('dark');

    expect(document.documentElement.classList.contains('dark')).toBe(true);
    expect(document.documentElement.style.colorScheme).toBe('');
    expect(activeRule().getPropertyValue('--color-bg-primary')).toBe('#121212');
    expect(activeRule().getPropertyValue('--color-text-primary')).toBe('#f5f6f7');
    expect(activeRule().getPropertyValue('--color-text-secondary')).toBe('#d4dae2');
    expect(activeRule().getPropertyValue('--color-text-tertiary')).toBe('#adb5c2');
    expect(activeRule().getPropertyValue('--color-text-muted')).toBe('#8e98a8');
    expect(activeRule().getPropertyValue('--color-text-faint')).toBe(
      'color-mix(in srgb, var(--color-text-muted) 50%, transparent)',
    );
    expect(activeRule().getPropertyValue('--color-main-content-background')).toBe('var(--color-surface-base)');
    expect(activeRule().getPropertyValue('--surface-translucent-opacity')).toBe('0.65');
    expect(activeRule().getPropertyValue('--color-surface-translucent')).toBe(
      'rgb(42 43 50 / var(--surface-translucent-opacity))',
    );
    expect(activeRule().getPropertyValue('--color-user-message-background')).toBe(
      'rgb(53 55 61 / var(--surface-translucent-opacity))',
    );
    expect(activeRule().getPropertyValue('--color-composer-background')).toBe(
      'color-mix(in srgb, var(--color-surface-input) 80%, transparent)',
    );
    expect(activeRule().getPropertyValue('--glass-backdrop-filter')).toBe('blur(12px) saturate(150%)');
    expect(activeRule().getPropertyValue('--composer-backdrop-filter')).toBe('var(--glass-backdrop-filter)');
    expect(activeRule().getPropertyValue('--color-composer-text')).toBe('var(--color-text-primary)');
    expect(activeRule().getPropertyValue('--color-input-text')).toBe('var(--color-text-primary)');
    expect(activeRule().getPropertyValue('--color-input-placeholder')).toBe('var(--color-text-muted)');
    dispose();
    await runtime.dispose();
  });

  it('主题切换的那一帧禁用过渡，下一帧恢复', async () => {
    const runtime = createRuntime();
    await runtime.ready();
    const frames: FrameRequestCallback[] = [];
    vi.spyOn(window, 'requestAnimationFrame').mockImplementation((callback) => frames.push(callback));
    const dispose = installThemePresenter(runtime.theme);
    frames.splice(0).forEach((callback) => callback(0));

    runtime.theme.setSchemePreference(
      runtime.theme.getSnapshot().scheme === 'dark' ? 'light' : 'dark',
    );

    expect(document.documentElement.classList.contains(THEME_SWITCHING_CLASS)).toBe(true);
    frames.splice(0).forEach((callback) => callback(0));
    expect(document.documentElement.classList.contains(THEME_SWITCHING_CLASS)).toBe(false);
    dispose();
    await runtime.dispose();
  });

  it('明暗切换不写变量，非当前配色单独变化不触发过渡抑制', () => {
    const theme = createAppThemeRuntime();
    theme.setSchemePreference('light');
    const dispose = installThemePresenter(theme);
    const [light, dark] = themeRules();
    const writeLight = vi.spyOn(light, 'setProperty');
    const writeDark = vi.spyOn(dark, 'setProperty');
    const frame = vi.spyOn(window, 'requestAnimationFrame');
    const removeTheme = theme.registerTheme({
      id: 'pink',
      name: { en: 'Pink', zh: '粉色' },
      tokens: { dark: { '--color-accent': 'pink' } },
    });
    expect(writeDark).not.toHaveBeenCalled();
    theme.setThemeIds(['pink']);
    expect(frame).not.toHaveBeenCalled();
    expect(writeDark).toHaveBeenCalledExactlyOnceWith('--color-accent', 'pink');

    theme.setSchemePreference('dark');
    expect(activeRule().getPropertyValue('--color-accent')).toBe('pink');
    theme.setSchemePreference('light');
    expect(writeDark).toHaveBeenCalledTimes(1);
    expect(writeLight).not.toHaveBeenCalled();
    removeTheme();
    expect(dark.getPropertyValue('--color-accent')).toBe('#a684ff');
    dispose();
    theme.dispose();
  });

  it('通过同一组 Token 覆盖共享毛玻璃材质', () => {
    const theme = createAppThemeRuntime();
    const disposePresenter = installThemePresenter(theme);
    const glass = {
      '--color-composer-background': 'var(--color-surface-muted)',
      '--composer-backdrop-filter': 'blur(3px)',
    } as const;
    const disposeTheme = theme.registerTheme({
      id: 'glass',
      name: { en: 'Glass', zh: '毛玻璃' },
      tokens: { light: glass, dark: glass },
    });
    theme.setThemeIds(['glass']);

    expect(activeRule().getPropertyValue('--color-composer-background')).toBe('var(--color-surface-muted)');
    expect(activeRule().getPropertyValue('--composer-backdrop-filter')).toBe('blur(3px)');
    expect(activeRule().getPropertyValue('--color-header-background')).toBe(
      'color-mix(in srgb, var(--color-composer-background) 66.5%, transparent)',
    );
    expect(activeRule().getPropertyValue('--header-backdrop-filter')).toBe('blur(var(--blur-md))');

    disposeTheme();
    disposePresenter();
    theme.dispose();
  });

  it('只撤销 Presenter 自己写入的内容', async () => {
    const runtime = createRuntime();
    await runtime.ready();
    const root = document.documentElement;
    root.style.setProperty('--foreign', 'keep');
    const dispose = installThemePresenter(runtime.theme);

    dispose();

    expect(document.querySelector('style[data-theme-tokens]')).toBeNull();
    expect(root.style.getPropertyValue('--foreign')).toBe('keep');
    root.style.removeProperty('--foreign');
    await runtime.dispose();
  });

  it('内置彩色任务胶囊启停只注册和撤销任务轨道外观，不更新 App 主题', async () => {
    const runtime = createRuntime();
    await runtime.ready();
    const dispose = installThemePresenter(runtime.theme);
    const registration = appPluginCatalog.find(
      (entry) => entry.package.manifest.id === 'infinity.colorful-task-pills',
    )!;
    const base = activeRule().cssText;
    let themeUpdates = 0;
    const unsubscribe = runtime.theme.subscribe(() => themeUpdates++);

    try {
      expect(registration.defaultActivation).toBe('enabled');
      expect(runtime.contributions.getTaskTrackAppearance()).toBeUndefined();
      await runtime.installPackage(registration.package, {});
      expect(
        runtime.contributions.getTaskTrackAppearance()?.create()(['plan'], 'dark').plan,
      ).toBeDefined();
      await runtime.uninstall(registration.package.manifest.id);
      expect(runtime.contributions.getTaskTrackAppearance()).toBeUndefined();
      expect(activeRule().cssText).toEqual(base);
      expect(themeUpdates).toBe(0);
    } finally {
      unsubscribe();
      dispose();
      await runtime.dispose();
    }
  });
});
