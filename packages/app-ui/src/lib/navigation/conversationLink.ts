import { parseAppRoute } from './appRoute';

type LinkOutcome = 'none' | 'opened' | 'failed' | 'superseded';

/** Resolve a conversation URL through the current session service, without sharing content. */
export function connectConversationLinks(ports: {
  readHash: () => string;
  listen: (listener: () => void) => () => void;
  open: (threadId: string) => Promise<void>;
  onError: (threadId: string, error: unknown, initial: boolean) => void;
}) {
  let revision = 0;
  let lastHash: string | undefined;

  async function sync(initial = false): Promise<LinkOutcome> {
    const hash = ports.readHash();
    if (lastHash === hash) return 'none';
    lastHash = hash;
    const current = ++revision;
    const route = parseAppRoute(hash);
    if (route.type !== 'conversation') return 'none';
    try {
      await ports.open(route.threadId);
      return current === revision && hash === ports.readHash() ? 'opened' : 'superseded';
    } catch (error) {
      if (current !== revision || hash !== ports.readHash()) return 'superseded';
      ports.onError(route.threadId, error, initial);
      return 'failed';
    }
  }

  const unlisten = ports.listen(() => void sync());
  return {
    ready: sync(true),
    destroy() {
      revision++;
      unlisten();
    },
  };
}
