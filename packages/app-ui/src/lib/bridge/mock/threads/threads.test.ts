import { useMockBridgeTimers } from '../testSetup';
import { describe, expect, it, vi } from 'vitest';
import type {
  AppServerThreadForkResponse,
  AppServerThreadQueueAddResponse,
  AppServerThreadQueueListResponse,
  AppServerThreadQueueUpdateResponse,
  AppServerThreadStartResponse,
  AppServerThreadTurnsListResponse,
} from '@ririv/codex-api';
import { MockBridgeImpl } from '..';
import { MOCK_PROJECT_ID } from './projects';
import { MOCK_REMOTE_WORKSPACE } from '../fixtures/remoteWorkspace';
import { projectItem } from '../../../appServer/api/projects';
import { groupProjectSessions } from '../../../workspaces/projectGrouping';
import type { Project } from '@ririv/codex-api/generated/v2/Project';

describe('Mock · 项目、会话与队列', () => {
  useMockBridgeTimers();

  it('正在生成的会话先回执，再向同一轮次追加带同一客户端 ID 的正式消息', async () => {
    const bridge = new MockBridgeImpl(() => {});
    const threadId = 'mock-running-thread-id';
    const session = () => bridge.getState().sessions[threadId];
    const turnId = session().currentTurnId;
    const turns = session().turns;
    const clientId = 'pending-steer-demo';
    const input = [{ type: 'text', text: '立即插队', text_elements: [] }];

    await expect(bridge.callV2('turn/steer', { threadId, expectedTurnId: turnId, clientUserMessageId: clientId, input }))
      .resolves.toEqual({ turnId });
    expect(session().turns).toBe(turns);

    await vi.runOnlyPendingTimersAsync();
    expect(session().currentTurnId).toBe(turnId);
    expect(session().turns).toHaveLength(turns.length);
    expect(session().turns.at(-1)?.items.at(-1)).toMatchObject({ type: 'userMessage', clientId, content: input });
  });

  it('置顶分区的移动会更新会话、线程读取并广播分区变化', async () => {
    const notify = vi.fn();
    const bridge = new MockBridgeImpl(() => {}, notify);
    const threadId = 'mock-running-thread-id';
    const { section } = await bridge.callV2<{ section: { id: string } }>('threadSection/create', {
      name: '置顶', appearance: { icon: 'pin', color: null },
    });
    await expect(bridge.callV2('threadSection/list', {})).resolves.toMatchObject({ data: [section] });

    await bridge.callV2('thread/section/move', { threadId, sectionId: section.id });
    expect(bridge.getState().sessions[threadId].sessionItem.pinned).toBe(true);
    expect(notify).toHaveBeenLastCalledWith('thread/section/changed', { threadId, sectionId: section.id });
    await expect(bridge.callV2('thread/read', { threadId })).resolves.toMatchObject({ thread: { section } });

    await bridge.callV2('thread/section/move', { threadId, sectionId: null });
    expect(bridge.getState().sessions[threadId].sessionItem.pinned).toBe(false);
    await expect(bridge.callV2('thread/read', { threadId })).resolves.toMatchObject({ thread: { section: null } });
  });

  it('初始化即在远程设备的项目下提供文件预览会话', async () => {
    const bridge = new MockBridgeImpl(() => {});
    const { environmentId, projectId, root, threadId } = MOCK_REMOTE_WORKSPACE;
    const { data } = await bridge.callV2<{ data: Project[] }>('project/list');
    const sessions = Object.values(bridge.getState().sessions).map(({ sessionItem }) => sessionItem);
    const sidebar = groupProjectSessions(sessions, data.map(projectItem), () => undefined);
    expect(sidebar).toContainEqual(expect.objectContaining({
      type: 'machine', environmentId,
      groups: expect.arrayContaining([expect.objectContaining({
        type: 'workspace',
        workspace: expect.objectContaining({ id: projectId }),
        sessions: [expect.objectContaining({ threadId, projectId, primaryEnvironmentId: environmentId })],
      })]),
    }));
    await expect(bridge.callV2('thread/read', { threadId })).resolves.toMatchObject({
      thread: { projectId, cwd: root, environments: [{ environmentId, cwd: root }] },
    });
    await expect(bridge.callV2('ext/executionEnvironment/prepare', {
      type: 'ssh', environmentId, workspace: { type: 'browse', path: root },
    })).resolves.toMatchObject({ type: 'directory', listing: { path: root } });
    await expect(bridge.callV2('ext/remoteFilePreview/open', { environmentId, path: `${root}/preview.pdf` }))
      .resolves.toMatchObject({ kind: 'pdf', displayName: 'preview.pdf' });
  });

  it('首次历史读取失败时不透露正文，重试时返回完整历史且不影响原会话', async () => {
    const bridge = new MockBridgeImpl(() => {});
    const sourceId = 'mock-thread-id';
    const sourceTurns = bridge.getState().sessions[sourceId].turns;
    const { threadId } = await bridge.callV2<{ threadId: string }>(
      'i-mock/history/create-initial-failure',
    );
    const read = () => bridge.callV2<AppServerThreadTurnsListResponse>('thread/turns/list', {
      threadId, cursor: null,
    });

    expect(threadId).not.toBe(sourceId);
    expect(bridge.getState().view.activeSessionId).toBe(sourceId);
    await expect(bridge.callV2('thread/read', { threadId })).resolves.toMatchObject({
      thread: { id: threadId, turns: [] },
    });
    await expect(read()).rejects.toThrow('模拟读取会话历史失败');
    expect(bridge.getState().sessions[threadId].turns).toEqual([]);
    expect(bridge.getState().sessions[sourceId].turns).toBe(sourceTurns);
    const page = await read();
    expect(page.data).toEqual([
      expect.objectContaining({
        items: [
          expect.objectContaining({ type: 'userMessage' }),
          expect.objectContaining({ type: 'agentMessage' }),
        ],
      }),
    ]);
    expect(page.nextCursor).toBeNull();
    await expect(read()).resolves.toEqual(page);
  });

  it('复制的会话返回独立 ID；请求只回元数据时仍可分页读取副本历史', async () => {
    const bridge = new MockBridgeImpl(() => {});
    const sourceId = 'mock-thread-id';
    const sourceTurns = bridge.getState().sessions[sourceId].turns;
    expect(sourceTurns.length).toBeGreaterThan(0);

    const { thread } = await bridge.callV2<AppServerThreadForkResponse>('thread/fork', {
      threadId: sourceId,
      excludeTurns: true,
    });
    expect(thread.id).not.toBe(sourceId);
    expect(thread.forkedFromId).toBe(sourceId);
    expect(thread.turns).toEqual([]);
    expect(bridge.getState().view.activeSessionId).toBe(thread.id);
    const page = await bridge.callV2<AppServerThreadTurnsListResponse>('thread/turns/list', {
      threadId: thread.id,
      cursor: null,
    });
    expect(page.data).toEqual([...sourceTurns].reverse());
  });

  it('项目可更换默认目录；移除项目不删除会话', async () => {
    const bridge = new MockBridgeImpl(() => {});
    const threadId = bridge.getState().view.activeSessionId!;
    await bridge.callV2('project/update', {
      projectId: MOCK_PROJECT_ID,
      roots: [{ path: '/sdcard' }, { path: '/sdcard/Folders' }],
      metadata: { 'infinity.environmentId': 'local', 'infinity.defaultRoot': '/sdcard' },
    });
    const { thread } = await bridge.callV2<AppServerThreadStartResponse>('thread/start', {
      projectId: MOCK_PROJECT_ID,
      cwd: '/stale',
    });
    expect(thread).toMatchObject({ projectId: MOCK_PROJECT_ID, cwd: '/sdcard' });
    await bridge.callV2('project/delete', { projectId: MOCK_PROJECT_ID });
    await expect(bridge.callV2('thread/read', { threadId })).resolves.toMatchObject({
      thread: { id: threadId, projectId: null },
    });
  });

  it('本机新独立会话各有目录，重新查询时仍使用会话创建时的目录', async () => {
    const bridge = new MockBridgeImpl(() => {});
    const prepare = (params: Record<string, unknown>) =>
      bridge.callV2<{ cwd: string }>('ext/executionEnvironment/prepare', params);
    const create = async () => {
      const { cwd } = await prepare({ type: 'localStandalone' });
      const { thread } = await bridge.callV2<AppServerThreadStartResponse>('thread/start', {
        cwd,
        environments: [{ environmentId: 'local', cwd, runtimeWorkspaceRoots: [cwd] }],
      });
      expect(thread).toMatchObject({ cwd, projectId: null });
      return thread;
    };
    const first = await create();
    const second = await create();
    expect(first.cwd).toContain('/files/chat-workspaces/');
    expect(first.cwd).not.toBe(second.cwd);
    await expect(prepare({ type: 'localThread', threadId: first.id })).resolves.toEqual({
      type: 'ready',
      environmentId: 'local',
      cwd: first.cwd,
      runtimeWorkspaceRoots: [first.cwd],
    });
  });

  it('已有会话保留已删除目录以发送，只有显式浏览时返回目录错误', async () => {
    const bridge = new MockBridgeImpl(() => {});
    const cwd = '/mock/deleted-workspace';
    const { thread } = await bridge.callV2<AppServerThreadStartResponse>('thread/start', {
      cwd,
      environments: [{ environmentId: 'local', cwd, runtimeWorkspaceRoots: [cwd] }],
    });
    const prepare = (params: Record<string, unknown>) =>
      bridge.callV2('ext/executionEnvironment/prepare', params);
    await expect(prepare({ type: 'localThread', threadId: thread.id })).resolves.toEqual({
      type: 'ready',
      environmentId: 'local',
      cwd,
      runtimeWorkspaceRoots: [cwd],
    });
    await expect(
      prepare({ type: 'local', workspace: { type: 'browse', path: cwd } }),
    ).resolves.toMatchObject({ type: 'directoryUnavailable', path: cwd });
  });

  it('首次加载固定会话时返回 fixture 中的真实消息轮次', async () => {
    const notifications: Array<{
      method: string;
      params: Record<string, unknown>;
    }> = [];
    const bridge = new MockBridgeImpl(
      () => {},
      (method, params) => notifications.push({ method, params }),
    );
    const fixedTurns = bridge.getState().sessions['mock-thread-id'].turns;

    const response = await bridge.callV2<AppServerThreadTurnsListResponse>('thread/turns/list', {
      threadId: 'mock-thread-id',
      cursor: null,
      limit: null,
      sortDirection: 'desc',
      itemsView: 'full',
    });

    expect(response.data).toEqual([...fixedTurns].reverse());
    expect(response.nextCursor).toBe(
      JSON.stringify({ turnId: 'mock-history-page-0', includeAnchor: false }),
    );
    expect(notifications.map(({ method }) => method)).not.toContain('turn/plan/updated');
    expect(notifications.some(({ method }) => method.startsWith('hook/'))).toBe(false);
    expect(notifications).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          method: 'thread/tokenUsage/updated',
          params: expect.objectContaining({ threadId: 'mock-thread-id' }),
        }),
        expect.objectContaining({
          method: 'mcpServer/startupStatus/updated',
          params: expect.objectContaining({
            threadId: 'mock-thread-id',
            name: 'filesystem',
            status: 'ready',
          }),
        }),
      ]),
    );
  });

  it('更新并调整排队消息顺序', async () => {
    const bridge = new MockBridgeImpl(() => {});
    const threadId = bridge.getState().view.activeSessionId!;
    const add = (text: string) =>
      bridge.callV2<AppServerThreadQueueAddResponse>('thread/queue/add', {
        threadId,
        clientUserMessageId: crypto.randomUUID(),
        input: [{ type: 'text', text, text_elements: [] }],
      });
    const first = await add('第一条');
    const second = await add('第二条');

    await bridge.callV2('thread/queue/reorder', {
      threadId,
      queuedSubmissionIds: [second.queuedSubmission.id, first.queuedSubmission.id],
    });
    const reordered = await bridge.callV2<AppServerThreadQueueListResponse>(
      'thread/queue/list',
      { threadId },
    );
    expect(reordered.data.map((entry) => entry.id)).toEqual([
      second.queuedSubmission.id,
      first.queuedSubmission.id,
    ]);

    const updated = await bridge.callV2<AppServerThreadQueueUpdateResponse>(
      'thread/queue/update',
      {
        threadId,
        queuedSubmissionId: second.queuedSubmission.id,
        input: [{ type: 'text', text: '已修改', text_elements: [] }],
      },
    );
    expect(updated.queuedSubmission.input).toEqual([
      expect.objectContaining({ type: 'text', text: '已修改' }),
    ]);
  });
});
