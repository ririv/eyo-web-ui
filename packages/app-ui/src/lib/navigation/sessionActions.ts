import { Archive, GitFork, Link, Pencil, PinOff, Trash2 } from '@lucide/svelte';
import { SvelteMap } from 'svelte/reactivity';
import { safeErrorKind, writeClipboardText } from '@ririv/shared-kit';
import type { ActionMenuItem } from '@ririv/shared-kit-svelte';
import type { BridgeClient } from '$lib/appServer';
import * as m from '$lib/paraglide/messages.js';
import { dialogStore } from '$lib/stores/dialogStore.svelte';
import { sharedMessageStore } from '$lib/stores/sharedMessageStore.svelte';
import type { SessionListItem } from '$lib/types';
import PinnedIcon from '$lib/components/sidebar/PinnedIcon.svelte';
import { formatConversationDeepLink } from './conversationDeepLink';

export type SessionActionProgress = 'fork' | 'delete';
const pendingByClient = new WeakMap<object, SvelteMap<string, SessionActionProgress>>();

function pendingActions(client: object) {
  let pending = pendingByClient.get(client);
  if (!pending) {
    pending = new SvelteMap();
    pendingByClient.set(client, pending);
  }
  return pending;
}

export function pendingSessionAction(client: object, threadId: string): SessionActionProgress | undefined {
  return pendingActions(client).get(threadId);
}

export function sessionActionItems(
  bridge: Pick<
    BridgeClient,
    'navigation' | 'threadFork' | 'threadSetName' | 'threadSetPinned' | 'threadArchive' | 'deleteSession'
  >,
  { threadId, title, pinned = false }: Pick<SessionListItem, 'threadId' | 'title' | 'pinned'>,
): ActionMenuItem[] {
  const pending = pendingActions(bridge);
  function report(failure: string, error: unknown) {
    console.error(failure, safeErrorKind(error));
    sharedMessageStore.error(failure);
  }
  function run(action: Promise<unknown>, failure: string) {
    void action.catch((error) => report(failure, error));
  }

  async function runTracked(kind: SessionActionProgress, failure: string, action: () => Promise<unknown>) {
    if (pending.has(threadId)) return;
    pending.set(threadId, kind);
    try {
      await action();
    } catch (error) {
      report(failure, error);
    } finally {
      pending.delete(threadId);
    }
  }

  // 关闭菜单或切换会话后，操作与确认框仍指向打开菜单时的会话。
  const isPending = pending.has(threadId);
  return [
    {
      id: 'fork',
      label: m.chat_header_fork_session(),
      icon: GitFork,
      disabled: isPending,
      onSelect: () => void runTracked('fork', m.session_action_failed(), async () => {
        const selection = bridge.navigation.begin();
        const { thread } = await bridge.threadFork({ threadId, excludeTurns: true });
        selection.select(thread.id);
      }),
    },
    {
      id: 'copy-link',
      label: m.session_copy_link(),
      icon: Link,
      onSelect: () => run(
        writeClipboardText(formatConversationDeepLink(threadId))
          .then(() => sharedMessageStore.success(m.session_link_copied())),
        m.session_link_copy_failed(),
      ),
    },
    {
      id: 'pin',
      label: pinned ? m.sidebar_unpin_session() : m.sidebar_pin_session(),
      icon: pinned ? PinOff : PinnedIcon,
      onSelect: () => run(bridge.threadSetPinned(threadId, !pinned), m.session_action_failed()),
    },
    {
      id: 'rename',
      label: m.sidebar_rename_session(),
      icon: Pencil,
      onSelect: () => dialogStore.prompt({
        title: m.sidebar_rename_session(),
        message: m.sidebar_rename_session_prompt(),
        value: title,
        confirmText: m.sidebar_rename_session(),
        onConfirm: (value) => {
          const name = value?.trim();
          if (name && name !== title) run(bridge.threadSetName(threadId, name), m.session_action_failed());
        },
      }),
    },
    {
      id: 'archive',
      label: m.sidebar_archive_session(),
      icon: Archive,
      onSelect: () => dialogStore.confirm({
        title: m.sidebar_archive_session(),
        message: m.chat_archive_session_confirm(),
        confirmText: m.sidebar_archive_session(),
        onConfirm: () => run(bridge.threadArchive(threadId), m.session_action_failed()),
      }),
    },
    {
      id: 'delete',
      label: m.sidebar_delete_session(),
      icon: Trash2,
      tone: 'danger',
      disabled: isPending,
      onSelect: () => dialogStore.confirm({
        title: m.sidebar_delete_session(),
        message: m.sidebar_delete_session_confirm({ title }),
        confirmText: m.sidebar_delete_session(),
        intent: 'danger',
        onConfirm: () => void runTracked('delete', m.session_delete_failed(), () => bridge.deleteSession(threadId)),
      }),
    },
  ];
}
