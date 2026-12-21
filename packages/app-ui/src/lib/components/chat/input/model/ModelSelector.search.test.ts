// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';
import { flushSync } from 'svelte';
import * as m from '$lib/paraglide/messages.js';
import { deepseekModel, loaded, model, openModelMenu, render } from './modelSelectorTestHarness';

const viewportSelector = '.popover-scroll-area, [data-bottom-sheet-scroll]';

function mockGeometry() {
  let available = 200;
  let fullList = 200;
  const headerHeight = 48;
  const observers = new Set<(entries: ResizeObserverEntry[]) => void>();
  vi.stubGlobal('ResizeObserver', class {
    constructor(private readonly measure: (entries: ResizeObserverEntry[]) => void) {}
    observe() { observers.add(this.measure); }
    disconnect() { observers.delete(this.measure); }
  });
  vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockImplementation(function (this: HTMLElement) {
    return this.matches(viewportSelector) ? available - (searchField() ? headerHeight : 0) : 0;
  });
  vi.spyOn(HTMLElement.prototype, 'scrollHeight', 'get').mockImplementation(function (this: HTMLElement) {
    return this.matches(viewportSelector) ? Math.max(this.clientHeight, fullList) : 0;
  });
  vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockImplementation(function (this: HTMLElement) {
    return this === searchField()?.parentElement?.parentElement ? headerHeight : 0;
  });
  return (list: number, height = available) => {
    fullList = list;
    available = height;
    flushSync(() => { for (const measure of [...observers]) measure([]); });
  };
}

function searchField() {
  return document.querySelector<HTMLInputElement>(`input[aria-label="${m.model_selector_search()}"]`);
}

function enterQuery(value: string) {
  const input = searchField()!;
  input.value = value;
  flushSync(() => input.dispatchEvent(new Event('input', { bubbles: true })));
}

afterEach(() => vi.restoreAllMocks());

it.each([true, false])('只有完整列表溢出时才显示搜索框，且固定在滚动区上方（宽屏：%s）', async (wide) => {
  const resize = mockGeometry();
  render({ wide });
  await loaded();
  openModelMenu();
  expect(searchField()).toBeNull();

  resize(201);
  expect(searchField()).not.toBeNull();
  expect(searchField()?.closest(viewportSelector)).toBeNull();
  // jsdom 不计算布局，只检查两种弹层内的搜索框都接入列表行高度。
  expect(searchField()?.closest(wide ? '.app-popover-list' : '.app-sheet-list')).not.toBeNull();
  expect(searchField()?.classList.contains('min-h-[var(--app-list-row-height)]')).toBe(true);

  // 搜索框存在时列表只剩 152px，但去掉搜索框后完整目录刚好能放下。
  resize(200);
  expect(searchField()).toBeNull();
});

it.each([true, false])('筛选时即使结果不再滚动，也保持搜索框和模型选择可用（宽屏：%s）', async (wide) => {
  const resize = mockGeometry();
  resize(260);
  const { bridge } = render({ wide, providerEnv: { DEEPSEEK_API_KEY: 'mock-key' },
    catalogs: { openai: [model], deepseek: [deepseekModel] } });
  await loaded();
  openModelMenu();
  await vi.waitFor(() => expect(document.querySelector('fieldset')?.textContent).toContain(deepseekModel.displayName));
  expect(searchField()).not.toBe(document.activeElement);
  const scroll = document.querySelector<HTMLElement>(viewportSelector)!;
  scroll.scrollTop = 10;

  enterQuery('   FRESH-DS ');
  resize(45);
  expect(scroll.scrollTop).toBe(0);
  expect(wide
    ? scroll.parentElement?.style.getPropertyValue('--model-picker-filtered-basis')
    : scroll.style.flexBasis).toBe('152px');
  expect(searchField()?.value).toContain('FRESH-DS');
  expect(document.querySelector('fieldset')?.textContent).toContain(deepseekModel.displayName);
  expect(document.querySelector('fieldset')?.textContent).not.toContain(model.displayName);

  enterQuery('chatgpt');
  expect(document.querySelector('fieldset')?.textContent).toContain(model.displayName);
  enterQuery('missing model');
  expect(document.querySelector('fieldset [role="status"]')?.textContent).toContain(m.model_selector_no_matches());

  enterQuery('seek flash');
  const match = [...document.querySelectorAll<HTMLButtonElement>('fieldset button.app-list-row')][0];
  expect(match?.textContent).toContain(deepseekModel.displayName);
  flushSync(() => match.click());
  await vi.waitFor(() => expect(bridge.selectThreadModelConfiguration).toHaveBeenCalledWith(
    expect.objectContaining({ model: deepseekModel.model, modelProvider: 'deepseek' }),
  ));
});
