import { expect, it } from 'vitest';
import { resolveAgentViewportRenderer } from './agentViewportRenderer';

it('只有显式 Mock 才使用 Web 副屏', () => {
  expect(resolveAgentViewportRenderer(true, false)).toEqual({ type: 'mock' });
});
it('真实宿主缺能力时明确不支持，不退回 Web 展示', () => {
  expect(resolveAgentViewportRenderer(false, false)).toEqual({ type: 'unsupported' });
});
it.each([true, false])('原生能力已提供时使用原生接线，Mock=%s', (mock) => {
  expect(resolveAgentViewportRenderer(mock, true)).toEqual({ type: 'native' });
});
