// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';
import { createRawSnippet, flushSync, mount, unmount } from 'svelte';
import { fromStore, writable } from 'svelte/store';
import AgentViewportDrawer from './AgentViewportDrawer.svelte';

let component: ReturnType<typeof mount>;
afterEach(async () => {
  if (component) await unmount(component);
  document.body.replaceChildren();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

function render(expanded: boolean) {
  let resize: () => void = () => {};
  const disconnect = vi.fn();
  vi.stubGlobal(
    'ResizeObserver',
    class {
      constructor(callback: () => void) {
        resize = callback;
      }
      observe() {}
      disconnect = disconnect;
    },
  );
  vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(300);
  const state = writable<{ expanded: boolean; height: number | null }>({ expanded, height: null });
  const current = fromStore(state);
  const host = document.createElement('div');
  document.body.append(host);
  const onMeasure = vi.fn();
  component = mount(AgentViewportDrawer, {
    target: host,
    props: {
      get expanded() {
        return current.current.expanded;
      },
      get height() {
        return current.current.height;
      },
      duration: 200,
      onMeasure,
      children: createRawSnippet(() => ({ render: () => '<div>当前轮正文</div>' })),
    },
  });
  flushSync();
  const drawer = host.firstElementChild as HTMLElement;
  function set(expanded: boolean, height: number | null) {
    state.set({ expanded, height });
    flushSync();
  }
  return {
    drawer,
    set,
    resize: () => {
      resize();
      flushSync();
    },
    onMeasure,
    disconnect,
  };
}

it('手势收起后保持零高，延迟确认和释放跟手值均不恢复自然高度', () => {
  const { drawer, set } = render(true);
  expect(drawer.style.height).toBe('301px');
  set(true, 120);
  expect(drawer.style.height).toBe('120px');
  set(true, 0);
  expect(drawer.style.height).toBe('0px');
  expect(drawer.inert).toBe(true);
  set(false, 0);
  set(false, null);
  expect(drawer.style.height).toBe('0px');
  expect(drawer.textContent).toBe('当前轮正文');
});

it('展开确认不重播退场，收起期间内容重新测量也不显露正文', () => {
  const { drawer, set, resize, onMeasure } = render(false);
  set(false, 120);
  expect(drawer.style.height).toBe('120px');
  set(false, 301);
  set(true, null);
  expect(drawer.style.height).toBe('301px');
  set(false, null);
  vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(400);
  resize();
  expect(onMeasure).toHaveBeenLastCalledWith(401);
  expect(drawer.style.height).toBe('0px');
});
