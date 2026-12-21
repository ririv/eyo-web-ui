import * as m from '$lib/paraglide/messages.js';
import type { QueuedConversationTurn } from '@ririv/codex-api-adapter';
import type { NativeComposerPresentation, NativeControl } from '$lib/bridge/nativeEditor.svelte';
import type { HistoryMessageEditMode } from '../../conversation/historyMessageEdit';
import type { QueueManagementMode } from '../../conversation/conversationQueue.svelte';
import {
  formatFileMentionLabel,
  type FileMentionOption,
  type SkillMentionOption,
} from '../mentions/mentionCandidates';

type Options = {
  nativeModel: NativeControl | null;
  nativeContext: NativeControl | null;
  openMore: () => void;
  permissionLabel: string;
  openPermissions: () => void;
  accessNotice: { label: string; action: { label: string; run: () => unknown } | null } | null;
  isPlanMode: boolean;
  togglePlanMode: () => void;
  historyMode: HistoryMessageEditMode['type'];
  onCancelHistoryMessageEdit?: () => void;
  queueManagementMode: QueueManagementMode;
  queuedConversationTurns: QueuedConversationTurn[];
  handleSelectQueuedConversationTurn: (entry: QueuedConversationTurn) => unknown;
  onReorderQueuedConversationTurns?: (ids: string[]) => void;
  onRemoveManagedQueuedConversationTurn?: () => void;
  onCancelQueueManagement?: () => void;
  skills: SkillMentionOption[];
  files: FileMentionOption[];
  fileSearchFailed: boolean;
  insertSkillMention: (skill: SkillMentionOption) => boolean;
  insertFileMention: (file: FileMentionOption) => boolean;
  isRunning: boolean;
  canContinue: boolean;
  canSend: boolean;
  hasAttachments?: boolean;
  isSubmitting: boolean;
  handleSend: (delivery?: 'queue' | 'steer') => unknown;
  handlePrimaryAction: () => unknown;
};

