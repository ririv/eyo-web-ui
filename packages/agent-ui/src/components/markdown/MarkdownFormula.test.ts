// @vitest-environment jsdom
import { flushSync, mount, unmount } from 'svelte';
import { afterEach, expect, it, vi } from 'vitest';
import { agentUiHostContext } from '../../host.js';
import { MarkdownStreamPresenter, type MarkdownBlock } from '../../markdown/index.js';
import MarkdownContent from './MarkdownContent.svelte';
import { messageQuoteText } from '../turn/messageTextRange.js';

const writeClipboardText = vi.hoisted(() => vi.fn(async () => {}));
vi.mock('@ririv/shared-kit', async (original) => ({
  ...await original<typeof import('@ririv/shared-kit')>(), writeClipboardText,
}));

let view: ReturnType<typeof mount> | undefined;
afterEach(async () => {
  if (view) await unmount(view);
  view = undefined;
  document.body.replaceChildren();
  writeClipboardText.mockClear();
});

function render() {
  const host = document.body.appendChild(document.createElement('div'));
  let blocks: MarkdownBlock[] = [];
  new MarkdownStreamPresenter((output) => { blocks = output.blocks; }).update({
    itemKey: 'math', streaming: false, content: '行内 $x^2$\n\n$$\n\\frac{a}{b}\n$$',
  });
  view = mount(MarkdownContent, {
    target: host, props: { blocks },
    context: agentUiHostContext({ openExternalUrl: vi.fn(), localFileUrl: vi.fn() }),
  });
  flushSync();
  return { host, row: host.querySelector('[data-markdown-display-formula]')! };
}

function pointer(target: Element, event: string, pointerType: 'mouse' | 'touch') {
  flushSync(() => target.dispatchEvent(Object.assign(new MouseEvent(event, { bubbles: true }), { pointerType })));
}

it('行内公式只提示横向位置且引用不换行，整行公式允许拖动滑块', () => {
  const { host, row } = render();
  const paragraph = host.querySelector('p')!;
  const inline = paragraph.querySelector('[data-message-formula]')!;
  expect(inline.querySelector('.overlay-scrollbar-target .katex')).not.toBeNull();
  expect(inline.querySelector('.is-horizontal.is-indicator')).not.toBeNull();
  expect(inline.querySelector('[role="scrollbar"]')).toBeNull();
  const range = document.createRange();
  range.selectNodeContents(paragraph);
  expect(messageQuoteText(range)).toBe('行内 $x^2$');
  expect(row.querySelector('[role="scrollbar"][aria-orientation="horizontal"]')).not.toBeNull();
});

it('只有独占一行的公式有复制按钮，鼠标悬停显示，复制不含 Markdown 分隔符', async () => {
  const { host, row } = render();
  expect(host.querySelectorAll('copy-button')).toHaveLength(1);
  expect(host.querySelectorAll('[data-message-formula]')).toHaveLength(2);
  expect(row.querySelector('.revealed')).toBeNull();
  pointer(row, 'pointerenter', 'mouse');
  expect(row.querySelector('.revealed')).not.toBeNull();
  row.querySelector('copy-button')!.shadowRoot!.querySelector('button')!.click();
  await vi.waitFor(() => expect(writeClipboardText).toHaveBeenCalledExactlyOnceWith('\\frac{a}{b}', undefined));
  pointer(row, 'pointerleave', 'mouse');
  expect(row.querySelector('.revealed')).toBeNull();
});

it('手指悬停或滚动不显示，轻点才显示，点击外侧收起', () => {
  const { row } = render();
  const formula = row.querySelector('[data-message-formula]')!;
  pointer(row, 'pointerenter', 'touch');
  pointer(formula, 'pointerdown', 'touch');
  pointer(formula, 'pointercancel', 'touch');
  expect(row.querySelector('.revealed')).toBeNull();
  pointer(formula, 'pointerdown', 'touch');
  pointer(formula, 'click', 'touch');
  expect(row.querySelector('.revealed')).not.toBeNull();
  flushSync(() => document.body.click());
  expect(row.querySelector('.revealed')).toBeNull();
});

it('点超宽公式只提示当前横向位置，整行公式还可同时显示复制按钮', () => {
  const callbacks: (() => void)[] = [];
  vi.stubGlobal('ResizeObserver', class {
    constructor(callback: () => void) { callbacks.push(callback); }
    observe() {}
    disconnect() {}
    unobserve() {}
  });
  try {
    const { host, row } = render();
    const areas = host.querySelectorAll<HTMLElement>('[data-message-formula] .overlay-scrollbar-target');
    expect(areas).toHaveLength(2);
    for (const area of areas) {
      Object.defineProperties(area, { clientWidth: { value: 100 }, scrollWidth: { value: 350 } });
      area.scrollLeft = 80;
    }
    flushSync(() => callbacks.forEach((refresh) => refresh()));
    pointer(areas[0], 'pointerdown', 'touch');
    pointer(areas[0], 'pointercancel', 'touch');
    expect(host.querySelector('.overlay-scrollbar-track.is-visible')).toBeNull();
    pointer(areas[0].querySelector('.katex')!, 'click', 'mouse');
    expect(host.querySelector('.is-indicator.is-visible')).not.toBeNull();
    expect(row.querySelector('.is-interactive.is-visible')).toBeNull();
    pointer(areas[1].querySelector('.katex')!, 'click', 'touch');
    expect(row.querySelector('.is-interactive.is-visible')).not.toBeNull();
    expect(row.querySelector('.revealed')).not.toBeNull();
    expect([...areas].map((area) => area.scrollLeft)).toEqual([80, 80]);
  } finally {
    vi.unstubAllGlobals();
  }
});
