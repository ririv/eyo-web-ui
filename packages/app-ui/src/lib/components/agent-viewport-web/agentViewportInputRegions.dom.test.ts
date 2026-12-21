// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  collectAgentViewportInputRects,
  installAgentViewportRegionReporter,
} from './agentViewportInputRegions';

function rect(element: HTMLElement, left: number, top: number, right: number, bottom: number) {
  vi.spyOn(element, 'getBoundingClientRect').mockReturnValue({
    left,
    top,
    right,
    bottom,
    x: left,
    y: top,
    width: right - left,
    height: bottom - top,
    toJSON() {},
  });
}

function fixture() {
  const root = document.createElement('div');
  const drawer = document.createElement('div');
  const content = document.createElement('div');
  content.setAttribute('data-agent-hit-region', '');
  root.append(drawer);
  drawer.append(content);
  document.body.append(root);
  rect(root, 0, 0, 400, 800);
  rect(drawer, 10, 400, 390, 700);
  rect(content, 10, 300, 390, 700);
  return { root, drawer, content };
}

afterEach(() => {
  document.body.replaceChildren();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('可见的副屏交互区域', () => {
  it('收起抽屉的 inert 内容即使仍有布局尺寸也不截获触摸', () => {
    const { root, drawer } = fixture();
    drawer.setAttribute('inert', '');
    expect(collectAgentViewportInputRects(root)).toEqual([]);
  });

  it('跟手展开时只上报裁剪区域内的内容', () => {
    const { root, drawer } = fixture();
    drawer.style.overflowX = 'hidden';
    drawer.style.overflowY = 'hidden';
    expect(collectAgentViewportInputRects(root)).toEqual([
      { left: 10, top: 400, right: 390, bottom: 700 },
    ]);
    rect(drawer, 10, 700, 390, 700);
    expect(collectAgentViewportInputRects(root)).toEqual([]);
  });

  it('隐藏与不接收指针的内容不占原生输入区域', () => {
    const { root, drawer, content } = fixture();
    drawer.hidden = true;
    expect(collectAgentViewportInputRects(root)).toEqual([]);
    drawer.hidden = false;
    content.style.pointerEvents = 'none';
    expect(collectAgentViewportInputRects(root)).toEqual([]);
  });

  it('观察裁剪祖先和属性变化，退出时移除观察', () => {
    const { root, drawer } = fixture();
    const observed = new Set<Element>();
    const disconnect = vi.fn();
    let mutationOptions: MutationObserverInit | undefined;
    vi.stubGlobal(
      'ResizeObserver',
      class {
        observe(element: Element) {
          observed.add(element);
        }
        unobserve() {}
        disconnect = disconnect;
      },
    );
    vi.stubGlobal(
      'MutationObserver',
      class {
        observe(_element: Element, options: MutationObserverInit) {
          mutationOptions = options;
        }
        disconnect = disconnect;
      },
    );
    vi.stubGlobal('requestAnimationFrame', () => 1);
    vi.stubGlobal('cancelAnimationFrame', vi.fn());
    const reporter = installAgentViewportRegionReporter(root, vi.fn());
    expect(observed.has(drawer)).toBe(true);
    expect(mutationOptions?.attributes).toBe(true);
    expect(mutationOptions?.attributeFilter).toContain('inert');
    reporter.destroy();
    expect(disconnect).toHaveBeenCalledTimes(2);
  });
});
