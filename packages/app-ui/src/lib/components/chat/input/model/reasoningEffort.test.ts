import { describe, expect, it } from 'vitest';
import { reasoningEffortLabel } from './reasoningEffort';

describe('reasoningEffortLabel', () => {
  it('覆盖当前模型目录返回的 max 和 ultra', () => {
    expect(reasoningEffortLabel('max')).toBe('Max');
    expect(reasoningEffortLabel('ultra')).toBe('Ultra');
  });

  it('未知的开放协议 ID 不会导致模型列表渲染崩溃', () => {
    expect(reasoningEffortLabel('future-effort')).toBe('future-effort');
  });
});
