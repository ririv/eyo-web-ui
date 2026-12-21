import { BuildFeature, isFeatureEnabled, type EnabledFeatures } from '$lib/developmentFeatures';

export type AgentViewportPanel = 'icon' | 'composer' | 'currentTurn';
/** 卡片停靠在底部时的形态：底部栏或半屏。 */
export type AgentViewportDockPanel = Exclude<AgentViewportPanel, 'icon'>;

export type AgentViewportSurface =
  | {
      type: 'browser';
      title: string;
      url: string;
      canGoBack: boolean;
      canGoForward: boolean;
      loading: boolean;
    }
  | { type: 'wayland'; title: string }
  | { type: 'vnc'; title: string }
  | { type: 'android'; title: string };

export type AgentViewportPresentation =
  | { type: 'full' }
  | {
      type: 'minimized';
      threadId: string;
      task: Pick<AgentViewportSurface, 'type' | 'title'>;
      rearTaskType: AgentViewportSurface['type'] | null;
    }
  | { type: 'windowed'; threadId: string; panel: AgentViewportPanel; surface: AgentViewportSurface }
  | {
      type: 'workspace';
      threadId: string;
      panel: AgentViewportPanel;
      surface: AgentViewportSurface;
    };

/** 副屏底部卡片最近一次处于某个停靠形态时的实际位置，连同当时的视口尺寸一起记录。 */
export type AgentViewportDockRect = {
  box: { left: number; top: number; width: number; height: number };
  viewport: { width: number; height: number };
};

export type AgentViewportHostState =
  | { type: 'unavailable' }
  | { type: 'available'; presentation: AgentViewportPresentation };

function requireThreadId(value: unknown): string {
  if (typeof value !== 'string' || value.length === 0) {
    throw new Error('host/agentViewport 的 threadId 必须是非空字符串');
  }
  return value;
}

function requireString(value: unknown, field: string): string {
  if (typeof value !== 'string' || value.length === 0) {
    throw new Error(`host/agentViewport 的 ${field} 必须是非空字符串`);
  }
  return value;
}

function requireBoolean(value: unknown, field: string): boolean {
  if (typeof value !== 'boolean') {
    throw new Error(`host/agentViewport 的 ${field} 必须是布尔值`);
  }
  return value;
}

function parseSurfaceType(
  type: unknown,
  field: string,
  vncEnabled: boolean,
): AgentViewportSurface['type'] {
  switch (type) {
    case 'vnc':
      if (!vncEnabled) throw new Error('当前构建未启用 VNC，无法接收 VNC 副屏状态');
      return type;
    case 'browser':
    case 'wayland':
    case 'android':
      return type;
    default:
      throw new Error(`host/agentViewport 的 ${field} 无效`);
  }
}

function parseSurface(value: unknown, vncEnabled: boolean): AgentViewportSurface {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error('host/agentViewport 的 surface 必须是对象');
  }
  const surface = value as Record<string, unknown>;
  const type = parseSurfaceType(surface.type, 'surface.type', vncEnabled);
  const title = requireString(surface.title, 'surface.title');
  if (type === 'browser') {
    return {
      type,
      title,
      url: requireString(surface.url, 'surface.url'),
      canGoBack: requireBoolean(surface.canGoBack, 'surface.canGoBack'),
      canGoForward: requireBoolean(surface.canGoForward, 'surface.canGoForward'),
      loading: requireBoolean(surface.loading, 'surface.loading'),
    };
  }
  return { type, title };
}

/** 将 Android 宿主通知解析为前端唯一的 Agent 视口状态。 */
export function parseAgentViewportPresentation(
  params: Record<string, unknown>,
  features?: EnabledFeatures,
): AgentViewportPresentation {
  const vncEnabled = isFeatureEnabled(BuildFeature.Vnc, features);
  switch (params.mode) {
    case 'full':
      if (params.threadId !== null) {
        throw new Error('full 模式的 threadId 必须为 null');
      }
      return { type: 'full' };
    case 'minimized': {
      const { task, rearTaskType } = params;
      if (!task || typeof task !== 'object' || Array.isArray(task))
        throw new Error('收起副屏的 task 无效');
      const { type, title } = task as Record<string, unknown>;
      return {
        type: 'minimized', threadId: requireThreadId(params.threadId),
        task: {
          type: parseSurfaceType(type, 'task.type', vncEnabled),
          title: requireString(title, 'task.title'),
        },
        rearTaskType: rearTaskType === null ? null : parseSurfaceType(rearTaskType, 'rearTaskType', vncEnabled),
      };
    }
    case 'windowed': {
      const panel = params.panel;
      if (panel !== 'icon' && panel !== 'composer' && panel !== 'currentTurn')
        throw new Error('小窗副屏的 panel 无效');
      return { type: 'windowed', threadId: requireThreadId(params.threadId), panel, surface: parseSurface(params.surface, vncEnabled) };
    }
    case 'icon':
    case 'composer':
    case 'currentTurn':
      return {
        type: 'workspace',
        threadId: requireThreadId(params.threadId),
        panel: params.mode,
        surface: parseSurface(params.surface, vncEnabled),
      };
    default:
      throw new Error('host/agentViewport 的 mode 无效');
  }
}

export class AgentViewportStore {
  state: AgentViewportHostState = $state({ type: 'unavailable' });
  private dockRects = new Map<
    string,
    Partial<Record<AgentViewportDockPanel, AgentViewportDockRect>>
  >();

  applyHostNotification(params: Record<string, unknown>) {
    const presentation = parseAgentViewportPresentation(params);
    if (!Array.isArray(params.workspaceThreadIds))
      throw new Error('host/agentViewport 必须提供 workspaceThreadIds');
    const threadIds = new Set(params.workspaceThreadIds.map(requireThreadId));
    if (presentation.type !== 'full' && !threadIds.has(presentation.threadId)) {
      throw new Error('当前副屏必须存在于 workspaceThreadIds');
    }
    for (const id of this.dockRects.keys()) {
      if (!threadIds.has(id)) this.removeThread(id);
    }
    this.state = {
      type: 'available',
      presentation,
    };
  }

  removeThread(threadId: string) {
    this.dockRects.delete(threadId);
  }

  setDockRect(threadId: string, panel: AgentViewportDockPanel, rect: AgentViewportDockRect) {
    this.dockRects.set(threadId, { ...this.dockRects.get(threadId), [panel]: rect });
  }

  dockRectsFor(threadId: string): Partial<Record<AgentViewportDockPanel, AgentViewportDockRect>> {
    return this.dockRects.get(threadId) ?? {};
  }

}

export const agentViewport = new AgentViewportStore();
