// @vitest-environment jsdom
import { expect, it, vi } from 'vitest';
import { writeClipboardText } from '@ririv/shared-kit';
import { registerCopyButton } from './copyButton.js';
import { CHECK_ICON_PATH, COPY_ICON_PATH } from './copyIcons.js';

vi.mock('@ririv/shared-kit', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@ririv/shared-kit')>()),
  writeClipboardText: vi.fn(),
}));

it('复制按钮和图标的尺寸由同一组宿主 CSS 变量控制', () => {
  registerCopyButton();
  const element = document.createElement('copy-button');
  const css = element.shadowRoot!.querySelector('style')!.textContent!;
  expect(css).toContain('width: var(--copy-button-width, 26px)');
  expect(css).toContain('height: var(--copy-button-height, 26px)');
  expect(css).toContain('padding: var(--copy-button-padding, 6px)');
  expect(css).toContain('border-radius: var(--copy-button-radius, 8px)');
  expect(css).toContain('width: var(--copy-button-icon-size, 14px)');
  expect(css).toContain('height: var(--copy-button-icon-size, 14px)');
  expect(element.shadowRoot!.querySelector('svg')!.hasAttribute('style')).toBe(false);
});

it('复制按钮只为能悬浮的精细指针设置悬浮色', () => {
  registerCopyButton();
  const element = document.createElement('copy-button');
  const style = document.createElement('style');
  // jsdom 不提供 Shadow DOM 样式表的 CSSOM，复制规则到文档中检查媒体条件。
  style.textContent = element.shadowRoot!.querySelector('style')!.textContent;
  document.head.append(style);
  try {
    const rules = Array.from(style.sheet!.cssRules);
    const selectorContainsHover = (rule: CSSRule) =>
      rule instanceof CSSStyleRule && rule.selectorText.includes(':hover');

    expect(rules.some(selectorContainsHover)).toBe(false);
    const hoverMedia = rules.find(
      (rule): rule is CSSMediaRule =>
        rule instanceof CSSMediaRule && rule.conditionText === '(hover: hover) and (pointer: fine)',
    )!;
    expect(Array.from(hoverMedia.cssRules).filter(selectorContainsHover)).toHaveLength(2);
  } finally {
    style.remove();
  }
});

it('只在写入成功后改变同一个路径，减少动态效果时直接切换并恢复', async () => {
  vi.useFakeTimers();
  const originalMatchMedia = window.matchMedia;
  const media = vi.spyOn(window, 'matchMedia').mockImplementation((query) => ({
    ...originalMatchMedia(query),
    matches: query === '(prefers-reduced-motion: reduce)',
  }));
  registerCopyButton();
  const element = document.createElement('copy-button');
  element.setAttribute('content', encodeURIComponent('测试文字'));
  document.body.append(element);
  const button = element.shadowRoot!.querySelector('button')!;
  const path = button.querySelector('path')!;
  const pending = Promise.withResolvers<void>();
  vi.mocked(writeClipboardText).mockReturnValueOnce(pending.promise);
  try {
    button.click();
    expect(writeClipboardText).toHaveBeenCalledWith('测试文字', undefined);
    expect(path.getAttribute('d')).toBe(COPY_ICON_PATH);
    pending.resolve();
    await pending.promise;
    expect(button.querySelector('path')).toBe(path);
    expect(path.getAttribute('d')).toBe(CHECK_ICON_PATH);
    expect(button.classList.contains('copied')).toBe(true);

    vi.advanceTimersByTime(2000);
    expect(path.getAttribute('d')).toBe(COPY_ICON_PATH);
    expect(button.classList.contains('copied')).toBe(false);
  } finally {
    element.remove();
    media.mockRestore();
    vi.useRealTimers();
  }
});

it('写入失败不显示对勾', async () => {
  registerCopyButton();
  const element = document.createElement('copy-button');
  element.setAttribute('content', 'test');
  document.body.append(element);
  const button = element.shadowRoot!.querySelector('button')!;
  const error = vi.spyOn(console, 'error').mockImplementation(() => {});
  vi.mocked(writeClipboardText).mockRejectedValueOnce(new Error('clipboard denied'));
  try {
    button.click();
    await Promise.resolve();
    expect(error).toHaveBeenCalledOnce();
    expect(button.querySelector('path')?.getAttribute('d')).toBe(COPY_ICON_PATH);
    expect(button.classList.contains('copied')).toBe(false);
  } finally {
    element.remove();
    error.mockRestore();
  }
});

it('绘制成功反馈后卸载时恢复图标并取消恢复计时', async () => {
  vi.useFakeTimers();
  registerCopyButton();
  const element = document.createElement('copy-button');
  element.setAttribute('content', 'test');
  document.body.append(element);
  const button = element.shadowRoot!.querySelector('button')!;
  const path = button.querySelector('path')!;
  vi.mocked(writeClipboardText).mockResolvedValueOnce(undefined);
  try {
    button.click();
    await Promise.resolve();
    expect(path.getAttribute('d')).toBe(CHECK_ICON_PATH);
    expect(path.getAttribute('pathLength')).toBe('1');
    expect(button.classList.contains('copied')).toBe(true);

    element.remove();
    expect(button.classList.contains('copied')).toBe(false);
    expect(vi.getTimerCount()).toBe(0);
    expect(path.getAttribute('d')).toBe(COPY_ICON_PATH);
  } finally {
    element.remove();
    vi.useRealTimers();
  }
});
