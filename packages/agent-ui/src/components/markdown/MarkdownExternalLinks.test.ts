// @vitest-environment jsdom
import { flushSync, mount, unmount } from 'svelte';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { agentUiHostContext, type AgentUiHost } from '../../host.js';
import { MarkdownStreamPresenter, type MarkdownBlock } from '../../markdown/index.js';
import MarkdownContent from './MarkdownContent.svelte';

const destination = 'https://docs.python.org/tutorial/?q=private#heading';
const icon = 'data:image/png;base64,iVBORw0KGgo=';
let container: HTMLElement;
let view: ReturnType<typeof mount> | undefined;
let callbacks: IntersectionObserverCallback[];
const unobserve = vi.fn();
const disconnect = vi.fn();

beforeEach(() => {
  callbacks = [];
  unobserve.mockClear();
  disconnect.mockClear();
  vi.stubGlobal('IntersectionObserver', class {
    constructor(callback: IntersectionObserverCallback) { callbacks.push(callback); }
    observe() {}
    unobserve = unobserve;
    disconnect = disconnect;
  });
  container = document.body.appendChild(document.createElement('div'));
});

afterEach(async () => {
  if (view) await unmount(view);
  view = undefined;
  container.remove();
  vi.unstubAllGlobals();
});

function render(content: string, loadSiteIcon: NonNullable<AgentUiHost['loadSiteIcon']>) {
  let blocks: MarkdownBlock[] = [];
  new MarkdownStreamPresenter((result) => { blocks = result.blocks; }).update({
    itemKey: 'links', content, streaming: false,
  });
  const openExternalUrl = vi.fn();
  view = mount(MarkdownContent, {
    target: container,
    context: agentUiHostContext({ openExternalUrl, localFileUrl: vi.fn(), loadSiteIcon }),
    props: { blocks },
  });
  flushSync();
  return openExternalUrl;
}

function intersection(node: Element, inView: boolean) {
  const intersectionRect = new DOMRect(0, 0, inView ? 14 : 0, inView ? 14 : 0);
  callbacks[0]([{ target: node, isIntersecting: inView, intersectionRect } as IntersectionObserverEntry],
    {} as IntersectionObserver);
  flushSync();
}

it('外链进入可视区才请求图标，只交给宿主站点来源，不改变点击和正文', async () => {
  const loadSiteIcon = vi.fn<NonNullable<AgentUiHost['loadSiteIcon']>>().mockResolvedValue({
    status: 'available', dataUrl: icon,
  });
  const openExternalUrl = render(
    `阅读 [**Python 文档**](${destination})、[Vite 指南](https://vite.dev/guide/) 和 [HTTP 链接](http://example.test/)。\n\n![流程图](https://example.test/diagram.png)`,
    loadSiteIcon,
  );
  const [python, vite, http] = [...container.querySelectorAll<HTMLAnchorElement>('a')];
  const slot = python.querySelector<HTMLElement>('.inline-site-icon')!;
  expect(slot).not.toBeNull();
  expect(slot.querySelector('svg.lucide-external-link')).not.toBeNull();
  expect(http.querySelector('.inline-site-icon svg.lucide-external-link')).not.toBeNull();
  expect(callbacks).toHaveLength(1);
  intersection(slot, false);
  expect(loadSiteIcon).not.toHaveBeenCalled();

  intersection(slot, true);
  await vi.waitFor(() => expect(slot.querySelector('img')?.getAttribute('src')).toBe(icon));
  const image = slot.querySelector('img')!;
  expect(image.classList.contains('invisible')).toBe(true);
  expect(slot.querySelector('svg.lucide-external-link')).not.toBeNull();
  flushSync(() => image.dispatchEvent(new Event('load')));
  expect(image.classList.contains('invisible')).toBe(false);
  expect(slot.querySelector('svg')).toBeNull();
  expect(slot.querySelector('img')?.closest('.not-prose')).toBe(slot);
  expect(container.querySelector('img[alt="流程图"]')?.closest('.not-prose')).toBeNull();
  expect(slot.querySelector('img')?.alt).toBe('');
  expect(unobserve).toHaveBeenCalledExactlyOnceWith(slot);
  expect(vite.querySelector('img')).toBeNull();
  expect(loadSiteIcon).toHaveBeenCalledExactlyOnceWith('https://docs.python.org');
  expect(python.querySelector('strong')?.textContent).toBe('Python 文档');
  python.click();
  expect(openExternalUrl).toHaveBeenCalledExactlyOnceWith(destination);
});

it.each(['unavailable', 'decode-error'] as const)('站点图标不可用时显示外链标记：%s', async (scenario) => {
  const loadSiteIcon = vi.fn<NonNullable<AgentUiHost['loadSiteIcon']>>().mockResolvedValue(
    scenario === 'unavailable' ? { status: 'unavailable' } : { status: 'available', dataUrl: icon },
  );
  const openExternalUrl = render(`[Python 文档](${destination})、[跳到正文](#heading)`, loadSiteIcon);
  const link = container.querySelector('a')!;
  const slot = link.querySelector<HTMLElement>('.inline-site-icon')!;
  intersection(slot, true);
  await Promise.resolve();
  flushSync();
  if (scenario === 'decode-error') {
    await vi.waitFor(() => expect(slot.querySelector('img')).not.toBeNull());
    slot.querySelector('img')!.dispatchEvent(new Event('error'));
    flushSync();
  }
  expect(loadSiteIcon).toHaveBeenCalledExactlyOnceWith('https://docs.python.org');
  expect(slot.querySelector('img')).toBeNull();
  expect(slot.querySelector('svg.lucide-external-link')?.classList.contains('text-text-tertiary')).toBe(true);
  expect(slot.getAttribute('aria-hidden')).toBe('true');
  expect(container.querySelector('a[href="#heading"] svg')).toBeNull();
  expect(link.textContent?.trim()).toBe('Python 文档');
  link.click();
  expect(openExternalUrl).toHaveBeenCalledExactlyOnceWith(destination);
  expect(disconnect).toHaveBeenCalledOnce();
});
