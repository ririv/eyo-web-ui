<script lang="ts">
  import ConversationInlineFailure from '../conversation/ConversationInlineFailure.svelte';
  import ConversationSendFeedback from '../conversation/ConversationSendFeedback.svelte';
  import type { ConversationGenerationFailure, ConversationSendFailure } from '../conversation/conversationSubmission.svelte';
  import { getContext, onMount, untrack } from 'svelte';
  import { cubicOut } from 'svelte/easing';
  import { prefersReducedMotion } from 'svelte/motion';
  import { fade } from 'svelte/transition';
  import { FilePenLine, Pencil, X } from '@lucide/svelte';
  import * as m from '$lib/paraglide/messages.js';
  import * as Lexical from 'lexical';
  import { BRIDGE_CONTEXT_KEY, type BridgeClient } from '$lib/appServer';
  import { isMock } from '$lib/bridge/mockMode';
  import {
    MOCK_COMPOSER_CLOUD_ATTACHMENTS,
    isMockComposerCloudAttachment,
    mockComposerCloudAttachments,
    mockComposerCloudStatus,
  } from '$lib/bridge/mock/composerCloudAttachments';
  import type {
    ConversationTokenUsage,
    EffectiveConversationPermission,
    QueuedConversationTurn,
  } from '@ririv/codex-api-adapter';
  import ContextUsageIndicator from './context/ContextUsageIndicator.svelte';
  import type { ContextUsagePlacement } from './context/contextUsage';
  import MentionCandidatePopovers from './mentions/MentionCandidatePopovers.svelte';
  import ModelSelector from './model/ModelSelector.svelte';
  import type { MentionCandidateKind } from './mentions/mentionCandidatesController.svelte';
  import {
    APP_COMPOSER_CONTROL_OPEN_CLASS,
    APP_COMPOSER_ICON_CONTROL_CLASS,
  } from '$lib/styles/appControls';
  import { CHAT_ATTENTION_TEXT_CLASS } from '@ririv/agent-ui';
  import type { HistoryMessageEditMode } from '../conversation/historyMessageEdit';
  import type {
    QueueManagementComposerMethods,
    QueueManagementMode,
  } from '../conversation/conversationQueue.svelte';
  import QueueManagerBar from './composer/controls/QueueManagerBar.svelte';
  import ComposerModeBar from './composer/controls/ComposerModeBar.svelte';
  import ComposerMoreActions from './composer/controls/ComposerMoreActions.svelte';
  import ComposerSketchAttachment from './composer/controls/ComposerSketchAttachment.svelte';
  import ComposerAttachments from './composer/controls/ComposerAttachments.svelte';
  import ComposerSubmitButtons from './composer/controls/ComposerSubmitButtons.svelte';
  import ComposerToolbarSlot from './composer/controls/ComposerToolbarSlot.svelte';
  import HistoryEditHelp from './composer/controls/HistoryEditHelp.svelte';
  import ComposerSurface from './composer/surface/ComposerSurface.svelte';
  import AdaptivePopover from '$lib/components/ui/AdaptivePopover.svelte';
  import ComposerTargetBar from './target/ComposerTargetBar.svelte';
  import ComposerPermissionMenu from './composer/controls/ComposerPermissionMenu.svelte';
  import { composerPermissionIcon } from './composer/controls/composerPermissionIcons';
  import type { ConversationSubmissionOptions } from '../conversation/conversationSubmission.svelte';
  import type { NewSessionIntent, WorkspaceItem } from '$lib/types';
  import {
    nativeEditorHost,
    type NativeEditorSnapshot,
    type NativeEditorMutation,
    type NativeControl,
  } from '$lib/bridge/nativeEditor.svelte';
  import NativeComposerEditor from './composer/editor/NativeComposerEditor.svelte';
  import ComposerFormulaPreview from './composer/editor/ComposerFormulaPreview.svelte';
  import { editingFormula, nativeMathText } from './composer/editor/composerMath';
  import { sharedMessageStore } from '$lib/stores/sharedMessageStore.svelte';
  import { createComposerModelAccess } from './model/composerModelAccess.svelte';
  import { createComposerPermissions } from './composer/composerPermissions.svelte';
  import { safeErrorKind } from '@ririv/shared-kit';
  import { buildComposerNativePresentation } from './composer/composerNativePresentation';
  import { createComposerMentions } from './mentions/composerMentions';
  import type { ComposerSubmission } from './composer/editor/composerSubmissionContent';
  import { createComposerActions } from './composer/composerActions.svelte';
  import { createComposerSketch } from './composer/sketchDraft.svelte';
  import { createComposerAttachments } from './composer/attachmentDraft';
  import type { DraftAttachment } from './composer/attachmentDraft';
  import { mountLexicalComposer } from './composer/editor/mountLexicalComposer';
  import { composerDocument } from './composer/editor/composerDrafts';
  import { createComposerInputRecall, sentInputHistory } from './composer/editor/composerInputRecall';
  import { connectNativeComposerHistory } from './composer/editor/composerNativeHistory';
  import { createComposerHistoryEditResize } from './composer/surface/composerHistoryEditResize';
  import { observeComposerAccessoryMotion } from './composer/surface/composerAccessoryMotion';
  import { isHostImeAnimating } from '$lib/viewport/hostIme';
  import { insertConversationReference } from './composer/editor/insertConversationReference';
  import { $composerText as readComposerText, appendComposerQuote, formatComposerQuote } from './composer/editor/composerQuote';
  import { conversationLinkTitle } from '$lib/navigation/conversationDeepLink';
  import {
    CONVERSATION_REFERENCE_DRAG_CONTEXT,
    type ConversationReferenceDrag,
  } from '$lib/navigation/conversationReferenceDrag.svelte';


  const bridge = getContext<BridgeClient>(BRIDGE_CONTEXT_KEY);
  const referenceDrag = getContext<ConversationReferenceDrag | undefined>(CONVERSATION_REFERENCE_DRAG_CONTEXT);

  let {
    onsend,
    sendFailure = null,
    generationFailure = null,
    onCompact,
    onInterrupt,
    onContinue,
    tokenUsage = null,
    contextUsagePlacement = 'composer',
    threadId = null,
    sentTurns = [],
    permissionMode,
    cwd = null,
    isRunning = false,
    canContinue = false,
    followPointer = false,
    showComposerPet = false,
    feedback = false,
    onRef,
    historyMessageEditMode = { type: 'idle' },
    onCancelHistoryMessageEdit,
    queueManagementMode = { type: 'idle' },
    queuedConversationTurns = [],
    onSelectQueuedConversationTurn,
    onRemoveManagedQueuedConversationTurn,
    onReorderQueuedConversationTurns,
    onCancelQueueManagement,
    workspaces = [],
    newSessionIntent = { type: 'default' },
    onNewSessionIntentChange,
    onQuickCreateProject,
  }: {
    sendFailure?: ConversationSendFailure | null;
    generationFailure?: ConversationGenerationFailure | null;
    onsend?: (
      submission: ComposerSubmission,
      options?: ConversationSubmissionOptions,
    ) => boolean | Promise<boolean>;
    onCompact?: () => void;
    onInterrupt?: () => void | Promise<void>;
    onContinue?: () => void | Promise<void>;
    tokenUsage?: ConversationTokenUsage | null;
    contextUsagePlacement?: ContextUsagePlacement;
    threadId?: string | null;
    sentTurns?: Parameters<typeof sentInputHistory>[0];
    permissionMode?: EffectiveConversationPermission;
    cwd?: string | null;
    isRunning?: boolean;
    canContinue?: boolean;
    followPointer?: boolean;
    showComposerPet?: boolean;
    feedback?: boolean;
    onRef?: (methods: QueueManagementComposerMethods) => void | (() => void);
    historyMessageEditMode?: HistoryMessageEditMode;
    onCancelHistoryMessageEdit?: () => void;
    queueManagementMode?: QueueManagementMode;
    queuedConversationTurns?: QueuedConversationTurn[];
    onSelectQueuedConversationTurn?: (
      entry: QueuedConversationTurn,
      submission: ComposerSubmission,
    ) => boolean | Promise<boolean>;
    onRemoveManagedQueuedConversationTurn?: () => void;
    onReorderQueuedConversationTurns?: (queuedSubmissionIds: string[]) => void;
    onCancelQueueManagement?: () => void;
    /** 全部工作区；按当前执行环境筛选的工作交给工作目录选择器的调用处。 */
    workspaces?: WorkspaceItem[];
    newSessionIntent?: NewSessionIntent;
    onNewSessionIntentChange?: (intent: NewSessionIntent) => void;
    onQuickCreateProject?: () => void;
  } = $props();

  let permissionMenuOpen = $state(false);
  let permissionTrigger = $state<HTMLButtonElement>();
  const modelAccess = createComposerModelAccess(bridge, () => threadId);
  const { onModelSnapshot } = modelAccess;
  const connectionNotice = $derived(modelAccess.connectionNotice);
  const accessNotice = $derived(modelAccess.accessNotice);
  const documentKey = $derived(
    composerDocument(
      threadId,
      newSessionIntent.type === 'project' ? newSessionIntent.projectId : null,
    ),
  );
  const sketch = createComposerSketch(
    () => documentKey, () => sharedMessageStore.error(m.sketch_storage_failed()),
  );
  // 历史和排队编辑各自保留原提交；普通草稿里的附件不能混进这些提交。
  const canAttach = $derived(historyMessageEditMode.type === 'idle' && queueManagementMode.type === 'idle');
  const activeSketch = $derived(canAttach ? sketch.attachment : null);
  function isLocalTarget() {
    return bridge.usesLocalExecutionEnvironment(threadId === null ? { type: 'nextThread' } : { type: 'thread', threadId });
  }
  const attachments = createComposerAttachments(bridge, () => documentKey, isLocalTarget);
  const activeAttachments = $derived(canAttach ? attachments.attachments : []);
  $effect(() => {
    const key = documentKey;
    const pending = activeAttachments.filter(
      (item): item is Extract<DraftAttachment, { type: 'file' }> =>
        item.type === 'file' && item.cloud?.status === 'downloading',
    );
    if (!pending.length) return;
    const nativeRead = window.codexBridge?.composerAttachmentCloudStatus;
    const read = isMock
      ? (path: string) => isMockComposerCloudAttachment(path)
        ? mockComposerCloudStatus(path)
        : nativeRead?.(path) ?? Promise.reject(new Error('没有原生附件状态接口'))
      : nativeRead;
    const timer = window.setTimeout(() => void attachments.refreshCloud(key, pending, read), 1000);
    return () => window.clearTimeout(timer);
  });
  $effect(() => {
    if (!isMock) return;
    function previewCloudAttachments() {
      if (canAttach && isLocalTarget()) attachments.add(documentKey, mockComposerCloudAttachments());
    }
    window.addEventListener(MOCK_COMPOSER_CLOUD_ATTACHMENTS, previewCloudAttachments);
    return () => window.removeEventListener(MOCK_COMPOSER_CLOUD_ATTACHMENTS, previewCloudAttachments);
  });
  const hasAttachments = $derived(activeSketch !== null || activeAttachments.length > 0);
  const hasImages = $derived(activeSketch !== null || activeAttachments.some((item) => item.type === 'image'));
  const filesBlocked = $derived(activeAttachments.some((item) => item.type === 'file') && !isLocalTarget());
  const permissions = createComposerPermissions(bridge, {
    threadId: () => threadId,
    documentKey: () => documentKey,
    permissionMode: () => permissionMode,
    availability: () => {
      if (queuedConversationTurns.length > 0) return { type: 'blocked', reason: 'queue' };
      if (isSubmitting || historyMessageEditMode.type !== 'idle' || queueManagementMode.type !== 'idle') {
        return { type: 'blocked', reason: 'busy' };
      }
      return { type: 'editable' };
    },
  });
  const PermissionIcon = $derived(composerPermissionIcon(permissions.state.selection));
  const canSend = $derived(modelAccess.canSend && !permissions.saving && !filesBlocked &&
    !(hasImages && modelAccess.rejectsImages));

  let editorRef = $state<HTMLDivElement>();
  let editorScrollRef = $state<HTMLDivElement>();
  let composerContentRef = $state<HTMLDivElement>();
  let composerHeightRef = $state<HTMLDivElement>();
  let accessoryContentRef = $state<HTMLDivElement>();
  let accessoryHeightRef = $state<HTMLDivElement>();
  let referenceDropZone = $state<HTMLDivElement>();
  const referenceDropActive = $derived(
    referenceDrag?.state.type === 'dragging' && referenceDrag.state.target === referenceDropZone,
  );
  let mentionPopovers = $state<{
    anchorCandidate: (kind: MentionCandidateKind, index: number) => void;
  }>();
  let editor: Lexical.LexicalEditor;
  let nativeSnapshot = $state<NativeEditorSnapshot | null>(null);
  let webFormula = $state<string | null>(null);
  let webFocused = $state(false);
  let nativeEditor = $state<NativeComposerEditor>();
  let feedbackFocused = $state(false);
  const composerPlaceholder = $derived(
    feedback ? m.approval_patch_feedback_placeholder() : m.input_placeholder(),
  );
  $effect(() => {
    if (!feedback) {
      feedbackFocused = false;
      return;
    }
    if (feedbackFocused) return;
    if (nativeEditorHost.available) {
      if (!nativeEditor || !nativeSnapshot) return;
      feedbackFocused = true;
      void nativeEditor.focus().catch(nativeError);
    } else if (editorRef?.isConnected) {
      feedbackFocused = true;
      editorRef.focus();
    }
  });
  let nativeModel = $state<NativeControl | null>(null);
  let nativeContext = $state<NativeControl | null>(null);
  function publishModel(control: NativeControl) {
    nativeModel = control;
  }
  function publishContext(control: NativeControl) {
    nativeContext = control;
  }
  const nativePresentation = $derived.by(() => buildComposerNativePresentation({
    nativeModel, nativeContext,
    openMore: () => (isPlusPopoverOpen = true),
    permissionLabel: permissions.buttonLabel,
    openPermissions: () => (permissionMenuOpen = true),
    accessNotice, isPlanMode, togglePlanMode, historyMode: historyMessageEditMode.type,
    onCancelHistoryMessageEdit, queueManagementMode, queuedConversationTurns,
    handleSelectQueuedConversationTurn, onReorderQueuedConversationTurns,
    onRemoveManagedQueuedConversationTurn, onCancelQueueManagement,
    skills: mentionCandidates.isSkillOpen ? mentionCandidates.filteredSkillOptions.slice(0, 8) : [],
    files: mentionCandidates.isFileOpen ? mentionCandidates.fileOptions.slice(0, 8) : [],
    fileSearchFailed: mentionCandidates.isFileOpen && mentionCandidates.hasFileSearchFailed,
    insertSkillMention, insertFileMention, isRunning, canContinue, canSend, isSubmitting,
    hasAttachments,
    handleSend, handlePrimaryAction,
  }));
  const previewFormula = $derived.by(() => {
    if (mentionCandidates.isSkillOpen || mentionCandidates.isFileOpen) return null;
    if (!nativeEditorHost.available) return webFocused ? webFormula : null;
    if (!nativeSnapshot?.focused || nativeEditorHost.mainChatCovered ||
      nativeSnapshot.selectionStart !== nativeSnapshot.selectionEnd) return null;
    return editingFormula(nativeMathText(nativeSnapshot.content), nativeSnapshot.selectionStart);
  });
  function openSketch() {
    const focused = document.activeElement;
    if (focused instanceof HTMLElement && focused.isContentEditable) focused.blur();
    void sketch.open();
  }

  function nativeError(error: unknown) {
    console.error('原生输入操作失败', safeErrorKind(error));
    sharedMessageStore.error(m.input_native_editor_failed());
  }

  function applyNativeSnapshot(snapshot: NativeEditorSnapshot | null) {
    const previous = nativeSnapshot;
    nativeSnapshot = snapshot;
    isEmpty = !snapshot || snapshot.content.text.trim().length === 0;
    // 布局／焦点快照不是文字更新；重新同步候选会产生新数组，不能反过来重建原生栏。
    if (
      previous?.editorId !== snapshot?.editorId ||
      previous?.revision !== snapshot?.revision ||
      previous?.selectionStart !== snapshot?.selectionStart ||
      previous?.selectionEnd !== snapshot?.selectionEnd
    )
      syncMentionPopovers();
  }

  function queueNativeWrite(action: NativeEditorMutation) {
    void nativeEditor?.mutate(action).catch(nativeError);
  }
  let isEmpty = $state(true);
  const actions = createComposerActions(bridge, {
    editor: () => nativeEditorHost.available
      ? { type: 'native', editor: nativeEditor, snapshot: nativeSnapshot }
      : { type: 'web', editor },
    target: () => ({ threadId, documentKey, historyMessageEditMode, queueManagementMode }),
    inputMode: () => isPlanMode ? 'plan' : 'chat',
    draftPermission: () => permissions.draftMode,
    isEmpty: () => isEmpty,
    attachments: () => [
      ...activeAttachments,
      ...(activeSketch ? [{ type: 'sketch' as const, ...activeSketch }] : []),
    ],
    clearSentAttachments: (key, sent) => {
      attachments.clearSent(key, new Set(sent.map(({ id }) => id)));
      const sentSketch = sent.find((item) => item.type === 'sketch');
      if (sentSketch) sketch.clearSent(key, sentSketch);
    },
    canSend: () => canSend,
    primaryAction: () => isInterruptAction ? 'stop' : isContinueAction ? 'continue' : 'send',
    send: (submission, options) => onsend?.(submission, options),
    interrupt: () => onInterrupt?.(),
    continue: () => onContinue?.(),
    selectQueued: (entry, submission) => onSelectQueuedConversationTurn?.(entry, submission),
    reportNativeError: nativeError,
  });
  const { send: handleSend, selectQueued: handleSelectQueuedConversationTurn, runPrimary: handlePrimaryAction } = actions;
  const isSubmitting = $derived(actions.submitting);
  let retryingFirstMessage = $state(false);
  async function retryFirstMessage(retry: () => Promise<void>) {
    if (retryingFirstMessage) return;
    retryingFirstMessage = true;
    try {
      await retry();
    } finally {
      retryingFirstMessage = false;
    }
  }
  const isSubmissionEmpty = $derived(isEmpty && !hasAttachments);
  let isInterruptAction = $derived(queueManagementMode.type === 'idle' && isRunning && isSubmissionEmpty);
  let isContinueAction = $derived(
    queueManagementMode.type === 'idle' && canContinue && !isRunning && isSubmissionEmpty,
  );
  let isPrimaryDisabled = $derived(
    (!isInterruptAction && (!canSend || (!isContinueAction && isSubmissionEmpty))) || isSubmitting,
  );
  let isQueueAction = $derived(isRunning && !isSubmissionEmpty && queueManagementMode.type !== 'managing');

  // 输入模式状态
  let isPlusPopoverOpen = $state(false);
  let isPlanMode = $state(false);
  const inputRecall = createComposerInputRecall();
  let nativeHistory = $state.raw<ReturnType<typeof connectNativeComposerHistory>>();
  const inputHistory = $derived(sentInputHistory(sentTurns));

  function canRecallInput() {
    return !!threadId && !nativeEditorHost.available && !feedback && !hasAttachments &&
      !isSubmitting && canAttach && !mentionCandidates.isFileOpen && !mentionCandidates.isSkillOpen;
  }
  const {
    mentionCandidates, syncMentionPopovers,
    insertSkillMention, insertFileMention, handleKeydown: handleMentionKeydown,
  } = createComposerMentions(bridge, {
    isNative: () => nativeEditorHost.available,
    nativeSnapshot: () => nativeSnapshot,
    lexicalEditor: () => editor,
    writeNative: queueNativeWrite,
    fileSearchRoot: () => cwd?.trim() || null,
    anchorCandidate: (kind, index) => mentionPopovers?.anchorCandidate(kind, index),
    runPrimary: () => { void handlePrimaryAction(); },
  });

  function handleKeydown(event: KeyboardEvent) {
    handleMentionKeydown(event);
    if (event.defaultPrevented || event.isComposing || event.keyCode === 229) return;
    if (Lexical.IS_IOS || Lexical.IS_ANDROID) return;
    if (!threadId || !editor || nativeEditorHost.available ||
      feedback || hasAttachments || isSubmitting || !canAttach) {
      inputRecall.reset();
      return;
    }
    if (mentionCandidates.isFileOpen || mentionCandidates.isSkillOpen) return;
    if (inputRecall.handleKey(event, editor, () => inputHistory)) {
      event.preventDefault();
      event.stopImmediatePropagation();
    }
  }

  function attachNativeHistory(root: HTMLElement, activeEditor: Lexical.LexicalEditor) {
    const accessory = untrack(() => connectNativeComposerHistory(root, () => ({
      kind: 'history',
      ...(canRecallInput() ? inputRecall.availability(activeEditor, () => inputHistory) :
        { canGoPrevious: false, canGoNext: false }),
      previousLabel: m.input_history_previous(),
      nextLabel: m.input_history_next(),
    }), (direction) => {
      if (canRecallInput()) inputRecall.move(direction, activeEditor, () => inputHistory,
        { preserveNonEmptyDraft: true });
    }));
    if (!accessory) return;
    nativeHistory = accessory;
    const unregister = activeEditor.registerUpdateListener(() => untrack(accessory.refresh));
    return () => {
      nativeHistory = undefined;
      unregister();
      accessory.destroy();
    };
  }

  $effect(() => {
    if (!nativeHistory) return;
    void inputHistory;
    canRecallInput();
    untrack(() => nativeHistory?.refresh());
  });

  function togglePlanMode() {
    isPlanMode = !isPlanMode;
  }

  // 排队项只保存用户输入，不携带 collaboration mode；任务运行后退出 Plan 选择，避免误导。
  $effect(() => {
    if (isRunning) isPlanMode = false;
  });

  function keepEditorFocusOnSendPress(event: PointerEvent) {
    if (event.button === 0 && editorRef && editorRef.ownerDocument.activeElement === editorRef) {
      // 点击发送不转移正在编辑的焦点，否则软键盘会在清空草稿前先收起。
      event.preventDefault();
    }
  }

  const editResize = createComposerHistoryEditResize();
  let accessoryMotion: ReturnType<typeof observeComposerAccessoryMotion> | undefined;

  function scheduleHistoryResize() {
    if (!composerHeightRef || !composerContentRef) return;
    // 先读当前可见高度，再停止附加区自身的动画，进入历史编辑的专用过渡。
    editResize.schedule(composerHeightRef, composerContentRef);
    accessoryMotion?.cancel();
  }

  const historyEditFade = $derived({ duration: prefersReducedMotion.current ? 0 : 180, easing: cubicOut });
  let wasEditingHistory = untrack(() => historyMessageEditMode.type === 'editing');
  $effect.pre(() => {
    const isEditing = historyMessageEditMode.type === 'editing';
    if (isEditing === wasEditingHistory) return;
    wasEditingHistory = isEditing;
    untrack(scheduleHistoryResize);
  });

  function setValue(text: string, motion?: 'resize') {
    if (nativeEditorHost.available) {
      queueNativeWrite({ action: 'replace', content: { text, mentions: [] }, focus: true });
      return;
    }
    if (!editor) return;
    const isHistoryEdit = motion === 'resize';
    if (isHistoryEdit) scheduleHistoryResize();
    else editResize.cancel();
    editor.update(() => {
      const root = Lexical.$getRoot();
      root.clear();
      const paragraph = Lexical.$createParagraphNode();
      paragraph.append(Lexical.$createTextNode(text));
      root.append(paragraph);
      paragraph.selectEnd();
    }, isHistoryEdit ? { discrete: true } : undefined);
    isEmpty = text.length === 0;
    editor.focus();
  }

  function getValue() {
    if (nativeEditorHost.available) return nativeSnapshot?.content.text ?? '';
    if (!editor) return '';
    return editor.getEditorState().read(readComposerText);
  }

  onMount(() => {
    const clearRef = onRef?.({
      getValue,
      setValue,
      appendQuote: (text) => {
        if (nativeEditorHost.available) queueNativeWrite({ action: 'appendTextBlock', text: formatComposerQuote(text) });
        else if (editor) appendComposerQuote(editor, text);
      },
      selectQueuedConversationTurn: handleSelectQueuedConversationTurn,
    });
    // 技能目录是异步加载的；若用户已输入 `$`，加载完成后需要主动重新同步候选框。
    void mentionCandidates.loadSkills().then(syncMentionPopovers);
    return clearRef;
  });

  $effect(() => {
    const key = documentKey;
    const dropZone = referenceDropZone;
    if (nativeEditorHost.available || !editorRef || !editorScrollRef || !dropZone ||
      !accessoryContentRef || !accessoryHeightRef) return;
    const motion = observeComposerAccessoryMotion(accessoryContentRef, accessoryHeightRef, () =>
      prefersReducedMotion.current || editResize.isActive() || isHostImeAnimating());
    accessoryMotion = motion;
    const mounted = mountLexicalComposer({
      key, editorRef, editorScrollRef,
      conversationTitle: (id) => conversationLinkTitle(bridge.getSessionSnapshot(), id),
      onEmptyChange: (empty) => { isEmpty = empty; },
      onFormulaChange: (formula) => { webFormula = formula; },
      syncMentionPopovers,
    });
    editor = mounted.editor;
    const detachNativeHistory = attachNativeHistory(editorRef, mounted.editor);
    const unregister = referenceDrag?.register(dropZone, (reference) => {
      insertConversationReference(mounted.editor, reference);
    });
    return () => {
      inputRecall.reset();
      detachNativeHistory?.();
      accessoryMotion = undefined;
      motion.destroy();
      unregister?.();
      mounted.dispose();
    };
  });
