<script lang="ts">
  import { getContext } from 'svelte';
  import { safeErrorKind } from '@ririv/shared-kit';
  import { BRIDGE_CONTEXT_KEY, type BridgeClient } from '$lib/appServer';
  import type { SessionStatePayload } from '$lib/types';
  import { createConversationSubmission } from '../chat/conversation/conversationSubmission.svelte';
  import ConversationInlineFailure from '../chat/conversation/ConversationInlineFailure.svelte';
  import ConversationSendFeedback from '../chat/conversation/ConversationSendFeedback.svelte';
  import NativeComposerEditor from '../chat/input/composer/editor/NativeComposerEditor.svelte';
  import { composerDocument } from '../chat/input/composer/editor/composerDrafts';
  import type {
    NativeComposerPresentation,
    NativeEditorSnapshot,
  } from '$lib/bridge/nativeEditor.svelte';
  import { sharedMessageStore } from '$lib/stores/sharedMessageStore.svelte';
  import * as m from '$lib/paraglide/messages.js';

  let {
    threadId,
    session,
    value,
    onValueChange,
    onReady,
    feedback = false,
  }: {
    threadId: string;
    session: SessionStatePayload;
    value: string;
    onValueChange: (value: string) => void;
    onReady?: () => void;
    feedback?: boolean;
  } = $props();
  const bridge = getContext<BridgeClient>(BRIDGE_CONTEXT_KEY);
  const submission = createConversationSubmission({
    bridge,
    getActiveSessionId: () => threadId,
    getSession: () => session,
    getNewSessionIntent: () => ({ type: 'default' }),
    onActivityStarted: () => {},
  });
  submission.observeDelivery();
  let isSubmitting = $state(false);
  let editor = $state<NativeComposerEditor>();
  const stopAction = $derived(session.agentTurnRunning && value.trim().length === 0);
  const presentation = $derived<NativeComposerPresentation>({
    variant: 'compact',
    shape: 'embedded',
    busy: isSubmitting,
    controls: [],
    primary: {
      empty: session.agentTurnRunning
        ? {
            type: 'action',
            id: 'stop',
            icon: 'stop',
            label: m.input_stop(),
            enabled: true,
            run: primaryAction,
          }
        : null,
      filled: {
        type: 'action',
        id: 'send',
        icon: 'send',
        label: m.input_send(),
        enabled: true,
        run: primaryAction,
      },
      secondary: null,
    },
  });

  function report(error: unknown) {
    console.error('副屏原生输入操作失败', safeErrorKind(error));
    sharedMessageStore.error(m.input_native_editor_failed());
  }
  export function focus() {
    if (!editor) throw new Error('原生输入栏尚未就绪');
    return editor.focus();
  }
  async function primaryAction() {
    if (isSubmitting) return;
    if (stopAction) {
      isSubmitting = true;
      try {
        await submission.interrupt();
      } finally {
        isSubmitting = false;
      }
      return;
    }
    if (!value.trim()) return;
    const target = threadId;
    const controller = editor;
    if (!controller) throw new Error('原生输入栏尚未就绪');
    let transaction: { type: 'unstarted' } | { type: 'started'; id: number } = {
      type: 'unstarted',
    };
    let accepted = false;
    isSubmitting = true;
    try {
      const snapshot = await controller.begin();
      transaction = { type: 'started', id: snapshot.submissionId };
      if (threadId !== target) return;
      const skills = snapshot.content.mentions.filter(
        (mention) => mention.data.mentionType === 'skill',
      );
      accepted = await submission.send({
        text: snapshot.content.text,
        input: [
          { type: 'text', text: snapshot.content.text },
          ...skills
            .filter(
              (mention, index) =>
                skills.findIndex((item) => item.data.path === mention.data.path) === index,
            )
            .map((mention) => ({
              type: 'skill' as const,
              name: mention.data.name,
              path: mention.data.path,
            })),
        ],
      });
    } catch (error) {
      report(error);
    } finally {
      if (transaction.type === 'started')
        await controller.finish(transaction.id, accepted).catch(report);
      isSubmitting = false;
    }
  }
  function changed(snapshot: NativeEditorSnapshot | null) {
    if (snapshot) onReady?.();
    onValueChange(snapshot?.content.text ?? '');
  }
</script>

{#if submission.failure}
  {@const failure = submission.failure}
  <ConversationSendFeedback {failure} retryDraft={primaryAction} runAction={(run) => run()}
    disabled={isSubmitting || (failure.type === 'draft' && !value.trim())} />
{/if}
{#if submission.generationFailure}
  <ConversationInlineFailure message={submission.generationFailure.message}
    onRetry={submission.generationFailure.retry} disabled={isSubmitting} />
{/if}
<!-- 输入栏仍由原生宿主管理。 -->
<NativeComposerEditor
  bind:this={editor}
  documentKey={composerDocument(threadId, null)}
  placeholder={feedback ? m.approval_patch_feedback_placeholder() : session.agentTurnRunning
    ? m.agent_viewport_composer_placeholder_running()
    : m.agent_viewport_composer_placeholder()}
  label={m.input_message_label()}
  {presentation}
  reserveSpace={false}
  onSnapshot={changed}
  onError={report}
/>
