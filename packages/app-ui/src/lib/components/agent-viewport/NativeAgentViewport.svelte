<script lang="ts">
  import { getContext, onMount } from 'svelte';
  import { safeErrorKind } from '@ririv/shared-kit';
  import { BRIDGE_CONTEXT_KEY, type BridgeClient } from '$lib/appServer';
  import { callNativeUiHost } from '$lib/appServer/runtime/dispatcher';
  import type { SessionOverviewIndex, SessionStatePayload } from '$lib/types';
  import type {
    AgentViewportPanel,
    AgentViewportSurface,
  } from '$lib/viewport/agentViewport.svelte';
  import { threadDisplayLabel } from '$lib/navigation/threadBreadcrumbs';
  import type { ConversationStatuses } from '$lib/navigation/conversationStatuses.svelte';
  import { compareSessionRecency } from '$lib/appServer/runtime/session-recency';
  import { allowsDirectInput } from '$lib/subagents/directInput';
  import {
    floatingChatRpc,
    subscribeFloatingChat,
    type FloatingChatEvent,
  } from '$lib/bridge/nativeFloatingChat';
  import { observeNativePalette, type NativePalette } from '$lib/bridge/nativeTheme';
  import type { ApprovalCodePalette } from '$lib/theme/approvalCodePalette';
  import { setViewportGeometryOwner } from '$lib/viewport/hostIme';
  import { sharedMessageStore } from '$lib/stores/sharedMessageStore.svelte';
  import * as m from '$lib/paraglide/messages.js';
  import NativeAgentViewportComposer from './NativeAgentViewportComposer.svelte';
  import { createFloatingReplyPlayback } from './floatingReplyPlayback';
  import {
    FLOATING_REPLY_READ_CONTEXT,
    type FloatingReplyReadState,
  } from './floatingReplyReadState';
  let {
    threadId,
    session,
    sessionOverview,
    conversationStatuses,
    panel,
    surface,
    onNewConversation,
  }: {
    threadId: string | null;
    session: SessionStatePayload | null;
    sessionOverview: SessionOverviewIndex;
    conversationStatuses: ConversationStatuses;
    panel: AgentViewportPanel;
    surface: AgentViewportSurface;
    onNewConversation: () => void;
  } = $props();
  const bridge = getContext<BridgeClient>(BRIDGE_CONTEXT_KEY);
  const replyRead = getContext<FloatingReplyReadState>(FLOATING_REPLY_READ_CONTEXT);
  const surfaceId = $props.id();
  let palette = $state<NativePalette | null>(null);
  let commandPalette = $state<ApprovalCodePalette | null>(null);
  // 悬浮助手可在同一呈现内切换会话，草稿按会话保留，避免串到新会话。
  let drafts = $state<Record<string, string>>({});
  let mounted = $state(false);
  let composerReady = $state(false);
  let feedbackThread = $state<string | null>(null);
  let feedbackFocusThread = $state<string | null>(null);
  let composer = $state<NativeAgentViewportComposer>();
  const replyPlayback = createFloatingReplyPlayback(replyRead);
  const selectedOverview = $derived(threadId === null ? undefined : sessionOverview[threadId]);
  const inputMode = $derived(
    !selectedOverview ? 'unavailable' : allowsDirectInput(selectedOverview.sessionItem) ? 'compose' : 'readOnly',
  );
  const projection = $derived(
    palette && commandPalette
      ? JSON.stringify({
          action: 'configure',
          surfaceId,
          presentation: 'workspace',
          conversation: threadId === null ? { type: 'unselected' } : { type: 'thread', threadId },
          conversations: Object.values(sessionOverview)
            .sort((a, b) => compareSessionRecency(a.sessionItem, b.sessionItem, 'desc'))
            .map((item) => ({
              id: item.sessionItem.threadId,
              title: threadDisplayLabel(item),
              status: conversationStatuses.statusFor(item.sessionItem.threadId),
            })),
          panel,
          hasTurnContent: false,
          title:
            threadId === null
              ? m.floating_assistant_choose_conversation()
              : (selectedOverview ? threadDisplayLabel(selectedOverview) : m.agent_viewport_loading_session()),
          inputMode,
          running: selectedOverview?.agentTurnRunning ?? false,
          colors: palette,
          commandColors: commandPalette,
          labels: {
            open: m.agent_viewport_expand_composer(),
            expand: m.agent_viewport_current_turn_expand(),
            collapse: m.agent_viewport_current_turn_collapse(),
            minimize: m.agent_viewport_minimize(),
            full: m.agent_viewport_open_chat(),
            menu: m.agent_viewport_card_menu(),
            external: m.agent_viewport_float_external(),
            running: m.agent_viewport_composer_running(),
            pending: m.sidebar_filter_pending(),
            unread: m.agent_viewport_unread(),
            readOnly: m.chat_subagent_read_only(),
          },
        })
      : null,
  );
  function report(error: unknown) {
    console.error('原生浮窗操作失败', safeErrorKind(error));
    sharedMessageStore.error(m.agent_viewport_panel_failed());
    void floatingChatRpc({
      action: 'error',
      surfaceId,
      message: m.agent_viewport_panel_failed(),
    }).catch((error) => console.error('原生错误提示发送失败', safeErrorKind(error)));
  }
  async function returnChat() {
    if (threadId === null) throw new Error('副屏没有绑定会话');
    await bridge.rpc('i-platform/workspace/layout/set', { threadId, layout: 'windowed' });
  }
  async function action(event: FloatingChatEvent) {
    if (event.type === 'panel') {
      let accepted = false;
      try {
        await bridge.rpc('i-platform/workspace/panel/set', { threadId, panel: event.panel });
        accepted = true;
      } catch (error) {
        report(error);
      } finally {
        await floatingChatRpc({
          action: 'complete',
          surfaceId,
          requestId: event.requestId,
          accepted,
        }).catch(report);
      }
    } else if (event.type === 'fileFeedback') {
      // 宿主已经完成取消；网页只恢复当前会话的反馈输入，不接触审批表单或决定。
      if (threadId === event.threadId) {
        feedbackThread = event.threadId;
        feedbackFocusThread = event.threadId;
      }
    } else if (event.type === 'returnChat') await returnChat();
    else if (event.type === 'newConversation') {
      await returnChat();
      onNewConversation();
    }
    else if (event.type === 'selectConversation') {
      // 副屏归属当前会话；切换聊天时先返回主会话，不能让新会话控制旧会话的页面。
      await returnChat();
      await bridge.openSession(event.threadId);
    }
  }
  $effect(() => {
    const target = feedbackFocusThread;
    const editor = composer;
    if (!target || target !== threadId || !composerReady || !editor) return;
    feedbackFocusThread = null;
    void editor.focus().catch(report);
  });
  onMount(() => {
    const inWorkspace = true;
    const removeTheme = observeNativePalette((value, command) => {
      palette = value;
      commandPalette = command;
    });
    const unsubscribe = subscribeFloatingChat(surfaceId, (event) => {
      void action(event).catch(report);
    });
    if (inWorkspace) {
      document.documentElement.classList.add('agent-viewport-overlay');
      document.body.classList.add('agent-viewport-overlay');
      setViewportGeometryOwner('nativeFloating');
    }
    mounted = true;
    return () => {
      mounted = false;
      removeTheme();
      unsubscribe();
      void floatingChatRpc({ action: 'hide', surfaceId }).catch(report);
      if (inWorkspace) {
        setViewportGeometryOwner('web');
        document.documentElement.classList.remove('agent-viewport-overlay');
        document.body.classList.remove('agent-viewport-overlay');
      }
    };
  });
  $effect(() => {
    if (!mounted || !palette || surface.type !== 'browser') return;
    // 原生页面栏只接收主题与文案；URL、导航状态和命令留在原生浏览器链路内。
    void callNativeUiHost('i-platform/workspace/browser/toolbar/configure', {
      colors: palette,
      labels: {
        back: m.agent_viewport_browser_back(),
        forward: m.agent_viewport_browser_forward(),
        reload: m.agent_viewport_browser_reload(),
        stop: m.agent_viewport_browser_stop(),
        address: m.agent_viewport_browser_address(),
        commandFailed: m.agent_viewport_browser_command_failed(),
      },
    }).catch(report);
  });
  $effect(() => {
    if (!mounted || !projection) return;
    void floatingChatRpc(JSON.parse(projection)).catch(report);
  });
  $effect(() => {
    const selected = threadId;
    if (!mounted || !projection) return;
    const batch = replyPlayback(selected, session);
    if (selected !== null && batch)
      void floatingChatRpc({
        action: 'messages',
        surfaceId,
        threadId: selected,
        playback: batch.playback,
        messages: batch.messages.slice(-64),
      }).catch(report);
  });
</script>

{#if session && threadId !== null && inputMode === 'compose'}
  {#key threadId}
    <NativeAgentViewportComposer
      bind:this={composer}
      {threadId}
      {session}
      feedback={feedbackThread === threadId}
      value={drafts[threadId] ?? ''}
      onValueChange={(value) => {
        drafts[threadId] = value;
        if (value.trim() && feedbackThread === threadId) feedbackThread = null;
      }}
      onReady={() => (composerReady = true)}
    />
  {/key}
{:else if threadId !== null && session === null}
  <div class="p-4 text-sm text-text-muted">{m.agent_viewport_loading_session()}</div>
{/if}
