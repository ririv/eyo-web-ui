import type { BackgroundTask } from '@ririv/agent-ui';
import type { SessionStatePayload } from '$lib/types';

export type BackgroundTerminalSource = Pick<SessionStatePayload, 'activeBackgroundTasks' | 'turns'>;

/** 后台终端列表只含进程元数据；输出复用命令执行 item，避免再维护一份流。 */
export function backgroundTasksWithOutput(session: BackgroundTerminalSource): BackgroundTask[] {
  const pending = new Set(
    session.activeBackgroundTasks.map((task) => task.itemId).filter((id): id is string => !!id),
  );
  const outputByItemId = new Map<string, string | null>();
  for (let turnIndex = session.turns.length - 1; turnIndex >= 0 && pending.size > 0; turnIndex--) {
    const items = session.turns[turnIndex].items;
    for (let itemIndex = items.length - 1; itemIndex >= 0 && pending.size > 0; itemIndex--) {
      const item = items[itemIndex];
      if (item.type !== 'commandExecution' || !pending.has(item.id)) continue;
      outputByItemId.set(item.id, item.aggregatedOutput);
      pending.delete(item.id);
    }
  }
  return session.activeBackgroundTasks.map((task) => ({
    ...task,
    output: task.itemId ? (outputByItemId.get(task.itemId) ?? task.output ?? null) : task.output,
  }));
}
