// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { flushSync, mount, tick, unmount } from 'svelte';
import { fromStore, writable } from 'svelte/store';
import TerminalBlock from './TerminalBlock.svelte';
import * as m from '../../paraglide/messages.js';

let component: ReturnType<typeof mount> | undefined;

afterEach(async () => {
  if (component) await unmount(component);
  component = undefined;
  vi.unstubAllGlobals();
});

function render(reduceMotion = false, initialOutput = 'starting') {
  vi.stubGlobal('matchMedia', () => ({ matches: reduceMotion }));
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
  const source = writable(initialOutput);
  const output = fromStore(source);
  const target = document.createElement('div');
  component = mount(TerminalBlock, {
    target,
    props: {
      command: 'test',
      get output() {
        return output.current;
      },
    },
  });
  flushSync();
  const viewport = target.querySelectorAll<HTMLElement>('[data-tool-detail-scroll]')[1];
  const content = viewport.firstElementChild!;
  viewport.style.maxBlockSize = '160px';
  let currentHeight = 20;
  Object.defineProperty(viewport, 'clientHeight', { get: () => currentHeight });
  Object.defineProperty(content, 'clientHeight', {
    get: () => (content.textContent?.split('\n').length ?? 0) * 20,
  });
  const animation = { cancel: vi.fn(), onfinish: null as null | (() => void) };
  const animate = vi.fn(() => animation);
  Object.defineProperty(viewport, 'animate', { value: animate });

  return {
    animate,
    target,
    async write(text: string, shown: number) {
      currentHeight = shown;
      source.set(text);
      flushSync();
      await tick();
    },
  };
}

it('命令和输出各自复制，按钮悬浮在滚动区外，不增加布局列', () => {
  const { target } = render(false, '第一行\n第二行');
  const rows = [...target.querySelectorAll('.terminal-block-row')];
  expect(rows).toHaveLength(2);
  const expected = [
    { label: m.chat_terminal_command(), copy: m.chat_terminal_copy_command(), content: 'test' },
    { label: m.chat_terminal_output(), copy: m.chat_terminal_copy_output(), content: '第一行\n第二行' },
  ];
  for (const [index, row] of rows.entries()) {
    expect(row.children).toHaveLength(1);
    const body = row.firstElementChild!;
    const button = body.querySelector('copy-button');
    expect(row.getAttribute('aria-label')).toBe(expected[index].label);
    expect(button?.getAttribute('title')).toBe(expected[index].copy);
    expect(decodeURIComponent(button?.getAttribute('content') ?? '')).toBe(expected[index].content);
    expect(button?.parentElement?.classList.contains('absolute')).toBe(true);
    expect(body.querySelector('[data-tool-detail-scroll] copy-button')).toBeNull();
    const scroll = body.querySelector('[data-tool-detail-scroll]');
    expect(scroll?.classList.contains('overlay-scrollbar-target')).toBe(true);
    expect(scroll?.parentElement?.querySelector('.overlay-scrollbar-track.is-vertical.is-indicator'))
      .not.toBeNull();
  }
});

it('命令和结果滚动区共用默认可见行数上限', () => {
  const { target } = render(false, '输出\n'.repeat(12));
  const viewports = [...target.querySelectorAll<HTMLElement>('[data-tool-detail-scroll]')];
  expect(viewports.map((node) => node.style.getPropertyValue('--tool-detail-lines')))
    .toEqual(['8', '8']);
});

it('没有输出时保留占位，不显示复制输出按钮', () => {
  const { target } = render(false, '');
  const output = target.querySelectorAll('.terminal-block-row')[1];
  expect(output.textContent).toContain(m.msg_no_output());
  expect(output.querySelector('copy-button')).toBeNull();
});

it('触摸轻点仅显示当前块的复制按钮，滑动和长按不显示', () => {
  const { target } = render();
  const [command, output] = target.querySelectorAll('.terminal-block-row');
  function pointer(row: Element, type: string, x: number, timeStamp: number) {
    const event = new MouseEvent(type, { bubbles: true, clientX: x, clientY: 10 });
    Object.defineProperties(event, {
      pointerType: { value: 'touch' }, pointerId: { value: 1 },
      timeStamp: { value: timeStamp }, isPrimary: { value: true },
    });
    flushSync(() => row.dispatchEvent(event));
  }
  const visible = (row: Element) => row.classList.contains('is-touch-copy-active');
  pointer(command, 'pointerdown', 10, 0);
  pointer(command, 'pointerup', 10, 100);
  expect(visible(command)).toBe(true);
  expect(visible(output)).toBe(false);
  pointer(command, 'pointerdown', 10, 200);
  pointer(command, 'pointermove', 25, 300);
  pointer(command, 'pointerup', 25, 400);
  expect(visible(command)).toBe(false);
  pointer(output, 'pointerdown', 10, 500);
  pointer(output, 'pointerup', 10, 1100);
  expect(visible(output)).toBe(false);
  pointer(output, 'pointerdown', 10, 1200);
  pointer(output, 'pointerup', 10, 1300);
  expect(visible(output)).toBe(true);
  expect(visible(command)).toBe(false);
});

describe('终端输出追加', () => {
  it('只在新增内容撑高输出区时动画', async () => {
    const view = render();
    await view.write('starting...', 20);
    expect(view.animate).not.toHaveBeenCalled();
    await view.write('starting...\nfinished', 20);
    expect(view.animate).toHaveBeenCalledExactlyOnceWith([{ height: '20px' }, { height: '40px' }], {
      duration: 160,
      easing: 'ease-out',
    });
  });

  it('达到滚动上限后不再改高度或重启动画', async () => {
    const view = render();
    const lines = 'starting' + '\nline'.repeat(12);
    await view.write(lines, 20);
    expect(view.animate).toHaveBeenLastCalledWith([{ height: '20px' }, { height: '160px' }], {
      duration: 160,
      easing: 'ease-out',
    });
    await view.write(lines + '\nnext', 80);
    expect(view.animate).toHaveBeenCalledTimes(1);
  });

  it('连续追加从尚未跑完的当前高度继续', async () => {
    const view = render();
    await view.write('starting\nsecond', 20);
    await view.write('starting\nsecond\nthird', 31);
    expect(view.animate).toHaveBeenLastCalledWith([{ height: '31px' }, { height: '60px' }], {
      duration: 160,
      easing: 'ease-out',
    });
  });

  it('减少动态效果时新增一行也不动画', async () => {
    const view = render(true);
    await view.write('starting\nfinished', 20);
    expect(view.animate).not.toHaveBeenCalled();
  });
});
