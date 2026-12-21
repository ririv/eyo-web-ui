// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { serverRetryStore } from '$lib/stores/serverRetryStore.svelte';
import { clearServerRetryOnTurnProgress } from './server-retry';

const retry = {
  threadId: 'thread-1',
  turnId: 'turn-1',
  message: '正在重连',
};

afterEach(() => serverRetryStore.clear());

describe('服务端重试恢复', () => {
  it.each([
    'item/started',
    'item/agentMessage/delta',
    'item/reasoning/textDelta',
    'item/commandExecution/outputDelta',
    'item/fileChange/patchUpdated',
    'turn/plan/updated',
    'hook/started',
  ])('%s 表明当前轮次已经恢复', (method) => {
    serverRetryStore.setTurnRetry(retry);

    clearServerRetryOnTurnProgress(method, retry);

    expect(serverRetryStore.signal).toBeNull();
  });

  it('其它轮次的进展不能清除当前轮次状态', () => {
    serverRetryStore.setTurnRetry(retry);

    clearServerRetryOnTurnProgress('item/agentMessage/delta', {
      ...retry,
      turnId: 'turn-2',
    });

    expect(serverRetryStore.signal).toEqual({ type: 'turnRetry', ...retry });
  });

  it('与响应流恢复无关的通知不能清除当前轮次状态', () => {
    serverRetryStore.setTurnRetry(retry);

    clearServerRetryOnTurnProgress('thread/tokenUsage/updated', retry);

    expect(serverRetryStore.signal).toEqual({ type: 'turnRetry', ...retry });
  });
});
