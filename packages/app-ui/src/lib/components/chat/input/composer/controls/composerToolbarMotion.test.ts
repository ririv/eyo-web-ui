// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';
import { observeComposerToolbarWidth } from './composerToolbarMotion';

function mountMotion() {
  let measure: (width: number) => void = () => {};
  const content = document.createElement('div');
  const region = document.createElement('div');
  const observe = vi.fn();
  const disconnect = vi.fn();
  vi.stubGlobal('ResizeObserver', class {
    constructor(resize: ResizeObserverCallback) {
      measure = (inlineSize) => {
        const sizes = [{ inlineSize, blockSize: 0 }];
        resize([{
          target: content,
          contentRect: content.getBoundingClientRect(),
          borderBoxSize: sizes,
          contentBoxSize: sizes,
          devicePixelContentBoxSize: sizes,
        }], this);
      };
    }
    observe = observe;
    disconnect = disconnect;
    unobserve() {}
  });
  const preference = Object.assign(new EventTarget(), { matches: false });
  vi.stubGlobal('matchMedia', () => preference);
  const motion = vi.spyOn(region, 'animate').mockImplementation(
    () => ({ cancel: vi.fn(), onfinish: null }) as unknown as Animation,
  );
  const dispose = observeComposerToolbarWidth(content, region);
  return { region, content, motion, measure, preference, observe, disconnect, dispose };
}

afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });

it('只观察内容的固有宽度，首次不动，显示和隐藏按零宽边界过渡', () => {
  const { motion, content, region, measure, observe, disconnect, dispose } = mountMotion();
  expect(observe).toHaveBeenCalledExactlyOnceWith(content, { box: 'border-box' });
  measure(0);
  expect(motion).not.toHaveBeenCalled();
  expect(region.style.inlineSize).toBe('0px');
  measure(44);
  expect(region.style.inlineSize).toBe('44px');
  expect(motion).toHaveBeenLastCalledWith(
    [{ inlineSize: '0px', overflow: 'clip' }, { inlineSize: '44px', overflow: 'clip' }],
    expect.objectContaining({ duration: 180 }),
  );
  const expand = motion.mock.results[0].value;
  expand.onfinish();
  measure(0);
  expect(motion).toHaveBeenLastCalledWith(
    [{ inlineSize: '44px', overflow: 'clip' }, { inlineSize: '0px', overflow: 'clip' }],
    expect.anything(),
  );
  const collapse = motion.mock.results[1].value;
  dispose();
  expect(collapse.cancel).toHaveBeenCalledOnce();
  expect(disconnect).toHaveBeenCalledOnce();
  expect(region.style.inlineSize).toBe('');
});

it('模型连续切换从当前呈现宽度继续，减少动态效果会取消过渡', () => {
  const { region, motion, measure, preference, dispose } = mountMotion();
  measure(60);
  measure(100);
  const first = motion.mock.results[0].value;
  vi.spyOn(region, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 78, 26));
  measure(64);
  expect(first.cancel).toHaveBeenCalledOnce();
  expect(motion).toHaveBeenLastCalledWith(
    [{ inlineSize: '78px', overflow: 'clip' }, { inlineSize: '64px', overflow: 'clip' }],
    expect.anything(),
  );
  preference.matches = true;
  preference.dispatchEvent(new Event('change'));
  expect(motion.mock.results[1].value.cancel).toHaveBeenCalledOnce();
  measure(90);
  expect(motion).toHaveBeenCalledTimes(2);
  dispose();
});
