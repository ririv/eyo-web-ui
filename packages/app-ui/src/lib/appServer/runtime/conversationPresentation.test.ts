// @vitest-environment jsdom
import { expect, it, vi } from 'vitest';
import { conversationPresentation as presentation } from './conversationPresentation.svelte';

it('连续切换前后台时，只能由最近一次恢复解除静态展示', async () => {
  const first = Promise.withResolvers<void>();
  const second = Promise.withResolvers<void>();
  presentation.background();
  const firstResume = presentation.resume(() => first.promise);
  presentation.background();
  first.resolve();
  await firstResume;
  expect(presentation.motion).toBe('instant');
  const secondResume = presentation.resume(() => second.promise);
  second.resolve();
  await secondResume;
  expect(presentation.motion).toBe('live');
});

it('网页文档不可见时不播放动画，回来后继续实时更新', () => {
  const hidden = vi.spyOn(document, 'hidden', 'get').mockReturnValue(true);
  const uninstall = presentation.install(document);
  try {
    expect(presentation.motion).toBe('instant');
    hidden.mockReturnValue(false);
    document.dispatchEvent(new Event('visibilitychange'));
    expect(presentation.motion).toBe('live');
  } finally {
    uninstall();
    hidden.mockRestore();
  }
});

it('文档先可见、宿主后发恢复信号时，积压内容仍不启用动效', async () => {
  const hidden = vi.spyOn(document, 'hidden', 'get').mockReturnValue(true);
  const uninstall = presentation.install(document);
  try {
    presentation.background();
    hidden.mockReturnValue(false);
    document.dispatchEvent(new Event('visibilitychange'));
    expect(presentation.motion).toBe('instant');
    const snapshot = Promise.withResolvers<void>();
    const resumed = presentation.resume(() => snapshot.promise);
    expect(presentation.motion).toBe('instant');
    snapshot.resolve();
    await resumed;
    expect(presentation.motion).toBe('live');
  } finally {
    uninstall();
    hidden.mockRestore();
  }
});

it('较早的核对晚于新请求失败，也不能中止新一轮静态同步', async () => {
  const first = Promise.withResolvers<void>();
  const second = Promise.withResolvers<void>();
  const earlier = presentation.resume(() => first.promise);
  presentation.background();
  const latest = presentation.resume(() => second.promise);
  first.reject(new Error('旧连接已断开'));
  await expect(earlier).rejects.toThrow('旧连接已断开');
  expect(presentation.motion).toBe('instant');
  second.resolve();
  await latest;
  expect(presentation.motion).toBe('live');
});
