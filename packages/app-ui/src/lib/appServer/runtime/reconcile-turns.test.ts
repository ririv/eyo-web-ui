import { describe, expect, it, vi } from 'vitest';
import type { AppServerThreadStatus, AppServerTurn } from '@ririv/codex-api';
import { createInitialMockState } from '$lib/bridge/mock/fixtures/initialState';
import { reconcileThreadTurns } from './reconcile-turns';
import { renderItemsFromSession, sessionWithTurns } from './session-turns';

const turn = (id: string, status: AppServerTurn['status']): AppServerTurn => ({
  id,
  status,
  items: [],
  clientTurnId: null,
  rootTurnId: null,
  itemsView: 'full',
  error: null,
  startedAt: 100,
  completedAt: null,
  durationMs: null,
});

function setup(status: AppServerThreadStatus, remote: AppServerTurn[]) {
  const threadId = 'mock-running-thread-id';
  let session = sessionWithTurns(createInitialMockState().sessions[threadId], [
    turn('old', 'inProgress'),
  ]);
  const rpc = vi.fn(async (method: string): Promise<unknown> => {
    if (method === 'thread/read') return { thread: { status } };
    if (method === 'thread/turns/list')
      return { data: remote, nextCursor: null, backwardsCursor: null };
    throw new Error(method);
  });
  const replace = vi.fn((_id, next) => {
    session = next;
  });
  const client = {
    rpc: rpc as <T>(method: string, params: Record<string, unknown>) => Promise<T>,
    session: () => session,
    replace,
  };
  return {
    threadId,
    client,
    rpc,
    replace,
    session: () => session,
    set: (next: typeof session) => {
      session = next;
    },
  };
}