</script>

{#snippet sendFeedback()}
  {#if sendFailure}
    {@const failure = sendFailure}
    {#key failure}
      <ConversationSendFeedback {failure} retryDraft={handleSend} runAction={retryFirstMessage}
        disabled={isSubmitting || retryingFirstMessage || (failure.type === 'draft' && (isSubmissionEmpty || !canSend))}
      />
    {/key}
  {/if}
{/snippet}

{#snippet composerAttachments(placement: 'standalone' | 'inside-surface')}
  {#if activeAttachments.length}
    <ComposerAttachments
      {placement}
      attachments={activeAttachments}
      notice={filesBlocked ? m.input_file_local_only()
        : hasImages && modelAccess.rejectsImages && !activeSketch ? m.input_images_unsupported() : undefined}
      onRemove={attachments.remove}
    />
  {/if}
  {#if activeSketch}
    <ComposerSketchAttachment attachment={activeSketch} supported={!modelAccess.rejectsImages}
      onOpen={openSketch} onRemove={sketch.remove} />
  {/if}
{/snippet}

{#snippet generationFeedback()}
  {#if generationFailure}
    {@const failure = generationFailure}
    <ConversationInlineFailure message={failure.message}
      disabled={isSubmitting || retryingFirstMessage}
      onRetry={() => retryFirstMessage(failure.retry)}
    />
  {/if}
{/snippet}

{#if sendFailure || generationFailure || (!nativeEditorHost.available && accessNotice)}
  <!-- 提示与重试都放在输入栏上方，不属于输入表面或编辑器的高度。 -->
  <div class="relative w-full" data-composer-notices>
    {@render sendFeedback()}
    {@render generationFeedback()}
    {#if !nativeEditorHost.available && accessNotice}
      <div class="flex items-center gap-x-2 px-3 pb-1 text-xs text-text-secondary">
        <span role="status" class="min-w-0 flex-1">{accessNotice.label}</span>
        {#if accessNotice.action}
          <button
            type="button"
            class="min-h-9 shrink-0 rounded-control px-2 whitespace-nowrap text-text-primary hover:bg-surface-hover"
            onclick={accessNotice.action.run}
          >{accessNotice.action.label}</button>
        {/if}
      </div>
    {/if}
  </div>
{/if}

{#if nativeEditorHost.available}
  {@render composerAttachments('standalone')}
  {#if previewFormula}
    <div class="relative w-full">
      <ComposerFormulaPreview markdown={previewFormula} />
    </div>
  {/if}
  <ModelSelector {threadId} {onModelSnapshot} {connectionNotice} nativeControl={publishModel} />
  <ContextUsageIndicator
    {tokenUsage}
    {onCompact}
    presentation={{ type: 'native', publish: publishContext }}
  />
  <NativeComposerEditor
    bind:this={nativeEditor}
    {documentKey}
    placeholder={composerPlaceholder}
    label={m.input_message_label()}
    presentation={nativePresentation}
    covered={nativeEditorHost.mainChatCovered}
    onSnapshot={applyNativeSnapshot}
    onError={nativeError}
  />
{:else}
  <div class="relative w-full">
    {#if previewFormula}
      <ComposerFormulaPreview markdown={previewFormula} />
    {/if}
    <MentionCandidatePopovers
      bind:this={mentionPopovers}
      {editorRef}
      isSkillOpen={mentionCandidates.isSkillOpen}
      skillOptions={mentionCandidates.filteredSkillOptions}
      highlightedSkillIndex={mentionCandidates.highlightedSkillIndex}
      skillHighlightSource={mentionCandidates.skillHighlightSource}
      onCloseSkill={() => mentionCandidates.closeSkill()}
      onSkillPointerMove={(index) => {
        mentionCandidates.pointSkill(index);
      }}
      onSkillSelect={insertSkillMention}
      isFileOpen={mentionCandidates.isFileOpen}
      fileOptions={mentionCandidates.fileOptions}
      isFileSearchLoading={mentionCandidates.isFileSearchLoading}
      hasFileSearchFailed={mentionCandidates.hasFileSearchFailed}
      fileQuery={mentionCandidates.fileQuery}
      highlightedFileIndex={mentionCandidates.highlightedFileIndex}
      fileHighlightSource={mentionCandidates.fileHighlightSource}
      onCloseFile={() => mentionCandidates.closeFile()}
      onFilePointerMove={(index) => {
        mentionCandidates.pointFile(index);
      }}
      onFileSelect={insertFileMention}
    />

    {#if threadId === null}
      <ComposerTargetBar
        {workspaces}
        {newSessionIntent}
        {onNewSessionIntentChange}
        {onQuickCreateProject}
      />
    {/if}

    <ComposerSurface
      tone={historyMessageEditMode.type === 'editing' || queueManagementMode.type === 'managing'
        ? 'attention'
        : 'default'}
      touchLifecycle={bridge.getPlatformOs() === 'android' ? 'android-touch' : 'pointer'}
      {followPointer}
      {showComposerPet}
      class="flex flex-col {referenceDropActive ? 'ring-2 ring-accent/50' : ''}"
    >
      <div bind:this={referenceDropZone} class="relative z-10 flex min-h-0 flex-col px-4 pb-1.5">
        <div bind:this={composerHeightRef} class="min-w-0" data-composer-height-region>
          <div
            bind:this={composerContentRef}
            data-composer-content
            class="flow-root {historyMessageEditMode.type === 'editing' || queueManagementMode.type === 'managing'
              ? 'pt-0.5'
              : 'pt-1.5'}"
          >
            <div bind:this={accessoryHeightRef} data-composer-accessory-region>
              <!-- 附加内容只能让这一层伸缩；正文换行应当立即布局，避免光标偏移。 -->
              <div bind:this={accessoryContentRef} data-composer-accessories class="flow-root">
                {@render composerAttachments('inside-surface')}
                {#if historyMessageEditMode.type === 'editing'}
                  <div class="flow-root" in:fade={historyEditFade}>
                    <ComposerModeBar
                      tone="attention"
                      onClose={() => onCancelHistoryMessageEdit?.()}
                      closeLabel={m.common_cancel()}
                    >
                      <div
                        class="flex min-w-0 items-center gap-1.5 text-xs font-semibold {CHAT_ATTENTION_TEXT_CLASS}"
                      >
                        <Pencil size={13} class="shrink-0" />
                        <span class="truncate">{m.chat_editing_history_message()}</span>
                        <HistoryEditHelp />
                      </div>
                    </ComposerModeBar>
                  </div>
                {:else if queueManagementMode.type === 'managing'}
                  <QueueManagerBar
                    entries={queuedConversationTurns}
                    activeQueuedSubmissionId={queueManagementMode.queuedSubmissionId}
                    onSelect={handleSelectQueuedConversationTurn}
                    onRemove={() => onRemoveManagedQueuedConversationTurn?.()}
                    onReorder={(ids) => onReorderQueuedConversationTurns?.(ids)}
                    onClose={() => onCancelQueueManagement?.()}
                  />
                {/if}
              </div>
            </div>
            <div
              bind:this={editorScrollRef}
              class="composer-editor-scroll relative w-full overflow-y-auto"
            >
              {#if isEmpty && !nativeEditorHost.available}
                <div
                  aria-hidden="true"
                  class="pointer-events-none absolute inset-0 truncate py-1 text-[16px] leading-relaxed font-normal text-input-placeholder"
                >
                  {composerPlaceholder}
                </div>
              {/if}

              <!-- 空草稿或发送后清空时，Lexical 根节点可能没有行盒；高度与内边距必须属于可编辑区，提示词所在行才始终可点。 -->
              <div
                bind:this={editorRef}
                role="textbox"
                aria-multiline="true"
                aria-label={m.input_message_label()}
                aria-placeholder={composerPlaceholder}
                contenteditable="true"
                enterkeyhint="send"
                tabindex="0"
                onkeydowncapture={handleKeydown}
                onfocus={() => { webFocused = true; }}
                onblur={() => { webFocused = false; }}
                class="lexical-editor min-h-[32px] w-full bg-transparent py-1 text-[16px] leading-[1.5] font-normal break-words whitespace-pre-wrap text-composer-text outline-none"
                style="font-size: 16px;"
              ></div>
            </div>
          </div>
        </div>

        <div class="flex items-center justify-between">
          <div class="flex items-center">
            <div class="flex items-center gap-1">
              <ComposerMoreActions
                layout="web"
                bind:open={isPlusPopoverOpen}
                planMode={isPlanMode}
                onTogglePlan={togglePlanMode}
                onPick={canAttach ? attachments.pick : undefined}
                onSketch={canAttach ? openSketch : undefined}
              />

              <ModelSelector {threadId} {onModelSnapshot} {connectionNotice} />

              <button
                bind:this={permissionTrigger}
                type="button"
                class="{APP_COMPOSER_ICON_CONTROL_CLASS} {permissionMenuOpen ? APP_COMPOSER_CONTROL_OPEN_CLASS : ''}"
                title={m.input_permission_title()}
                aria-label={m.input_permission_control({ setting: permissions.buttonLabel })}
                aria-expanded={permissionMenuOpen}
                onclick={() => (permissionMenuOpen = !permissionMenuOpen)}
              >
                <PermissionIcon class="size-5 md:size-4 {permissions.state.selection === 'fullAccess' ? 'text-danger' : ''}" aria-hidden="true" />
              </button>
            </div>

            <ComposerToolbarSlot>
              {#if contextUsagePlacement === 'composer' && tokenUsage}
                <div class="pl-1"><ContextUsageIndicator {tokenUsage} {onCompact} /></div>
              {/if}
            </ComposerToolbarSlot>

            <ComposerToolbarSlot>
              {#if isPlanMode}
                <div class="pl-1">
                  <button
                    type="button"
                    class="{APP_COMPOSER_ICON_CONTROL_CLASS} group/plan-mode md:w-auto md:gap-1.5 md:px-2 md:text-[13px] md:font-medium md:whitespace-nowrap"
                    title={m.input_disable_plan_mode()}
                    aria-label={m.input_disable_plan_mode()}
                    onclick={() => (isPlanMode = false)}
                  >
                    <span class="relative flex size-5 shrink-0 items-center justify-center md:size-4" aria-hidden="true">
                      <FilePenLine
                        class="size-full motion-safe:transition-opacity group-hover/plan-mode:opacity-0"
                      />
                      <X
                        class="absolute size-full opacity-0 motion-safe:transition-opacity group-hover/plan-mode:opacity-100"
                      />
                    </span>
                    <span class="hidden md:inline">{m.input_plan_mode()}</span>
                  </button>
                </div>
              {/if}
            </ComposerToolbarSlot>
          </div>

          <ComposerSubmitButtons
            managingQueue={queueManagementMode.type === 'managing'}
            editingHistory={historyMessageEditMode.type === 'editing'}
            primaryAction={isInterruptAction ? 'stop' : isContinueAction ? 'continue' : 'send'}
            {isQueueAction}
            {isPrimaryDisabled}
            isEmpty={isSubmissionEmpty}
            {isRunning}
            {canSend}
            {isSubmitting}
            {keepEditorFocusOnSendPress}
            handleSteer={() => handleSend('steer')}
            {handlePrimaryAction}
          />
        </div>
      </div>
    </ComposerSurface>
  </div>
{/if}

{#if nativeEditorHost.available}
  <ComposerMoreActions
    layout="native"
    bind:open={isPlusPopoverOpen}
    planMode={isPlanMode}
    onTogglePlan={togglePlanMode}
    onPick={canAttach ? attachments.pick : undefined}
    onSketch={canAttach ? openSketch : undefined}
  />
{/if}

<AdaptivePopover
  isOpen={permissionMenuOpen}
  label={m.input_permission_title()}
  presentation={nativeEditorHost.available ? 'sheet' : 'adaptive'}
  align="center"
  onClose={() => (permissionMenuOpen = false)}
  exclude={[permissionTrigger]}
  portalAnchor={permissionTrigger}
  popoverClass="mb-2 w-52 max-w-[calc(100vw-2rem)] p-[var(--menu-inset)]"
>
  {#snippet children(form)}
    <ComposerPermissionMenu
      {form}
      selection={permissions.state.selection}
      availability={permissions.availability}
      onSelect={(mode) => permissions.choose(mode, () => (permissionMenuOpen = false))}
    />
  {/snippet}
</AdaptivePopover>

<style>
  .composer-editor-scroll {
    max-block-size: min(16rem, var(--composer-ime-height-limit, 16rem));
  }

  .lexical-editor:focus:empty:global([data-composer-empty-caret]),
  .lexical-editor:focus:has(> :global([data-composer-empty-caret])) {
    caret-color: transparent;
  }

  .lexical-editor:focus:empty:global([data-composer-empty-caret]),
  .lexical-editor:focus > :global([data-composer-empty-caret]) {
    position: relative;
  }

  .lexical-editor:focus:empty:global([data-composer-empty-caret])::after,
  .lexical-editor:focus > :global([data-composer-empty-caret])::after {
    content: '';
    position: absolute;
    inset-block: 0.125em;
    inset-inline-start: 0;
    inline-size: 2px;
    border-radius: 1px;
    background: var(--color-accent);
    pointer-events: none;
  }

  /* 空编辑器没有段落行盒，光标对齐编辑器内边距与提示词的第一行。 */
  .lexical-editor:focus:empty:global([data-composer-empty-caret])::after {
    inset-block: calc(0.25rem + 0.125em) auto;
    block-size: 1.25em;
  }

  @media (prefers-reduced-motion: no-preference) {
    .lexical-editor:focus:empty:global([data-composer-empty-caret])::after,
    .lexical-editor:focus > :global([data-composer-empty-caret])::after {
      animation: composer-caret-blink 1.1s step-end 0.55s infinite;
    }
  }

  @keyframes composer-caret-blink {
    50% { opacity: 0; }
  }

  :global(.lexical-editor p) {
    margin: 0;
    position: relative;
    line-height: 1.5;
  }

  :global(.lexical-editor .composer-quote) {
    margin-block: 0.25rem;
    padding-inline-start: 0.625rem;
    border-inline-start: 2px solid var(--color-border-strong);
    color: var(--color-text-secondary);
  }
</style>
