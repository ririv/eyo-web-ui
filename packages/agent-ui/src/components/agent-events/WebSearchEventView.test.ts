// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { flushSync, mount, unmount } from 'svelte';
import { agentUiHostContext, type AgentUiHost } from '../../host.js';
import type { WebSearchItem } from '../../model/index.js';
import WebSearchEventView from './WebSearchEventView.svelte';

let target: HTMLElement;
let component: ReturnType<typeof mount> | undefined;

beforeEach(() => {
  target = document.createElement('div');
  document.body.append(target);
});

afterEach(async () => {
  if (component) await unmount(component);
  component = undefined;
  target.remove();
});

function render(
  results: WebSearchItem['results'],
  expanded = false,
  loadSiteIcon?: AgentUiHost['loadSiteIcon'],
) {
  const onToggle = vi.fn();
  const openExternalUrl = vi.fn();
  component = mount(WebSearchEventView, {
    target,
    context: agentUiHostContext({ openExternalUrl, localFileUrl: vi.fn(), loadSiteIcon }),
    props: {
      data: { id: 'search', actionType: 'search', detail: 'fibonacci', results },
      expanded,
      lineClass: '',
      onToggle,
    },
  });
  flushSync();
  return { onToggle, openExternalUrl };
}

const source = { title: 'Python Tutorial', url: 'https://docs.python.org/3/tutorial/' };

function touchClick(element: HTMLElement, clickPointerType = 'touch') {
  const init = { bubbles: true, cancelable: true, pointerId: 1, isPrimary: true };
  element.dispatchEvent(new PointerEvent('pointerdown', { ...init, pointerType: 'touch' }));
  element.dispatchEvent(new PointerEvent('pointerup', { ...init, pointerType: 'touch' }));
  element.dispatchEvent(new PointerEvent('click', { ...init, detail: 1, pointerType: clickPointerType }));
}

it('无结果时没有空的展开按钮，轻触摘要时使用统一抖动反馈', () => {
  const { onToggle } = render([]);
  const header = target.querySelector<HTMLElement>('div.chat-agent-event-row')!;
  const animate = vi.spyOn(header, 'animate');
  expect(target.textContent).toContain('fibonacci');
  expect(target.querySelector('button')).toBeNull();
  header.click();
  expect(animate).not.toHaveBeenCalled();
  touchClick(header, 'mouse');
  expect(animate).toHaveBeenCalledOnce();
  expect(onToggle).not.toHaveBeenCalled();
});

it('有结果时复用事件行左侧的展开箭头，默认不挂载结果链接', () => {
  const { onToggle } = render([source]);
  const button = target.querySelector<HTMLButtonElement>('button')!;
  const animate = vi.spyOn(button, 'animate');
  expect(button.getAttribute('aria-expanded')).toBe('false');
  expect(button.querySelector('.agent-event-row-leading-icon + .agent-event-row-chevron')).not.toBeNull();
  expect(button.querySelector('.agent-event-trailing')).toBeNull();
  expect(target.querySelector('a')).toBeNull();
  touchClick(button);
  expect(onToggle).toHaveBeenCalledOnce();
  expect(animate).not.toHaveBeenCalled();
});

it('展开后用真实标题和链接，交由宿主打开', () => {
  const { openExternalUrl } = render([source], true);
  const button = target.querySelector('button[aria-expanded="true"]');
  expect(button?.querySelector('.agent-event-row-chevron .rotate-90')).toBeTruthy();
  const link = target.querySelector<HTMLAnchorElement>('a')!;
  expect(link.textContent).toContain(source.title);
  expect(link.href).toBe(source.url);
  link.click();
  expect(openExternalUrl).toHaveBeenCalledWith(source.url);
});

it('收起时不查询图标；展开时只把 HTTPS 站点来源交给宿主', async () => {
  const loadSiteIcon = vi.fn<NonNullable<AgentUiHost['loadSiteIcon']>>().mockResolvedValue({
    status: 'available',
    dataUrl: 'data:image/png;base64,iVBORw0KGgo=',
  });
  const withQuery = { ...source, url: source.url + '?q=private#anchor' };
  render([withQuery], false, loadSiteIcon);
  expect(loadSiteIcon).not.toHaveBeenCalled();

  await unmount(component!);
  render([withQuery, { title: 'HTTP 页面', url: 'http://example.com/docs' }], true, loadSiteIcon);
  const httpsLink = target.querySelector('a[href^="https:"]')!;
  const httpLink = target.querySelector('a[href^="http:"]')!;
  expect(httpsLink.querySelector('svg.lucide-external-link')).not.toBeNull();
  expect(httpLink.querySelector('svg.lucide-external-link')).not.toBeNull();
  await vi.waitFor(() => expect(httpsLink.querySelector('img')).not.toBeNull());
  const icon = httpsLink.querySelector('img')!;
  expect(httpsLink.querySelector('svg.lucide-external-link')).not.toBeNull();
  flushSync(() => icon.dispatchEvent(new Event('load')));
  expect(httpsLink.querySelector('svg.lucide-external-link')).toBeNull();
  expect(loadSiteIcon.mock.calls).toEqual([['https://docs.python.org']]);
  expect(httpLink.querySelector('svg.lucide-external-link')).not.toBeNull();
});
