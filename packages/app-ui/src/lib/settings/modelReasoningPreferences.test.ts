// @vitest-environment jsdom
import { afterEach, expect, it } from 'vitest';
import { createModelReasoningPreferences } from './modelReasoningPreferences';

afterEach(() => localStorage.clear());

it('重建后仍能读取同一会话的选择，按工作区、来源、会话和供应商隔离', () => {
  const scope = { source: 'runtime', codexHome: '/one', threadId: 'thread-a' } as const;
  const model = { providerId: 'openai', model: 'one' };
  createModelReasoningPreferences(localStorage, scope).write(model, 'none');
  const reopened = createModelReasoningPreferences(localStorage, scope);
  expect(reopened.read(model)).toBe('none');
  expect(reopened.read({ ...model, providerId: 'custom' })).toBeNull();
  expect(reopened.read({ ...model, model: 'two' })).toBeNull();
  for (const otherScope of [
    { ...scope, codexHome: '/two' },
    { ...scope, source: 'mock' as const },
    { ...scope, threadId: 'thread-b' },
    { ...scope, threadId: null },
  ]) {
    expect(createModelReasoningPreferences(localStorage, otherScope).read(model)).toBeNull();
  }
});

it('恢复默认后不再记住显式关闭', () => {
  const scope = { source: 'runtime', codexHome: '/one', threadId: 'thread-a' } as const;
  const model = { providerId: 'opencode-go', model: 'qwen3.7-plus' };
  const preferences = createModelReasoningPreferences(localStorage, scope);
  preferences.write(model, 'none');
  preferences.write(model, null);
  expect(createModelReasoningPreferences(localStorage, scope).read(model)).toBeNull();
});
