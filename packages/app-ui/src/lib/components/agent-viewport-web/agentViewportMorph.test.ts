import { afterEach, expect, it, vi } from 'vitest';
import { createAgentViewportMorph, viewportMorphFrame } from './agentViewportMorph';

const icon = { left: 400, top: 700, width: 48, height: 48 };
afterEach(() => vi.unstubAllGlobals());

it.each([60, 500])('高度 %s 的浮窗保持等比缩放，裁剪后的终点对齐图标', (height) => {
  const window = { left: 40, top: 100, width: 720, height };
  const start = viewportMorphFrame(window, icon, 1);
  expect(start).toMatchObject({
    scale: 1,
    x: 0,
    y: 0,
    insetX: 0,
    insetY: 0,
    opacity: 1,
    iconOpacity: 0,
  });
  const middle = viewportMorphFrame(window, icon, 0.5);
  expect(middle.scale).toBeGreaterThan(0);
  expect(middle.scale).toBeLessThan(1);
  expect(middle.insetX).toBe(0);
  const end = viewportMorphFrame(window, icon, 0);
  expect((window.width - 2 * end.insetX) * end.scale).toBeCloseTo(icon.width);
  expect((height - 2 * end.insetY) * end.scale).toBeCloseTo(icon.height);
  expect(window.left + window.width / 2 + end.x).toBe(icon.left + icon.width / 2);
  expect(window.top + height / 2 + end.y).toBe(icon.top + icon.height / 2);
  expect(end).toMatchObject({ opacity: 0, iconOpacity: 1 });
});

it.each([false, true])('双向配对使用单一缩放值，减少动态效果=%s', (reduced) => {
  vi.stubGlobal('matchMedia', () => ({ matches: reduced }));
  const large = {
    dataset: { agentViewportMorph: 'window' },
    getBoundingClientRect: () => ({ left: 40, top: 100, width: 720, height: 500 }),
  } as unknown as HTMLElement;
  const small = { dataset: {}, getBoundingClientRect: () => icon } as unknown as HTMLElement;
  for (const [from, to] of [
    [large, small],
    [small, large],
  ]) {
    const [send, receive] = createAgentViewportMorph();
    const out = send(from!, { key: 'chat' });
    const into = receive(to!, { key: 'chat' });
    const a = out(),
      b = into();
    expect(a.duration).toBe(reduced ? 0 : 230);
    expect(b.duration).toBe(a.duration);
    const css = (from === large ? a : b).css!(0.5, 0.5);
    expect(css).toMatch(/scale\([^,)]+\)/);
    expect(css).toContain('clip-path: inset(');
  }
});

it('首次加载无配对时直接呈现，不伪造收缩起点', () => {
  const [, receive] = createAgentViewportMorph();
  expect(receive({} as HTMLElement, { key: 'chat' })().duration).toBe(0);
});

it('任一方标记 instant 时配对双方都直接切换', () => {
  vi.stubGlobal('matchMedia', () => ({ matches: false }));
  const node = { dataset: {}, getBoundingClientRect: () => icon } as unknown as HTMLElement;
  const [send, receive] = createAgentViewportMorph();
  const out = send(node, { key: 'chat', instant: true });
  const into = receive(node, { key: 'chat' });
  expect(into().duration).toBe(0);
  expect(out().duration).toBe(0);
});
