import { SvelteMap } from 'svelte/reactivity';
import type { AppServerThreadItem, AppServerTurn, AppServerUserInput } from '@ririv/codex-api';
import type { SessionStatePayload } from '$lib/types';

type UserItem = Extract<AppServerThreadItem, { type: 'userMessage' }>;
export type SteeredMessage = { turnId: string; item: UserItem & { clientId: string } };

export function hasSteeredMessage(turn: AppServerTurn, clientId: string) {
  return turn.items.some((item) => item.type === 'userMessage' && item.clientId === clientId);
}

/** Acknowledged steer messages augment the transcript without modifying server history. */
export function createSteeringMessages() {
  const byThread = new SvelteMap<string, SteeredMessage[]>();
  const empty: readonly SteeredMessage[] = [];

  return {
    accept(threadId: string, turnId: string, clientId: string, content: AppServerUserInput[]) {
      const previous = byThread.get(threadId) ?? empty;
      if (previous.some(({ item }) => item.clientId === clientId)) return;
      byThread.set(threadId, [
        ...previous,
        { turnId, item: { type: 'userMessage', id: clientId, clientId, content } },
      ]);
    },
    forThread(threadId: string): readonly SteeredMessage[] {
      return byThread.get(threadId) ?? empty;
    },
    reconcile(session: SessionStatePayload) {
      const threadId = session.sessionItem.threadId;
      const previous = byThread.get(threadId);
      if (!previous) return;
      const next = previous.filter(({ turnId, item }) => {
        const turn = session.turns.find((entry) => entry.id === turnId);
        return !turn || !hasSteeredMessage(turn, item.clientId);
      });
      if (next.length === previous.length) return;
      if (next.length === 0) byThread.delete(threadId);
      else byThread.set(threadId, next);
    },
  };
}
