export type TaskPillKind = 'plan' | 'subagents' | 'terminals';

export type TaskPillPaint = Readonly<{
  foreground: string;
  fill: string;
  activeFill: string;
  badgeFill?: string;
}>;

export type TaskTrackPaint = Readonly<Partial<Record<TaskPillKind, TaskPillPaint>>>;

/** 每次挂载轨道或切换会话时创建独立的配色实例，不向插件传递会话内容或 ID。 */
export type TaskTrackAppearance = () => (
  kinds: readonly TaskPillKind[],
  scheme: 'light' | 'dark',
) => TaskTrackPaint;
