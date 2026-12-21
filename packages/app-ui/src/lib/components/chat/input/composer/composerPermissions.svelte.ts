import { onDestroy } from 'svelte';
import {
  DEFAULT_NEW_CONVERSATION_PERMISSION,
  type ConversationPermissionMode,
  type EffectiveConversationPermission,
} from '@ririv/codex-api-adapter';
import { safeErrorKind } from '@ririv/shared-kit';
import type { BridgeClient } from '$lib/appServer';
import * as m from '$lib/paraglide/messages.js';
import { dialogStore } from '$lib/stores/dialogStore.svelte';
import { sharedMessageStore } from '$lib/stores/sharedMessageStore.svelte';

export type ComposerPermissionAvailability =
  | { type: 'editable' }
  | { type: 'blocked'; reason: 'queue' | 'busy' };

export type ComposerPermissionState =
  | { type: 'draft'; selection: ConversationPermissionMode }
  | { type: 'thread'; selection: 'unreported' | EffectiveConversationPermission };

/** 管理草稿权限和已建会话的权限确认，不持有菜单或编辑器状态。 */
export function createComposerPermissions(
  bridge: Pick<BridgeClient, 'selectedExecutionEnvironment' | 'setThreadPermissionMode'>,
  target: {
    threadId: () => string | null;
    documentKey: () => string;
    permissionMode: () => EffectiveConversationPermission | undefined;
    availability: () => ComposerPermissionAvailability;
  },
) {
  let mounted = true;
  onDestroy(() => {
    mounted = false;
  });
  let saving = $state(false);
  let draft = $state<{ key: string; mode: ConversationPermissionMode } | null>(null);

  function targetKey() {
    const document = target.documentKey();
    if (target.threadId() !== null) return document;
    const environment = bridge.selectedExecutionEnvironment({ type: 'nextThread' });
    return JSON.stringify([document, environment?.environmentId ?? null]);
  }

  // 草稿显示即将提交的权限；已建会话只显示后端报告的权限。
  const state = $derived<ComposerPermissionState>(
    target.threadId() === null
      ? { type: 'draft', selection: draft?.key === targetKey() ? draft.mode : DEFAULT_NEW_CONVERSATION_PERMISSION }
      : { type: 'thread', selection: target.permissionMode() ?? 'unreported' },
  );
  const availability = $derived<ComposerPermissionAvailability>(
    saving ? { type: 'blocked', reason: 'busy' } : target.availability(),
  );
  const canChange = $derived(availability.type === 'editable');

  function choose(next: ConversationPermissionMode, closeMenu: () => void) {
    if (!canChange || state.selection === next) return;
    const key = targetKey();
    const threadId = target.threadId();
    closeMenu();
    const apply = async () => {
      // 确认时核对原会话和环境，不能把完全访问应用到后来选中的目标。
      if (!mounted || !canChange || key !== targetKey()) return;
      if (threadId === null) {
        draft = { key, mode: next };
        return;
      }
      saving = true;
      try {
        await bridge.setThreadPermissionMode(threadId, next);
      } catch (error) {
        console.error('切换会话权限失败', safeErrorKind(error));
        sharedMessageStore.error(m.input_permission_save_failed());
      } finally {
        saving = false;
      }
    };
    if (next === 'fullAccess') {
      dialogStore.confirm({
        title: m.input_permission_full_access(),
        message: m.input_permission_full_access_warning(),
        confirmText: m.input_permission_full_access(),
        intent: 'danger',
        headingIcon: 'warning',
        onConfirm: () => {
          void apply();
        },
      });
    } else {
      void apply();
    }
  }

  return {
    choose,
    get state() {
      return state;
    },
    get draftMode() {
      return state.type === 'draft' ? state.selection : undefined;
    },
    get availability() {
      return availability;
    },
    get saving() {
      return saving;
    },
    get buttonLabel() {
      switch (state.selection) {
        case 'requestApproval':
          return m.input_permission_request();
        case 'fullAccess':
          return m.input_permission_full_access();
        case 'custom':
          return m.input_permission_custom_label();
        case 'unreported':
          return m.input_permission_unknown();
      }
    },
  };
}