describe('重连后的运行状态与正文核对', () => {
  it('已同步的长会话只读最后一轮，不重新发布完整正文', async () => {
    const latest = turn('tail', 'completed');
    const test = setup({ type: 'idle' }, [{ ...latest, items: [] }]);
    const stored = sessionWithTurns(test.session(), [
      ...Array.from({ length: 200 }, (_, index) => turn(`history-${index}`, 'completed')),
      latest,
    ]);
    test.set(stored);
    await reconcileThreadTurns(test.threadId, test.client);
    expect(test.rpc).toHaveBeenNthCalledWith(2, 'thread/turns/list', expect.objectContaining({
      limit: 1, cursor: null, itemsView: 'full',
    }));
    expect(test.rpc).toHaveBeenCalledTimes(2);
    expect(test.replace).not.toHaveBeenCalled();
    expect(test.session().turns).toBe(stored.turns);
  });

  it('同一轮的正文不完整时，仍用宿主的完整数据修复', async () => {
    const latest = turn('tail', 'completed');
    const remote: AppServerTurn = { ...latest, items: [{
      type: 'agentMessage', id: 'answer', text: '离开期间收到的正文',
      phase: 'final_answer', memoryCitation: null, moderation: null, delivery: null, questions: null,
    }] };
    const test = setup({ type: 'idle' }, [remote]);
    test.set(sessionWithTurns(test.session(), [latest]));
    await reconcileThreadTurns(test.threadId, test.client);
    expect(test.session().turns).toEqual([remote]);
  });

  it('重建的 WebView 没有本地回复，直接恢复宿主快照里的完整正文', async () => {
    const remote: AppServerTurn = { ...turn('while-away', 'completed'), items: [{
      type: 'agentMessage', id: 'finished-answer', text: '第一段。\n\n第二段。',
      phase: 'final_answer', memoryCitation: null, moderation: null, delivery: null, questions: null,
    }] };
    const test = setup({ type: 'idle' }, [remote]);
    test.set(sessionWithTurns(test.session(), []));
    await reconcileThreadTurns(test.threadId, test.client);
    expect(test.replace).toHaveBeenCalledOnce();
    expect(test.session()).toMatchObject({ agentTurnRunning: false, currentTurnId: null });
    expect(renderItemsFromSession(test.session()).find(({ data }) => data.id === 'finished-answer')?.data)
      .toMatchObject({ content: '第一段。\n\n第二段。', isStreaming: false });
  });

  it('断线期间已结束的轮次恢复真实结果，不再持续显示生成中', async () => {
    const test = setup({ type: 'idle' }, [turn('old', 'completed')]);
    await reconcileThreadTurns(test.threadId, test.client);
    expect(test.session()).toMatchObject({
      agentTurnRunning: false,
      currentTurnId: null,
      turns: [{ id: 'old', status: 'completed' }],
    });
  });

  it('断线期间开启新轮次，恢复其 ID 和运行状态', async () => {
    const test = setup({ type: 'active', activeFlags: [] }, [
      turn('new', 'inProgress'),
      turn('old', 'completed'),
    ]);
    await reconcileThreadTurns(test.threadId, test.client);
    expect(test.session()).toMatchObject({
      agentTurnRunning: true,
      currentTurnId: 'new',
    });
    expect(test.session().turns.map((turn) => turn.id)).toEqual(['old', 'new']);
  });

  it('宿主已卸载时，旧进行中历史不能伪装成仍在执行', async () => {
    const test = setup({ type: 'notLoaded' }, [turn('old', 'inProgress')]);
    await reconcileThreadTurns(test.threadId, test.client);
    expect(test.session()).toMatchObject({
      agentTurnRunning: false,
      turns: [{ status: 'interrupted' }],
    });
  });

  it('查询期间收到真实结束通知，过期运行快照不能把它复活', async () => {
    const test = setup({ type: 'active', activeFlags: [] }, [turn('old', 'inProgress')]);
    const impl = test.rpc.getMockImplementation()!;
    test.rpc.mockImplementation(async (method) => {
      const result = await impl(method);
      if (method === 'thread/turns/list')
        test.set(sessionWithTurns(test.session(), [turn('old', 'completed')]));
      return result;
    });
    await reconcileThreadTurns(test.threadId, test.client);
    expect(test.replace).not.toHaveBeenCalled();
    expect(test.session().agentTurnRunning).toBe(false);
  });

  it('查询期间收到新正文，不用旧快照覆盖流式增量', async () => {
    const test = setup({ type: 'active', activeFlags: [] }, [turn('old', 'inProgress')]);
    const impl = test.rpc.getMockImplementation()!;
    test.rpc.mockImplementation(async (method) => {
      const result = await impl(method);
      test.set({ ...test.session(), turns: [...test.session().turns] });
      return result;
    });
    await reconcileThreadTurns(test.threadId, test.client);
    expect(test.replace).not.toHaveBeenCalled();
  });

  it('跨页补齐断线期间的新轮次，保留更早已加载历史', async () => {
    const test = setup({ type: 'idle' }, []);
    test.set(
      sessionWithTurns(test.session(), [turn('earlier', 'completed'), turn('old', 'inProgress')]),
    );
    let pages = 0;
    test.rpc.mockImplementation(async (method) =>
      method === 'thread/read'
        ? { thread: { status: { type: 'idle' } } }
        : ++pages === 1
          ? {
              data: [turn('new', 'completed')],
              nextCursor: 'page2',
              backwardsCursor: null,
            }
          : {
              data: [
                turn('middle', 'completed'),
                turn('old', 'completed'),
                { ...turn('earlier', 'completed'), completedAt: 101 },
              ],
              nextCursor: 'older',
              backwardsCursor: null,
            },
    );
    await reconcileThreadTurns(test.threadId, test.client);
    expect(pages).toBe(2);
    expect(test.session().turns.map((turn) => turn.id)).toEqual([
      'earlier',
      'old',
      'middle',
      'new',
    ]);
    expect(test.session().turns[0].completedAt).toBeNull();
  });

  it('查询期间新增待回复请求不会被正文核对丢弃', async () => {
    const test = setup({ type: 'active', activeFlags: [] }, [turn('old', 'inProgress')]);
    const impl = test.rpc.getMockImplementation()!;
    test.rpc.mockImplementation(async (method) => {
      const result = await impl(method);
      test.set({
        ...test.session(),
        pendingInteractions: [{ type: 'userInput', value: { id: 'input', questions: [] } }],
      });
      return result;
    });
    await reconcileThreadTurns(test.threadId, test.client);
    expect(test.session().pendingInteractions).toHaveLength(1);
  });

  it('查询失败不编造完成状态', async () => {
    const test = setup({ type: 'idle' }, []);
    test.rpc.mockRejectedValue(new Error('断线'));
    await expect(reconcileThreadTurns(test.threadId, test.client)).rejects.toThrow('断线');
    expect(test.replace).not.toHaveBeenCalled();
  });
});
