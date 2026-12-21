<script lang="ts">
  import { AppListRow } from '@ririv/shared-kit-svelte';
  import type {
    ComposerSubmission,
    ConversationSubmissionOptions,
    ConversationSendFailure,
  } from '../chat/conversation/conversationSubmission.svelte';
  import InputArea from '../chat/input/InputArea.svelte';
  import ChatSidebarHeader from '../chat/conversation/ChatSidebarHeader.svelte';
  import * as m from '$lib/paraglide/messages.js';
  import { APP_CHAT_COLUMN_WIDTH_CLASS } from '$lib/styles/appControls';
  import type { NewSessionIntent, SessionOverviewIndex, WorkspaceItem } from '$lib/types';
  import { landingRecentSessions } from './recentSessions';
  import type { LayoutMode } from '$lib/viewport/layoutMode';

  let {
    layout,
    onOpenSidebar,
    onsend,
    sendFailure,
    sessions,
    workspaces,
    newSessionIntent,
    onNewSessionIntentChange,
    onQuickCreateProject,
    onOpenSession,
    showComposerPet,
  }: {
    layout: LayoutMode;
    onOpenSidebar: () => void;
    sessions: SessionOverviewIndex;
    workspaces: WorkspaceItem[];
    newSessionIntent: NewSessionIntent;
    onNewSessionIntentChange?: (intent: NewSessionIntent) => void;
    onQuickCreateProject?: () => void;
    onOpenSession: (threadId: string) => void;
    showComposerPet: boolean;
    sendFailure: ConversationSendFailure | null;
    onsend: (
      submission: ComposerSubmission,
      options?: ConversationSubmissionOptions,
    ) => boolean | Promise<boolean>;
  } = $props();


  const intentWorkspace = $derived.by(() => {
    const intent = newSessionIntent;
    if (intent.type === 'default') return null;
    return workspaces.find((item) => item.id === intent.projectId) ?? null;
  });
  const greeting = $derived(
    intentWorkspace
      ? m.landing_greeting_workspace({ workspace: intentWorkspace.name })
      : m.landing_greeting(),
  );
  const recentSessions = $derived(
    landingRecentSessions(
      Object.values(sessions).map((session) => session.sessionItem),
      newSessionIntent,
    ),
  );
</script>

<div class="relative flex min-h-0 flex-1 flex-col">
  <ChatSidebarHeader class="absolute inset-x-0 top-0" {onOpenSidebar} />

  <div class="chat-layout-gutter flex min-h-0 flex-1 flex-col">
    <!--
      手机端输入框贴底便于单手输入，问候与最近任务居中；
      桌面端三者作为一组整体垂直居中。用 order 切换，保证输入框只有一个实例。
    -->
    <div class="mx-auto flex min-h-0 w-full flex-1 flex-col pt-[var(--app-safe-area-top)] md:pt-0 {APP_CHAT_COLUMN_WIDTH_CLASS}">
      <div class="order-1 min-h-6 flex-1" data-keyboard-spacer></div>

      <h1
        class="order-2 px-2 pb-4 text-center text-2xl font-semibold tracking-tight text-text-primary md:pb-6"
        data-keyboard-shift="layout"
      >
        {greeting}
      </h1>

      <div
        class="pb-composer-safe order-5 w-full flex-none pt-2 md:order-3 md:pb-0"
        data-ios-keyboard-inset
        data-keyboard-shift={layout === 'stacked' ? 'bottom' : 'layout'}
      >
        <InputArea
          followPointer
          {showComposerPet}
          {onsend}
          {sendFailure}
          {workspaces}
          {newSessionIntent}
          {onNewSessionIntentChange}
          {onQuickCreateProject}
        />
      </div>

      {#if recentSessions.length > 0}
        <section class="order-3 w-full px-1 md:order-4 md:pt-6" data-keyboard-shift="layout" data-keyboard-recent>
          <h2 class="px-2.5 pb-1 text-xs font-medium text-text-muted">
            {m.landing_recent_sessions()}
          </h2>
          <ul class="flex flex-col">
            {#each recentSessions as session (session.threadId)}
              <li>
                <AppListRow onclick={() => onOpenSession(session.threadId)}>
                  <span class="block truncate">{session.title}</span>
                </AppListRow>
              </li>
            {/each}
          </ul>
        </section>
      {/if}

      <div class="order-4 min-h-6 flex-1 md:order-5"></div>
    </div>
  </div>
</div>

<style>
  /* 宿主缩短可用高度后，优先让最近任务内部滚动，不能把输入栏挤到键盘后面。 */
  :global([data-host-ime]) [data-keyboard-recent] {
    min-height: 0;
    overflow-y: auto;
  }
</style>
