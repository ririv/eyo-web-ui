import { expect, it } from 'vitest';
import { groupProjectSessions } from './projectGrouping';

const noAppliedEnvironment = () => undefined;

it('改工作目录不换组，移除项目后不沿路径移动到父项目', () => {
  const parent = { id: 'parent', name: 'sdcard', path: '/sdcard', environmentId: null };
  const project = { id: 'folders', name: 'Folders', path: '/sdcard/Folders', environmentId: null };
  const session = {
    threadId: 'one', title: 'Thread', projectId: project.id, cwd: parent.path,
    lastModified: '', parentThreadId: null, agentNickname: null, agentRole: null, canAcceptDirectInput: true,
  };
  expect(groupProjectSessions([session], [parent, project], noAppliedEnvironment)[0]).toMatchObject({
    groups: [{ sessions: [] }, { sessions: [session] }],
  });
  expect(groupProjectSessions([session], [parent], noAppliedEnvironment)).toMatchObject([
    { groups: [{ sessions: [] }] }, { type: 'missingProject', sessions: [session] },
  ]);
});

it('无项目会话与找不到项目的会话分别展示，不按目录猜测设备或归属', () => {
  const project = { id: 'local', name: '本机项目', path: '/work', environmentId: null };
  const noProject = {
    threadId: 'one', title: '无项目', projectId: null, cwd: '/work',
    lastModified: '', parentThreadId: null, agentNickname: null, agentRole: null, canAcceptDirectInput: true,
  };
  const unavailable = { ...noProject, threadId: 'two', projectId: 'removed' };

  expect(groupProjectSessions([noProject, unavailable], [project], noAppliedEnvironment)).toMatchObject([
    { type: 'machine', groups: [{ sessions: [] }] },
    { type: 'unassigned', sessions: [noProject] },
    { type: 'missingProject', sessions: [unavailable] },
  ]);
});

it('同机执行器归到本机，不把未知或明确未绑定的会话归到本机', () => {
  const base = {
    title: '项目外任务', projectId: null, cwd: '/same',
    lastModified: '', parentThreadId: null, agentNickname: null, agentRole: null, canAcceptDirectInput: true,
  };
  const local = { ...base, threadId: 'local-chat', primaryEnvironmentId: 'local' };
  const ssh = { ...base, threadId: 'ssh-chat', primaryEnvironmentId: 'ssh:server' };
  const saved = { ...base, threadId: 'termux-chat' };
  const runtime = { ...base, threadId: 'runtime-chat', primaryEnvironmentId: 'local:runtime:demo' };
  const unknown = { ...base, threadId: 'unknown-chat' };
  const unbound = { ...base, threadId: 'unbound-chat', primaryEnvironmentId: null };
  const applied = (id: string) =>
    id === saved.threadId ? 'android:termux' : id === unbound.threadId ? 'local' : undefined;
  expect(groupProjectSessions([local, ssh, saved, runtime, unknown, unbound], [], applied)).toMatchObject([
    { type: 'machine', environmentId: null, groups: [{ type: 'unassigned', sessions: [local, saved, runtime] }] },
    { type: 'machine', environmentId: 'ssh:server', groups: [{ type: 'unassigned', sessions: [ssh] }] },
    { type: 'unassigned', sessions: [unknown, unbound] },
  ]);
});
