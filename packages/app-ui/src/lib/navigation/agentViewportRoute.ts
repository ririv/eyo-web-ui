import { formatAppRoute, parseAppRoute, type AppRoute } from './appRoute';
import type { AgentViewportHostState } from '../viewport/agentViewport.svelte';

type ViewportRoute = Extract<AppRoute, { type: 'agentViewport' }>;

/** URL 保存恢复意图；实际图形会话及面板仍以宿主通知为准。 */
export function connectAgentViewportRoute(ports: {
  readHash: () => string;
  listen: (listener: () => void) => () => void;
  readHost: () => AgentViewportHostState;
  navigate: (route: ViewportRoute, replace: boolean) => void;
  returnToChat: () => void;
  loadThread: (threadId: string) => Promise<unknown>;
  resume: (route: ViewportRoute) => Promise<unknown>;
  shrink: (threadId: string) => Promise<unknown>;
  onError: (error: unknown) => void;
}) {
  let disposed = false;
  let pending = 0;
  let revision = 0;
  let queue = Promise.resolve();
  let outcome: 'ready' | 'failed' = 'ready';

  function publish() {
    if (disposed || pending > 0 || outcome === 'failed') return;
    const host = ports.readHost();
    if (host.type !== 'available') return;
    const route = parseAppRoute(ports.readHash());
    if (host.presentation.type === 'workspace') {
      const next: ViewportRoute = {
        type: 'agentViewport',
        threadId: host.presentation.threadId,
        panel: host.presentation.panel,
      };
      if (formatAppRoute(next) !== ports.readHash())
        ports.navigate(next, route.type === 'agentViewport');
    } else if (route.type === 'agentViewport') ports.returnToChat();
  }

  function restore(initial = false) {
    const route = parseAppRoute(ports.readHash());
    const request = ++revision;
    outcome = 'ready';
    pending += 1;
    queue = queue
      .then(async () => {
        if (disposed || request !== revision) return;
        const host = ports.readHost();
        if (route.type === 'agentViewport') {
          if (
            host.type === 'available' &&
            host.presentation.type === 'workspace' &&
            host.presentation.threadId === route.threadId &&
            host.presentation.panel === route.panel
          )
            return;
          await ports.loadThread(route.threadId);
          if (disposed || request !== revision) return;
          await ports.resume(route);
        } else if (
          !initial &&
          host.type === 'available' &&
          host.presentation.type === 'workspace'
        ) {
          await ports.shrink(host.presentation.threadId);
        }
      })
      .catch((error) => {
        if (!disposed && request === revision) {
          outcome = 'failed';
          ports.onError(error);
        }
      })
      .finally(() => {
        pending -= 1;
      });
    return queue;
  }

  const unlisten = ports.listen(() => {
    void restore();
  });
  const ready = restore(true);
  return {
    ready,
    publish,
    destroy() {
      disposed = true;
      revision += 1;
      unlisten();
    },
  };
}
