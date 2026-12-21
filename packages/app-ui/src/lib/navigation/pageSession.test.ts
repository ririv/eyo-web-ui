// @vitest-environment jsdom
import { beforeEach, expect, it } from 'vitest';
import { createPageSession } from './pageSession';
beforeEach(() => localStorage.clear());
it('当前会话按宿主工作区隔离并支持清空为新任务', () => {
  const first = createPageSession(localStorage, 'android:first');
  const second = createPageSession(localStorage, 'android:second');
  first.write('a');
  expect(createPageSession(localStorage, 'android:first').read()).toBe('a');
  expect(second.read()).toBeNull();
  first.write(null);
  expect(first.read()).toBeNull();
});
