// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

// 测试配置默认剥离应用 CSS，直接读取这份独立规则来验证真实选择器。
const selectionCss = readFileSync(
  join(dirname(fileURLToPath(import.meta.url)), 'appSelection.css'),
  'utf8',
);

afterEach(() => {
  document.head.innerHTML = '';
  document.body.innerHTML = '';
});

describe('应用默认选中边界', () => {
  function render() {
    const style = document.createElement('style');
    style.textContent = selectionCss;
    document.head.append(style);
    document.body.innerHTML = `
      <main class="app-ui-shell"><p class="selectable-content">正文</p></main>
      <div role="dialog"><h2>工作目录</h2><input /><textarea></textarea>
      <div contenteditable="true">编辑器</div><p class="selectable-content">可读详情</p></div>`;
  }

  it('默认禁选在 body，而非仅在应用壳；Portal 标题也在此默认边界内', () => {
    render();
    expect(document.querySelector('h2')!.closest('.app-ui-shell')).toBeNull();
    expect(getComputedStyle(document.body).userSelect).toBe('none');
    // jsdom 不计算 user-select 的继承 used value；真实标题的结果另用浏览器验证。
    expect(selectionCss).toContain('-webkit-user-select: none');
  });

  it('壳内正文、Portal 内容和编辑控件均明确开放选中', () => {
    render();
    for (const node of document.querySelectorAll(
      'input, textarea, [contenteditable], .selectable-content',
    ))
      expect(getComputedStyle(node).userSelect).toBe('text');
  });
});
