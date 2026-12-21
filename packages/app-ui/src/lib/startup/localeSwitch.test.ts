// @vitest-environment jsdom
import { afterEach, expect, it } from 'vitest';
import { flushSync, mount, unmount } from 'svelte';
import LocaleSurfaces from './LocaleSurfaces.test.svelte';
import { installSystemLocaleUpdates } from './preferences';
import { settings } from '../stores/settings.svelte';
import { LANGUAGE_STORAGE_KEY } from '../storageKeys';

afterEach(() => {
  settings.setLanguage('en');
  localStorage.removeItem(LANGUAGE_STORAGE_KEY);
  document.body.replaceChildren();
});

it('手动和跟随系统都在原页面更新文案，保留草稿和挂载节点', async () => {
  settings.setLanguage('zh');
  const dispose = installSystemLocaleUpdates();
  const instance = mount(LocaleSurfaces, { target: document.body });
  const hostLanguage = (languageTags: string) =>
    window.dispatchEvent(new CustomEvent('web-ui:system-configuration', { detail: { languageTags } }));
  const readTexts = () => ['copy', 'file', 'image'].map((name) =>
    document.querySelector(`[data-${name}]`)?.textContent,
  );
  const option = (label: string) =>
    [...document.querySelectorAll('button')].find((button) => button.textContent?.trim() === label)!;
  const here = window.location.href;

  try {
    flushSync();
    const input = document.querySelector('input')!;
    expect(input.getAttribute('aria-label')).toBe('消息');
    expect(readTexts()).toEqual(['复制选中文字', '正在下载文档…', '放大']);
    input.value = '保留这段未发草稿';
    input.dispatchEvent(new Event('input'));

    option('English').click();
    flushSync();
    expect(document.querySelector('input')).toBe(input);
    expect(input.value).toBe('保留这段未发草稿');
    expect(input.getAttribute('aria-label')).toBe('Message');
    expect(readTexts()).toEqual(['Copy selected text', 'Downloading document…', 'Zoom in']);
    expect(document.documentElement.lang).toBe('en');
    expect(localStorage.getItem(LANGUAGE_STORAGE_KEY)).toBe('en');

    hostLanguage('zh-CN');
    flushSync();
    expect(input.getAttribute('aria-label')).toBe('Message');
    option('System default').click();
    flushSync();
    expect(input.getAttribute('aria-label')).toBe('消息');
    expect(localStorage.getItem(LANGUAGE_STORAGE_KEY)).toBe('auto');
    hostLanguage('en-US');
    flushSync();
    expect(input.getAttribute('aria-label')).toBe('Message');
    expect(option('System default').getAttribute('aria-pressed')).toBe('true');
    expect(document.querySelector('input')).toBe(input);
    expect(input.value).toBe('保留这段未发草稿');
    expect(window.location.href).toBe(here);
  } finally {
    dispose();
    await unmount(instance);
  }
});
