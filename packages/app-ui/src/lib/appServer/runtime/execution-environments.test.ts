import { describe, expect, it } from 'vitest';
import { createExecutionEnvironmentSelections } from './execution-environments.svelte';
import { createVolatileExecutionEnvironmentSelectionRepository } from '$lib/executionProviders/executionEnvironmentSelectionRepository';

const remote = {
  environmentId: 'ssh:mac',
  displayName: '开发机',
  reconnect: { type: 'manual' as const },
};

function createSelections() {
  return createExecutionEnvironmentSelections(
    createVolatileExecutionEnvironmentSelectionRepository(),
  );
}

describe('执行环境选择', () => {
  it('线程选择不会影响其他线程', () => {
    const selections = createSelections();

    selections.select({ type: 'thread', threadId: 'thread-a' }, remote);

    expect(selections.forThread('thread-a')).toEqual(remote);
    expect(selections.forThread('thread-b')).toBeNull();
  });

  it('下一线程选择绑定后仍保留，作为之后新会话的默认环境', () => {
    const selections = createSelections();
    selections.select({ type: 'nextThread' }, remote);

    selections.bindNextThread('thread-new', remote);

    expect(selections.forThread('thread-new')).toEqual(remote);
    expect(selections.forNextThread()).toEqual(remote);
  });

  it('绑定旧快照不会清除较新的下一线程选择', () => {
    const selections = createSelections();
    const newer = { ...remote, environmentId: 'ssh:newer' };
    selections.select({ type: 'nextThread' }, remote);
    selections.select({ type: 'nextThread' }, newer);

    selections.bindNextThread('thread-old', remote);

    expect(selections.forThread('thread-old')).toEqual(remote);
    expect(selections.forNextThread()).toEqual(newer);
  });

  it('显式选择本机时清除目标位置的远端环境', () => {
    const selections = createSelections();
    selections.select({ type: 'nextThread' }, remote);
    selections.select({ type: 'thread', threadId: 'thread-a' }, remote);

    selections.clear({ type: 'nextThread' });
    selections.clear({ type: 'thread', threadId: 'thread-a' });

    expect(selections.selected({ type: 'nextThread' })).toBeNull();
    expect(selections.selected({ type: 'thread', threadId: 'thread-a' })).toBeNull();
  });

  it('只保存选择意图，丢弃调用方带来的连接期字段', () => {
    const selections = createSelections();

    // 调用方常常直接把运行时 binding 传进来。cwd 只对那一次连接有效，
    // 存下来会让人误以为不必重新连接就能拿到工作目录。
    const binding = {
      ...remote,
      cwd: '/Users/demo/project',
      runtimeWorkspaceRoots: ['/Users/demo/project'],
    };
    selections.select({ type: 'nextThread' }, binding);

    expect(selections.forNextThread()).toEqual(remote);
  });

  it('重新创建状态对象后仍恢复线程绑定', () => {
    const repository = createVolatileExecutionEnvironmentSelectionRepository();
    const first = createExecutionEnvironmentSelections(repository);
    first.select({ type: 'thread', threadId: 'thread-a' }, remote);

    const restored = createExecutionEnvironmentSelections(repository);

    expect(restored.forThread('thread-a')).toEqual(remote);
  });

  it('清理旧草稿中的同机执行器选择，不改已创建线程的目录归属', () => {
    const repository = createVolatileExecutionEnvironmentSelectionRepository();
    const termux = {
      environmentId: 'local:termux',
      displayName: 'Termux',
      reconnect: { type: 'platformProvider', providerId: 'local:termux' },
    } as const;
    repository.write({
      nextThread: termux,
      threads: { 'thread-a': { type: 'applied', selection: termux } },
    });
    const restored = createExecutionEnvironmentSelections(repository);
    expect(restored.forNextThread()).toBeNull();
    expect(restored.forThread('thread-a')).toEqual(termux);
  });
});

it('重启后保留切回本机的待应用状态', () => {
  const repository = createVolatileExecutionEnvironmentSelectionRepository();
  const first = createExecutionEnvironmentSelections(repository);
  first.select({ type: 'thread', threadId: 't' }, remote);
  first.applied('t', remote);
  first.clear({ type: 'thread', threadId: 't' });
  const restored = createExecutionEnvironmentSelections(repository);
  expect(restored.threadState('t')).toEqual({ type: 'pending', selection: null });
  restored.applied('t', null);
  expect(restored.threadState('t')).toEqual({ type: 'applied', selection: null });
});
