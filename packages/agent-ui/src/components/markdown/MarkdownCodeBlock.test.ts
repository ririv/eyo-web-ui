// @vitest-environment jsdom
import { flushSync, mount, unmount } from 'svelte';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { registerMermaidElement } from '../../markdown/mermaid-element.js';
import MarkdownCodeBlock from './MarkdownCodeBlock.svelte';

const resizeCharts = new Map<Element, (width: number) => void>();

beforeEach(() => {
  vi.stubGlobal(
    'ResizeObserver',
    class {
      private target?: Element;
      constructor(private callback: ResizeObserverCallback) {}
      observe(target: Element) {
        this.target = target;
        const resize = (width: number) => {
          this.callback(
            [{ target, contentRect: new DOMRect(0, 0, width, 100) } as ResizeObserverEntry],
            this as unknown as ResizeObserver,
          );
        };
        resizeCharts.set(target, resize);
        resize(780);
      }
      disconnect() {
        if (this.target) resizeCharts.delete(this.target);
      }
    },
  );
});

afterEach(() => {
  resizeCharts.clear();
  vi.unstubAllGlobals();
});

it('遇到 Mermaid 才注册渲染器，并保留源码切换和复制按钮', async () => {
  const code = 'graph TD; A --> B;';
  const rawText = ['```mermaid', code, '```'].join('\n');
  const component = mount(MarkdownCodeBlock, {
    target: document.body,
    props: {
      block: {
        id: 'mermaid-1',
        renderKey: 'mermaid-1:0',
        status: 'completed',
        node: { type: 'code', lang: 'mermaid', value: code },
        startOffset: 0,
        endOffset: rawText.length,
        rawText,
      },
    },
  });
  try {
    flushSync();
    const mermaid = document.querySelector('mermaid-block');
    expect(mermaid).not.toBeNull();
    expect(customElements.get('mermaid-block')).toBeUndefined();
    await vi.waitFor(() =>
      expect(mermaid?.shadowRoot?.querySelector('svg.pele-flowchart')).toBeTruthy(),
    );
    const copy = mermaid?.shadowRoot?.querySelector('copy-button');
    expect(customElements.get('mermaid-block')).toBeDefined();
    expect(copy?.shadowRoot?.querySelector('button svg')).toBeTruthy();
    mermaid?.shadowRoot?.querySelector<HTMLButtonElement>('#btn-code')?.click();
    expect(mermaid?.shadowRoot?.querySelector('#code-view:not(.view-hidden)')?.textContent).toBe(
      code,
    );
    expect(copy?.getAttribute('content')).toBe(encodeURIComponent(code));
  } finally {
    await unmount(component);
  }
});

it('Mermaid 外框、标签和源码直接继承宿主表面颜色', () => {
  registerMermaidElement();
  const diagram = document.createElement('mermaid-block');
  // jsdom 不计算 Shadow DOM 的主题变量；读取 CSSOM 验证每一层的颜色来源。
  const style = document.createElement('style');
  style.textContent = diagram.shadowRoot!.querySelector('style')!.textContent;
  document.head.append(style);
  try {
    const rules = new Map(
      Array.from(style.sheet!.cssRules).flatMap((rule) =>
        'selectorText' in rule ? [[(rule as CSSStyleRule).selectorText, (rule as CSSStyleRule).style] as const] : [],
      ),
    );
    expect(rules.get('.container')?.getPropertyValue('background-color')).toBe('var(--color-surface-base)');
    expect(rules.get('.tabs')?.getPropertyValue('background-color')).toBe('var(--color-surface-muted)');
    expect(rules.get('.tab-btn.active')?.getPropertyValue('color')).toBe('var(--color-text-primary)');
    expect(rules.get('pre')?.getPropertyValue('background-color')).toBe('var(--color-surface-muted)');
    expect([...rules.keys()].some((selector) => selector.includes(':host-context'))).toBe(false);
  } finally {
    style.remove();
  }
});

it('容器变窄时重排图表，保留源码指定的横向布局', async () => {
  registerMermaidElement();
  const diagram = document.createElement('mermaid-block');
  diagram.setAttribute(
    'code',
    [
      'sequenceDiagram',
      'participant U as User',
      'participant A as Agent',
      'participant R as Renderer',
      'U->>A: Request a diagram',
      'A->>R: Parse the request and render the chart with the available width',
      'R-->>U: Display the resulting chart',
    ].join('\n'),
  );
  document.body.append(diagram);
  const chart = diagram.shadowRoot!.querySelector('#chart-view')!;
  const getSvg = () => chart.querySelector('svg.pele');
  try {
    await vi.waitFor(() => expect(getSvg()).not.toBeNull());
    const wide = getSvg()?.getAttribute('viewBox');
    const resize = resizeCharts.get(chart)!;
    resize(250);
    await vi.waitFor(() => expect(getSvg()?.getAttribute('viewBox')).not.toBe(wide));
    const narrow = getSvg();
    resize(250);
    expect(getSvg()).toBe(narrow);
    resize(780);
    expect(getSvg()?.getAttribute('viewBox')).toBe(wide);
    resize(250);
    diagram.setAttribute('code', 'flowchart LR\n A[Step one] --> B[Step two]');
    await vi.waitFor(() => expect(getSvg()?.classList.contains('pele-flowchart')).toBe(true));
    const [, , width, height] = getSvg()!.getAttribute('viewBox')!.split(' ').map(Number);
    expect(width).toBeGreaterThan(height);
  } finally {
    diagram.remove();
  }
  expect(resizeCharts.has(chart)).toBe(false);
});

it('流式解析失败时保留图表，流结束后清掉旧图并显示错误', async () => {
  registerMermaidElement();
  const diagram = document.createElement('mermaid-block');
  diagram.setAttribute('code', 'flowchart TD\n  A[第一步] --> B[第二步]');
  document.body.append(diagram);
  const root = diagram.shadowRoot!;
  try {
    await vi.waitFor(() => expect(root.querySelector('svg.pele')).not.toBeNull());
    const previous = root.querySelector('svg.pele');
    diagram.setAttribute('streaming', 'true');
    diagram.setAttribute('code', 'not a diagram');
    await new Promise((resolve) => setTimeout(resolve, 250));
    expect(root.querySelector('svg.pele')).toBe(previous);
    expect(root.querySelector('.render-error')).toBeNull();
    diagram.setAttribute('streaming', 'false');
    await vi.waitFor(() => expect(root.querySelector('.render-error')).not.toBeNull());
    expect(root.querySelector('svg.pele')).toBeNull();
  } finally {
    diagram.remove();
  }
});
