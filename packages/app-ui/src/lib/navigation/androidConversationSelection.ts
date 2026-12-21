import type { DisplayedConversation, FloatingConversation } from '$lib/bridge/phoneFloating.svelte';

function threadId(snapshot: DisplayedConversation) {
  return snapshot.conversation.type === 'thread' ? snapshot.conversation.threadId : null;
}

/** Android 是选中项的来源，Web 仍用原有导航与历史加载流程呈现。 */
export function createAndroidConversationSelection(options: {
  select: (conversation: FloatingConversation) => Promise<DisplayedConversation>;
  apply: (threadId: string | null, show: boolean) => void;
  onError: (error: unknown) => void;
}) {
  let latest: DisplayedConversation | undefined;
  let started = false;
  let disposed = false;
  let pending = 0;
  let writes = Promise.resolve();

  function remember(snapshot: DisplayedConversation) {
    if (latest && snapshot.revision <= latest.revision) return false;
    latest = snapshot;
    return true;
  }

  return {
    initialize(snapshot: DisplayedConversation) {
      remember(snapshot);
      started = true;
      return threadId(latest!);
    },
    receive(snapshot: DisplayedConversation, show = false) {
      if (disposed) return;
      const updated = remember(snapshot);
      if (started && pending === 0 && (updated || show) && latest) {
        options.apply(threadId(latest), show);
      }
    },
    publish(conversation: FloatingConversation) {
      if (!started || disposed) return;
      pending++;
      writes = writes.then(async () => {
        if (disposed) return;
        const accepted = await options.select(conversation);
        remember(accepted);
      }).catch((error: unknown) => {
        if (!disposed) options.onError(error);
      }).finally(() => {
        if (--pending === 0 && !disposed && latest) options.apply(threadId(latest), false);
      });
      return writes;
    },
    dispose() {
      disposed = true;
    },
  };
}
