import {
  createAgentViewportFullMockNotification,
  createAgentViewportMockNotification,
  createAgentViewportWindowMockNotification,
  createAgentViewportMinimizedMockNotification,
  agentViewportMockSnapshot,
  agentViewportMockSurface,
  agentViewportAndroidMockSnapshot,
} from '../../../viewport/agentViewportMock';
import type { AgentViewportPanel, AgentViewportSurface } from '../../../viewport/agentViewport.svelte';
import { mockRpcRoutes, mockStringParam, type MockNotify } from '../rpc';

export class MockWorkspace {
  private viewportActionMode: 'normal' | 'failNext' = 'normal';

  private viewportThreads = new Map<
    string,
    {
      panel: AgentViewportPanel;
      surface: AgentViewportSurface;
      layout: 'fullscreen' | 'windowed' | 'minimized';
    }
  >();

  private checkViewportAction() {
    if (this.viewportActionMode === 'failNext') {
      this.viewportActionMode = 'normal';
      throw new Error('Mock workspace action failed');
    }
  }

  constructor(private readonly notifyV2Listeners: MockNotify) {}

  readonly rpc = mockRpcRoutes([
    [
      'i-platform/workspace/input-regions/set',
      () => {
        return null;
      },
    ],
    [
      'i-mock/workspace/failNext',
      () => {
        this.viewportActionMode = 'failNext';
        return null;
      },
    ],
    [
      'i-platform/workspace/thread/remove',
      (params) => {
        this.viewportThreads.delete(mockStringParam(params, 'threadId'));
        this.notifyV2Listeners(
          'host/agentViewport',
          createAgentViewportFullMockNotification([...this.viewportThreads.keys()]),
        );
        return null;
      },
    ],
    [
      'i-platform/workspace/thread/select',
      (params) => {
        const threadId = params?.threadId;
        if (threadId !== null && typeof threadId !== 'string')
          throw new Error('副屏 Mock 的 threadId 无效');
        const workspace = threadId === null ? undefined : this.viewportThreads.get(threadId);
        const ids = [...this.viewportThreads.keys()];
        if (!workspace || threadId === null) {
          this.notifyV2Listeners(
            'host/agentViewport',
            createAgentViewportFullMockNotification(ids),
          );
        } else {
          const { panel, surface, layout } = workspace;
          this.notifyV2Listeners(
            'host/agentViewport',
            layout === 'minimized'
              ? createAgentViewportMinimizedMockNotification(threadId, ids, surface)
              : layout === 'windowed'
                ? createAgentViewportWindowMockNotification(threadId, panel, ids, surface)
                : createAgentViewportMockNotification(threadId, panel, ids, surface),
          );
        }
        return null;
      },
    ],
    [
      'i-platform/workspace/layout/set',
      (params) => {
        this.checkViewportAction();
        const threadId = mockStringParam(params, 'threadId');
        const workspace = this.viewportThreads.get(threadId);
        if (params?.layout === 'windowed') {
          if (!workspace) throw new Error('副屏 Mock 尚未打开');
          workspace.layout = 'windowed';
          this.notifyV2Listeners(
            'host/agentViewport',
            createAgentViewportWindowMockNotification(
              threadId,
              workspace.panel,
              [...this.viewportThreads.keys()],
              workspace.surface,
            ),
          );
        } else if (params?.layout === 'minimized') {
          if (!workspace) throw new Error('副屏 Mock 尚未打开');
          workspace.layout = 'minimized';
          this.notifyV2Listeners(
            'host/agentViewport',
            createAgentViewportMinimizedMockNotification(
              threadId,
              [...this.viewportThreads.keys()],
              workspace.surface,
            ),
          );
        } else if (params?.layout === 'fullscreen') {
          const panel = params.panel;
          if (panel !== 'icon' && panel !== 'composer' && panel !== 'currentTurn')
            throw new Error('副屏 Mock 的 panel 无效');
          const surface = workspace?.surface ?? agentViewportMockSurface;
          this.viewportThreads.set(threadId, { panel, surface, layout: 'fullscreen' });
          this.notifyV2Listeners(
            'host/agentViewport',
            createAgentViewportMockNotification(
              threadId,
              panel,
              [...this.viewportThreads.keys()],
              surface,
            ),
          );
        } else throw new Error('副屏 Mock 的 layout 无效');
        return null;
      },
    ],
    [
      ['i-mock/workspace/android', 'i-platform/workspace/panel/set'],
      (params, method) => {
        this.checkViewportAction();
        const threadId = mockStringParam(params, 'threadId');
        if (!threadId) throw new Error('副屏 Mock 的 threadId 必须是非空字符串');
        const panel = params?.panel;
        if (panel !== 'icon' && panel !== 'composer' && panel !== 'currentTurn') {
          throw new Error('副屏 Mock 的 panel 无效');
        }
        const surface =
          method === 'i-mock/workspace/android'
            ? { type: 'android' as const, title: 'Android App' }
            : (this.viewportThreads.get(threadId)?.surface ?? agentViewportMockSurface);
        this.viewportThreads.set(threadId, { panel, surface, layout: 'fullscreen' });
        this.notifyV2Listeners(
          'host/agentViewport',
          createAgentViewportMockNotification(
            threadId,
            panel,
            [...this.viewportThreads.keys()],
            surface,
          ),
        );
        return null;
      },
    ],
    [
      'i-platform/workspace/viewport/snapshot',
      (params) => {
        return {
          dataUrl:
            this.viewportThreads.get(mockStringParam(params, 'threadId'))?.surface.type ===
            'android'
              ? agentViewportAndroidMockSnapshot
              : agentViewportMockSnapshot,
        };
      },
    ],
    [
      'i-platform/workspace/browser/command',
      () => {
        return null;
      },
    ],
  ]);
}
