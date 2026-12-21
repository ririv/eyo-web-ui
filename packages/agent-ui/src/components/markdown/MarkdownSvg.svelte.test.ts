// @vitest-environment jsdom
import { flushSync, mount, unmount } from 'svelte';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { agentUiHostContext } from '../../host.js';
import { MarkdownStreamPresenter, type MarkdownBlock } from '../../markdown/index.js';
import MarkdownContent from './MarkdownContent.svelte';
import MarkdownSvg from './MarkdownSvg.svelte';

let container: HTMLElement;
let view: ReturnType<typeof mount> | undefined;

beforeEach(() => {
  vi.stubGlobal('IntersectionObserver', class {
    observe() {}
    unobserve() {}
    disconnect() {}
  });
  container = document.body.appendChild(document.createElement('div'));
});

afterEach(async () => {
  if (view) await unmount(view);
  view = undefined;
  container.remove();
  vi.unstubAllGlobals();
});

function render(content: string, streaming: boolean) {
  let blocks: MarkdownBlock[] = [];
  new MarkdownStreamPresenter((result) => { blocks = result.blocks; }).update({
    itemKey: 'svg', content, streaming,
  });
  view = mount(MarkdownContent, {
    target: container,
    context: agentUiHostContext({ openExternalUrl: vi.fn(), localFileUrl: vi.fn() }),
    props: { blocks },
  });
  flushSync();
  return [...container.querySelectorAll('*')].flatMap((element) =>
    element.shadowRoot?.querySelector('svg') ?? [],
  );
}

it('正文中的 SVG 流式挂载已完整的元素，不显示半截源码', () => {
  const [svg] = render(
    '说明\n\n<svg viewBox="0 0 10 10">\n<style>.a{fill:red}</style>\n<rect class="a" width="4"/>\n<circle r',
    true,
  );
  expect(svg?.getAttribute('viewBox')).toBe('0 0 10 10');
  expect(svg?.querySelector('style')?.textContent).toBe('.a{fill:red}');
  expect(svg?.querySelector('rect')).not.toBeNull();
  expect(svg?.querySelector('circle')).toBeNull();
  expect(container.textContent).not.toContain('<');
});

it('SVG 开始标签尚未写完时显示接收状态', () => {
  expect(render('<svg viewBox="0 0', true)).toHaveLength(0);
  expect(container.querySelector('[role="status"]')).not.toBeNull();
  expect(container.textContent).not.toContain('<svg');
});

it('段落里的 SVG 作为行内图形挂载并保留前后文字', () => {
  const [svg] = render('图标 <svg viewBox="0 0 10 10"><circle r="3"/></svg> 在这里', false);
  expect(svg?.getAttribute('viewBox')).toBe('0 0 10 10');
  expect(svg?.querySelector('circle')).not.toBeNull();
  expect(container.textContent).toContain('图标');
  expect(container.textContent).toContain('在这里');
});

it('流式新帧沿用已挂载的图形节点，只给新元素做入场过渡', () => {
  const animate = vi.fn();
  Object.defineProperty(Element.prototype, 'animate', { value: animate, configurable: true });
  const props = $state({ source: '<svg viewBox="0 0 10 10"><rect width="4"/>', streaming: true });
  view = mount(MarkdownSvg, { target: container, props });
  flushSync();
  const host = container.querySelector('.selectable-content > div')!;
  const svg = host.shadowRoot!.querySelector('svg');
  const rect = svg?.querySelector('rect');
  animate.mockClear();

  props.source += '<circle r="2"/></svg>';
  props.streaming = false;
  flushSync();

  expect(host.shadowRoot!.querySelector('svg')).toBe(svg);
  expect(svg?.querySelector('rect')).toBe(rect);
  expect(animate).toHaveBeenCalledTimes(1);
  delete (Element.prototype as { animate?: unknown }).animate;
});
