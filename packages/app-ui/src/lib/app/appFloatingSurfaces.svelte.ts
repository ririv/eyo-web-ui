import { onMount, setContext, untrack } from "svelte";
import { nativeEditorHost } from "$lib/bridge/nativeEditor.svelte";
import { FLOATING_REPLY_READ_CONTEXT, FloatingReplyReadState } from "$lib/components/agent-viewport/floatingReplyReadState";
import { resolveFloatingSurface } from "$lib/viewport/floatingSurface";
import { createViewportThreadSelection } from "$lib/viewport/viewportThreadSelection";
import { phoneFloating, floatingAssistantRpc } from "$lib/bridge/phoneFloating.svelte";
import { appView, AppViewType } from "$lib/stores/appState.svelte";
import { sharedMessageStore } from "$lib/stores/sharedMessageStore.svelte";
import { safeErrorKind } from "@ririv/shared-kit";
import { agentViewport } from "$lib/viewport/agentViewport.svelte";
import * as m from "$lib/paraglide/messages.js";
import { isMock } from "$lib/bridge/mockMode";
import type { AppRuntime } from './appRuntime.svelte';
import type { AppStartup } from './appStartup.svelte';
import type { AppPageState } from './appPageState.svelte';

/** 组合副屏和悬浮助手的呈现与待办焦点；未经宿主确认不改变原生布局。 */
export function createAppFloatingSurfaces(
  runtime: AppRuntime,
  page: AppPageState,
  startup: () => AppStartup,
) {
  const { client, hostExecutionApproval, phoneControlApproval } = runtime;
  const activeSessionId = $derived(client.navigation.activeThreadId);

  let compactPresentation = $derived.by(() => {
    const hostState = agentViewport.state;
    if (hostState.type !== 'available') return null;
    return hostState.presentation.type === 'workspace' ? hostState.presentation : null;
  });
  const mockViewportPresentation = $derived.by(() => {
    const host = agentViewport.state;
    if (!isMock || nativeEditorHost.floatingChat || host.type !== 'available') return null;
    return host.presentation.type === 'windowed' || host.presentation.type === 'workspace'
      ? host.presentation : null;
  });
  // 跨应用真机窗口归 Android；此处只保留浏览器 Mock 的呈现。
  const phoneRequest = $derived(isMock && !nativeEditorHost.floatingChat && phoneFloating.state.type === 'open'
    ? phoneFloating.state : null);
  const floatingSurface = $derived(resolveFloatingSurface(compactPresentation, phoneRequest));
  const phonePresentation = $derived(
    floatingSurface.type === 'phone' ? floatingSurface.value : null,
  );
  const showWorkspaceSurface = $derived(compactPresentation !== null && phonePresentation === null);
  $effect(() => {
    nativeEditorHost.mainChatCovered = showWorkspaceSurface;
    return () => { nativeEditorHost.mainChatCovered = false; };
  });
  const floatingReplyRead = setContext(FLOATING_REPLY_READ_CONTEXT, new FloatingReplyReadState());
  let pageVisible = $state(!document.hidden);
  onMount(() => {
    function syncVisibility() { pageVisible = !document.hidden; }
    document.addEventListener('visibilitychange', syncVisibility);
    return () => document.removeEventListener('visibilitychange', syncVisibility);
  });
  $effect(() => {
    if (!nativeEditorHost.floatingChat) return;
    // 只在主聊天实际可见时标记已读；后台同步会话不代表用户已阅读。
    const mainRead = pageVisible && appView.current === AppViewType.Chat &&
      !compactPresentation && !phonePresentation?.background ? activeSessionId : null;
    floatingReplyRead.observe(page.replyReadSessions, mainRead);
  });
  const compactUi = $derived(!!compactPresentation);
  let restoredAssistant = false;
  $effect(() => {
    if (!startup().initialized || !nativeEditorHost.floatingChat) return;
    // 有未完成的引导时先显示引导；不能刚挂上欢迎页就被自动恢复的悬浮助手替换。
    if (!isMock && !startup().hasCompletedWelcome) return;
    // 副屏占用原生呈现期间不恢复常驻助手；退出副屏后按原偏好重新恢复，不改用户开关。
    if (compactPresentation) {
      restoredAssistant = false;
      return;
    }
    if (restoredAssistant) return;
    restoredAssistant = true;
    void floatingAssistantRpc({ action: 'restore' }).catch((error) => {
      console.error('恢复悬浮助手失败', safeErrorKind(error));
      sharedMessageStore.error(m.floating_assistant_failed());
    });
  });
  const phonePreparation = $derived<
    | { type: 'idle' }
    | { type: 'ready'; requestId: number; threadId: string | null }
  >(phoneRequest
    ? { type: 'ready', requestId: phoneRequest.requestId, threadId: activeSessionId }
    : { type: 'idle' });
  $effect(() => {
    if (!startup().initialized) return;
    const primary = activeSessionId;
    const android = client.getPlatformOs() === 'android';
    const floating = compactPresentation?.threadId ?? (
      phonePreparation.type === 'ready' && phonePreparation.requestId === phonePresentation?.requestId
        ? phonePreparation.threadId : null
    );
    // 订阅窗口的两个目标，不订阅待办读取结果本身。
    untrack(() => {
      hostExecutionApproval.focus(android ? primary : null, android ? floating : null);
      phoneControlApproval.focus(android ? primary : null, android ? floating : null);
    });
  });
  const syncViewportThread = createViewportThreadSelection((threadId) => {
    void client
      .rpc('i-platform/workspace/thread/select', { threadId })
      .catch((error) => console.error('同步副屏会话失败', safeErrorKind(error)));
  });
  $effect(() => {
    syncViewportThread(startup().initialized && agentViewport.state.type === 'available'
      ? { type: 'selected', threadId: activeSessionId }
      : { type: 'inactive' });
  });

  return {
    get compactUi() { return compactUi; },
    get compactPresentation() { return compactPresentation; },
    get mockViewportPresentation() { return mockViewportPresentation; },
    get phonePresentation() { return phonePresentation; },
    get phonePreparation() { return phonePreparation; },
    get showWorkspaceSurface() { return showWorkspaceSurface; },
  };
}

export type AppFloatingSurfaces = ReturnType<typeof createAppFloatingSurfaces>;
