// @vitest-environment jsdom
import { flushSync, mount, unmount } from 'svelte';
import { afterEach, expect, it, vi } from 'vitest';
import { agentUiHostContext } from '../../host.js';
import type { MarkdownBlock } from '../../markdown/index.js';
import MarkdownCodeBlock from './MarkdownCodeBlock.svelte';

const { init, setOption, dispose, resize } = vi.hoisted(() => ({
  init: vi.fn(),
  setOption: vi.fn(),
  dispose: vi.fn(),
  resize: vi.fn(),
}));
vi.mock('echarts', () => ({ init }));

function chartBlock(status: MarkdownBlock['status'], source: string): MarkdownBlock {
  return {
    id: 'chart-1',
    renderKey: 'chart-1:0',
    status,
    node: { type: 'code', lang: 'echarts', value: source },
    startOffset: 0,
    endOffset: source.length,
    rawText: source,
  };
}

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it('代码块未完整时只展示接收状态，不初始化引擎', async () => {
  const component = mount(MarkdownCodeBlock, {
    target: document.body,
    context: agentUiHostContext({ openExternalUrl: vi.fn(), localFileUrl: vi.fn() }),
    props: { block: chartBlock('pending', '{"series":') },
  });
  try {
    flushSync();
    expect(document.querySelector('[role=status]')).not.toBeNull();
    expect(init).not.toHaveBeenCalled();
  } finally {
    await unmount(component);
  }
});

it('完整块只绘制一次，容器变宽调用 resize，卸载释放实例', async () => {
  let width = 360;
  let engineWidth = 360;
  let notifyResize: () => void = () => {};
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockImplementation(() => width);
  vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(256);
  vi.stubGlobal('matchMedia', () => ({ matches: true }));
  vi.stubGlobal(
    'ResizeObserver',
    class {
      constructor(callback: () => void) {
        notifyResize = callback;
      }
      observe() {}
      disconnect() {}
    },
  );
  init.mockReturnValue({
    getWidth: () => engineWidth,
    getHeight: () => 256,
    resize: () => {
      engineWidth = width;
      resize();
    },
    setOption,
    dispose,
  });
  const option = { tooltip: { trigger: 'item' }, series: [{ type: 'pie', data: [3, 8] }] };
  const component = mount(MarkdownCodeBlock, {
    target: document.body,
    context: agentUiHostContext({ openExternalUrl: vi.fn(), localFileUrl: vi.fn() }),
    props: { block: chartBlock('completed', JSON.stringify(option)) },
  });
  try {
    await vi.waitFor(() => expect(setOption).toHaveBeenCalledTimes(1));
    expect(setOption).toHaveBeenCalledWith({
      ...option,
      tooltip: { trigger: 'item', renderMode: 'richText' },
      aria: { enabled: true },
      backgroundColor: 'transparent',
      animation: false,
    });
    width = 600;
    notifyResize();
    notifyResize();
    expect(resize).toHaveBeenCalledTimes(1);
    expect(setOption).toHaveBeenCalledTimes(1);
  } finally {
    await unmount(component);
  }
  expect(dispose).toHaveBeenCalledTimes(1);
});
