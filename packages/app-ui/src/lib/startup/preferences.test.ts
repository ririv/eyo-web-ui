// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { getLocale } from '../paraglide/runtime';
import { applyAppLocale, initLocale, installSystemLocaleUpdates, systemLocale } from './preferences';
import { LANGUAGE_STORAGE_KEY } from '../storageKeys';
let dispose: () => void;
beforeEach(() => {
  localStorage.clear();
  applyAppLocale('zh');
  dispose = installSystemLocaleUpdates();
});
afterEach(() => {
  dispose();
  applyAppLocale('en');
});
const hostLanguage = (languageTags: string) =>
  window.dispatchEvent(
    new CustomEvent('web-ui:system-configuration', { detail: { languageTags } }),
  );
describe('原地更新系统语言', () => {
  it('跟随系统时同步组件语言但不重载文档', () => {
    hostLanguage('en-US,zh-CN');
    expect(getLocale()).toBe('en');
    expect(document.documentElement.lang).toBe('en');
    hostLanguage('zh-CN');
    expect(getLocale()).toBe('zh');
    expect(document.documentElement.lang).toBe('zh');
  });
  it('固定语言不受系统变化影响，切回自动时能读取最新宿主配置', () => {
    localStorage.setItem(LANGUAGE_STORAGE_KEY, 'zh');
    hostLanguage('en-US');
    expect(getLocale()).toBe('zh');
    expect(systemLocale()).toBe('en');
    initLocale();
    expect(getLocale()).toBe('zh');
  });
  it('卸载后不继续处理宿主通知', () => {
    dispose();
    hostLanguage('en-US');
    expect(getLocale()).toBe('zh');
  });
});
