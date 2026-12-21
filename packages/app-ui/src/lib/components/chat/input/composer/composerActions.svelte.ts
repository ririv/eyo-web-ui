import type { LexicalEditor } from 'lexical';
import type { ConversationPermissionMode, QueuedConversationTurn } from '@ririv/codex-api-adapter';
import type { BridgeClient } from '$lib/appServer';
import type { NativeEditorSnapshot } from '$lib/bridge/nativeEditor.svelte';
import type { ConversationSubmissionOptions } from '../../conversation/conversationSubmission.svelte';
import type { QueueManagementMode } from '../../conversation/conversationQueue.svelte';
import type { HistoryMessageEditMode } from '../../conversation/historyMessageEdit';
import type NativeComposerEditor from './editor/NativeComposerEditor.svelte';
import { clearSubmittedComposerDraft, readComposerDraft } from './editor/composerDrafts';
import {
  lexicalSubmission,
  nativeSubmission,
  withComposerAttachments,
  type ComposerAttachment,
  type ComposerSubmission,
} from './editor/composerSubmissionContent';

type EditorTarget =
  | { type: 'web'; editor: LexicalEditor | undefined }
  | {
      type: 'native';
      editor: Pick<NativeComposerEditor, 'begin' | 'finish'> | undefined;
      snapshot: NativeEditorSnapshot | null;
    };
type SendTarget = {
  threadId: string | null;
  documentKey: string;
  historyMessageEditMode: HistoryMessageEditMode;
  queueManagementMode: QueueManagementMode;
};
type PrimaryAction = 'stop' | 'continue' | 'send';

/** 序列化发送、插队与继续，回执只处理开始操作时的那份草稿。 */
export function createComposerActions(
  bridge: BridgeClient,
  options: {
    editor: () => EditorTarget;
    target: () => SendTarget;
    inputMode: () => 'chat' | 'plan';
    draftPermission: () => ConversationPermissionMode | undefined;
    isEmpty: () => boolean;
    attachments: () => readonly ComposerAttachment[];
    clearSentAttachments: (key: string, attachments: readonly ComposerAttachment[]) => void;
    canSend: () => boolean;
    primaryAction: () => PrimaryAction;
    send: (
      submission: ComposerSubmission,
      options: ConversationSubmissionOptions,
    ) => boolean | Promise<boolean> | undefined;
    interrupt: () => void | Promise<void>;
    continue: () => void | Promise<void>;
    selectQueued: (
      entry: QueuedConversationTurn,
      submission: ComposerSubmission,
    ) => boolean | Promise<boolean> | undefined;
    reportNativeError: (error: unknown) => void;
  },
) {
  let submitting = $state(false);

  function getSubmission(input: EditorTarget): ComposerSubmission | null {
    if (input.type === 'native')
      return input.snapshot && !options.isEmpty() ? nativeSubmission(input.snapshot.content) : null;
    return input.editor ? lexicalSubmission(input.editor) : null;
  }

  function nativeEditKey(target: SendTarget) {
    return JSON.stringify({
      historyMessageEditMode: target.historyMessageEditMode,
      queueManagementMode: target.queueManagementMode,
    });
  }

  function environmentFor(target: SendTarget) {
    return target.threadId === null
      ? (bridge.selectedExecutionEnvironment({ type: 'nextThread' })?.environmentId ?? 'local')
      : null;
  }

  async function send(delivery: 'queue' | 'steer' = 'queue') {
    if (!options.canSend() || submitting) return;
    const newThreadPermissionMode = options.draftPermission();
    const input = options.editor();
    const target = options.target();
    const mode = options.inputMode();
    const attachments = options.attachments();
    function clearAttachments() {
      if (attachments.length) options.clearSentAttachments(target.documentKey, attachments);
    }
    if (input.type === 'native') {
      if (!input.snapshot || !input.editor || (options.isEmpty() && attachments.length === 0)) return;
      const submittedEditor = input.editor;
      const id = input.snapshot.editorId;
      const targetEnvironment = environmentFor(target);
      const editContext = nativeEditKey(target);
      let submissionId: number | null = null;
      let accepted = false;
      submitting = true;
      try {
        const snapshot = await submittedEditor.begin();
        submissionId = snapshot.submissionId;
        // 异步取草稿期间切换了会话，不把旧输入投递到新目标。
        const current = options.target();
        const currentInput = options.editor();
        if (
          current.documentKey !== target.documentKey ||
          currentInput.type !== 'native' ||
          currentInput.snapshot?.editorId !== id ||
          nativeEditKey(current) !== editContext ||
          (current.threadId === null && environmentFor(current) !== targetEnvironment)
        )
          return;
        const textSubmission = snapshot.content.text.trim() ? nativeSubmission(snapshot.content) : null;
        const submission = withComposerAttachments(textSubmission, attachments);
        if (!submission) return;
        accepted =
          (await options.send(submission, {
            mode,
            delivery,
            newThreadPermissionMode,
            onDeferredAccepted: attachments.length ? clearAttachments : undefined,
          })) === true;
        if (accepted) clearAttachments();
      } catch (error) {
        options.reportNativeError(error);
      } finally {
        if (submissionId !== null)
          await submittedEditor.finish(submissionId, accepted).catch(options.reportNativeError);
        submitting = false;
      }
      return;
    }
    if (!input.editor) return;
    const submission = withComposerAttachments(getSubmission(input), attachments);
    if (!submission) return;
    const submittedEditor = input.editor;
    const submittedDocument = target.documentKey;
    const submittedDraft = readComposerDraft(submittedDocument);
    const wasManagingQueue = target.queueManagementMode.type === 'managing';
    function clearDraft() {
      clearAttachments();
      if (wasManagingQueue || !submittedDraft) return;
      // 首条消息会先打开新会话而卸载首页输入框，回执仍须清理提交时的文档版本。
      clearSubmittedComposerDraft(submittedDocument, submittedDraft, () => {
        const rootElement = submittedEditor.getRootElement();
        if (rootElement && rootElement.ownerDocument.activeElement === rootElement &&
          window.matchMedia('(pointer: coarse)').matches) {
          rootElement.blur();
        }
      });
    }
    submitting = true;
    try {
      const accepted = await options.send(submission, {
        mode, delivery, newThreadPermissionMode, onDeferredAccepted: clearDraft,
      });
      if (accepted === true) clearDraft();
    } finally {
      submitting = false;
    }
  }

  async function selectQueued(entry: QueuedConversationTurn) {
    const { queueManagementMode } = options.target();
    if (!options.canSend() || submitting || queueManagementMode.type !== 'managing') return;
    if (entry.id === queueManagementMode.queuedSubmissionId) return;
    const submission = getSubmission(options.editor());
    if (!submission) return;
    submitting = true;
    try {
      await options.selectQueued(entry, submission);
    } finally {
      submitting = false;
    }
  }

  async function runPrimary() {
    if (submitting) return;
    switch (options.primaryAction()) {
      case 'stop':
        submitting = true;
        try {
          await options.interrupt();
        } finally {
          submitting = false;
        }
        return;
      case 'continue':
        if (!options.canSend()) return;
        submitting = true;
        try {
          await options.continue();
        } finally {
          submitting = false;
        }
        return;
      case 'send':
        await send();
    }
  }

  return {
    send,
    selectQueued,
    runPrimary,
    get submitting() {
      return submitting;
    },
  };
}