/** 将输入栏状态投影成原生控件，不持有编辑器或草稿。 */
export function buildComposerNativePresentation({
  nativeModel,
  nativeContext,
  openMore,
  permissionLabel,
  openPermissions,
  accessNotice,
  isPlanMode,
  togglePlanMode,
  historyMode,
  onCancelHistoryMessageEdit,
  queueManagementMode,
  queuedConversationTurns,
  handleSelectQueuedConversationTurn,
  onReorderQueuedConversationTurns,
  onRemoveManagedQueuedConversationTurn,
  onCancelQueueManagement,
  skills,
  files,
  fileSearchFailed,
  insertSkillMention,
  insertFileMention,
  isRunning,
  canContinue,
  canSend,
  hasAttachments = false,
  isSubmitting,
  handleSend,
  handlePrimaryAction,
}: Options): NativeComposerPresentation {
  const action = (
    id: string,
    label: string,
    icon: NativeControl['icon'],
    run: () => unknown,
  ): NativeControl => ({ type: 'action', id, label, icon, enabled: true, run });
  const controls: NativeControl[] = [
    {
      type: 'action',
      id: 'more',
      label: m.input_more_actions(),
      icon: 'plus',
      section: 'toolbar',
      run: openMore,
    },
    ...(nativeModel ? [nativeModel] : []),
    {
      ...action('executionPermissions', permissionLabel, undefined, openPermissions),
      section: 'toolbar',
      showLabel: true,
    },
    ...(nativeContext ? [nativeContext] : []),
  ];
  if (accessNotice) {
    controls.push({ type: 'info', id: 'modelAccess', label: accessNotice.label, section: 'top' });
    if (accessNotice.action) {
      const { label, run } = accessNotice.action;
      controls.push({
        type: 'action',
        id: 'modelAccessAction',
        label,
        run,
        section: 'top',
        showLabel: true,
      });
    }
  }
  if (isPlanMode)
    controls.push({
      ...action('disablePlan', m.input_plan_mode(), 'plan', togglePlanMode),
      section: 'toolbar',
    });
  if (historyMode === 'editing')
    controls.push({
      type: 'menu',
      id: 'history',
      label: m.chat_editing_history_message(),
      showLabel: true,
      section: 'top',
      items: [
        { type: 'info', id: 'historyHelp', label: m.chat_edit_history_effect() },
        action('cancelHistory', m.common_cancel(), 'close', () => onCancelHistoryMessageEdit?.()),
      ],
    });
  if (queueManagementMode.type === 'managing') {
    const active = queueManagementMode.queuedSubmissionId;
    controls.push({
      type: 'menu',
      id: 'queue',
      section: 'top',
      label: m.chat_queue_summary({ count: queuedConversationTurns.length }),
      showLabel: true,
      items: [
        ...queuedConversationTurns.map((entry, index): NativeControl => ({
          type: 'menu',
          id: `queue:${entry.id}`,
          label:
            entry.input
              .filter((item) => item.type === 'text')
              .map((item) => item.text)
              .join('') || m.chat_queue_attachment_message(),
          selected: entry.id === active,
          items: [
            action(`queueSelect:${entry.id}`, m.chat_queue_save_edit(), 'check', () =>
              handleSelectQueuedConversationTurn(entry),
            ),
            ...([-1, 1] as const)
              .filter(
                (delta) => index + delta >= 0 && index + delta < queuedConversationTurns.length,
              )
              .map((delta): NativeControl => ({
                type: 'action',
                id: `queueMove:${entry.id}:${delta}`,
                label: `${m.chat_queue_reorder()} ${delta < 0 ? '↑' : '↓'}`,
                run: () => {
                  const reordered = [...queuedConversationTurns];
                  [reordered[index], reordered[index + delta]] = [
                    reordered[index + delta],
                    reordered[index],
                  ];
                  onReorderQueuedConversationTurns?.(reordered.map((item) => item.id));
                },
              })),
          ],
        })),
        action('queueRemove', m.chat_queue_remove(), 'close', () =>
          onRemoveManagedQueuedConversationTurn?.(),
        ),
        action('queueCancel', m.common_cancel(), 'close', () => onCancelQueueManagement?.()),
      ],
    });
  }
  for (const skill of skills)
    controls.push({
      type: 'action',
      id: `skill:${skill.path}`,
      label: skill.displayName,
      section: 'suggestion',
      run: () => insertSkillMention(skill),
    });
  for (const file of files)
    controls.push({
      type: 'action',
      id: `file:${file.path}`,
      label: formatFileMentionLabel(file.path),
      section: 'suggestion',
      run: () => insertFileMention(file),
    });
  if (fileSearchFailed)
    controls.push({
      type: 'info',
      id: 'fileSearchFailure',
      label: m.input_native_editor_failed(),
      section: 'top',
    });
  const filled = action(
    'send',
    historyMode === 'editing'
      ? m.chat_edit_resend()
      : queueManagementMode.type === 'managing'
        ? m.chat_queue_save_edit()
        : isRunning
          ? m.input_queue_message()
          : m.input_send(),
    queueManagementMode.type === 'managing' ? 'check' : 'send',
    () => handleSend(),
  );
  const submit = { ...filled, enabled: canSend };
  return {
    variant: 'main',
    shape: 'card',
    busy: isSubmitting,
    controls,
    primary: {
      filled: submit,
      // 宿主按文字是否为空选择按钮；有附件时空文字也必须显示发送，而不是继续或停止。
      empty: hasAttachments ? submit :
        queueManagementMode.type !== 'idle' || historyMode !== 'idle'
          ? null
          : isRunning
            ? action('stop', m.input_stop(), 'stop', () => handlePrimaryAction())
            : canContinue && canSend
              ? action('continue', m.chat_continue_generation(), 'play', () =>
                  handlePrimaryAction(),
                )
              : null,
      secondary:
        canSend && (isRunning || queueManagementMode.type === 'managing')
          ? action('steer', m.input_steer_message(), 'steer', () => handleSend('steer'))
          : null,
    },
  };
}
