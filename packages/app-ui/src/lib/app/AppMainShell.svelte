<script lang="ts">
  import { onMount, setContext, untrack } from 'svelte';
  import { AppPluginServiceKey } from '@ririv/app-plugin-runtime';
  import { openSession } from "$lib/navigation/openSession";
  import { nativeEditorHost } from "$lib/bridge/nativeEditor.svelte";
  import { motionDurationMs, shellPageTransition, viewPageEnter, viewPageLeave } from "$lib/navigation/viewTransition";
  import type { TransitionConfig } from "svelte/transition";
  import { DOCK_PANEL_SPLIT_MEDIA_QUERY, SPLIT_LAYOUT_MEDIA_QUERY } from "$lib/viewport/layoutMode";
  import type { LayoutMode } from "$lib/viewport/layoutMode";
  import Sidebar from "$lib/components/sidebar/Sidebar.svelte";
  import ChatArea from "$lib/components/chat/ChatArea.svelte";
  import SettingsView from "../../views/settings/SettingsView.svelte";
  import PluginsView from "../../views/PluginsView.svelte";
  import DesktopSettingsWindow from "../../views/settings/DesktopSettingsWindow.svelte";
  import SidebarSplitShell from "$lib/components/layout/SidebarSplitShell.svelte";
  import { MessageContainer, useMediaQuery } from "@ririv/shared-kit-svelte";
  import { appView, AppViewType } from "$lib/stores/appState.svelte";
  import { settings } from "$lib/stores/settings.svelte";
  import { composerPetRuntime } from "$lib/viewport/composerPet";
  import { sharedMessageStore } from "$lib/stores/sharedMessageStore.svelte";
  import type { RightPanelInputMode } from "$lib/plugins/rightPanels";
  import { isMock } from "$lib/bridge/mockMode";
  import MainContentBackgroundSlot from "$lib/components/plugins/slots/MainContentBackgroundSlot.svelte";
  import NavigationPageBackdrop from '$lib/components/ui/NavigationPageBackdrop.svelte';
  import { useBackSwipeLayers } from '$lib/navigation/backSwipePresentation.svelte';
  import type { AppRuntime } from './appRuntime.svelte';
  import type { AppStartup } from './appStartup.svelte';
  import type { AppPageState } from './appPageState.svelte';
  import type { AppProjects } from './appProjects.svelte';
  import type { AppFloatingSurfaces } from './appFloatingSurfaces.svelte';
  import type { ConversationStatuses } from '$lib/navigation/conversationStatuses.svelte';
  import { createAppRightPanels } from './appRightPanels.svelte';
  import { createAppPluginSettings } from './appPluginSettings.svelte';
  import AppRightDock from './AppRightDock.svelte';
  import ChatFilePreviewPanel from './ChatFilePreviewPanel.svelte';
  import ConversationReferenceDragOverlay from '$lib/components/chat/input/composer/surface/ConversationReferenceDragOverlay.svelte';
  import ComposerSketch from '$lib/components/chat/input/composer/controls/ComposerSketch.svelte';
  import { composerDocument } from '$lib/components/chat/input/composer/editor/composerDrafts';
  import { composerSketchDialog } from '$lib/components/chat/input/composer/sketchDraft.svelte';
  import {
    CONVERSATION_REFERENCE_DRAG_CONTEXT,
    createConversationReferenceDrag,
  } from '$lib/navigation/conversationReferenceDrag.svelte';

  const referenceDrag = setContext(CONVERSATION_REFERENCE_DRAG_CONTEXT, createConversationReferenceDrag());

  let { runtime, startup, page, projects, floating, mockRightPanelInputMode, conversationStatuses }: {
    runtime: AppRuntime;
    startup: AppStartup;
    page: AppPageState;
    projects: AppProjects;
    floating: AppFloatingSurfaces;
    conversationStatuses: ConversationStatuses;
    mockRightPanelInputMode: RightPanelInputMode | 'system';
  } = $props();

  const { client, pluginRuntime } = $derived(runtime);
  const activeSessionId = $derived(client.navigation.activeThreadId);
  const activeSession = $derived(activeSessionId ? page.current[activeSessionId] : null);
  const workspaces = $derived(projects.workspaces);
  const newSessionIntent = $derived(projects.newSessionIntent);
  const pluginStartup = $derived(runtime.pluginStartup);
  const showWorkspaceSurface = $derived(floating.showWorkspaceSurface);
  $effect.pre(() => {
    // 悬浮窗属于打开它的会话，不随应用导航带入其它页面。
    void activeSessionId;
    void appView.current;
    void showWorkspaceSurface;
    void floating.compactPresentation;
    untrack(() => runtime.dictionaryWindow.close());
  });
  const filePreview = $derived(runtime.chatFilePreview);
  const filePreviewState = $derived(filePreview.state);
  const filePreviewOpen = $derived(filePreviewState.type !== 'closed');
  const filePreviewContribution = $derived.by(() => {
    void startup.pluginRevision;
    return pluginRuntime.contributions.getPreview(AppPluginServiceKey.FilePreview);
  });
  $effect(() => {
    if (filePreviewState.type !== 'closed' && (
      appView.current !== AppViewType.Chat || showWorkspaceSurface ||
      activeSessionId !== filePreviewState.threadId
    )) filePreview.close();
  });
  $effect(() => {
    const key = composerSketchDialog.key;
    if (key === null) return;
    const project = newSessionIntent.type === 'project' ? newSessionIntent.projectId : null;
    if (appView.current !== AppViewType.Chat || showWorkspaceSurface ||
      key !== composerDocument(activeSessionId, project)) composerSketchDialog.close();
  });

  function openConversation(threadId: string) {
    openSession(client, threadId);
  }
  const taskTrackAppearance = $derived.by(() => {
    void startup.pluginRevision;
    if (pluginStartup.type !== 'ready') return undefined;
    return pluginRuntime.contributions.getTaskTrackAppearance()?.create;
  });

  let showSidebar = $state(false);
  let desktopSidebarOpen = $state(true);
  let chatDrawerGestureTarget = $state<HTMLDivElement>();

  function openConversationSidebar() {
    showSidebar = true;
    desktopSidebarOpen = true;
  }
  // 右侧面板在窄屏是整屏覆盖，转场方向要跟着它自己的断点走。
  const dockPanelSplit = useMediaQuery(DOCK_PANEL_SPLIT_MEDIA_QUERY);
  const splitLayout = useMediaQuery(SPLIT_LAYOUT_MEDIA_QUERY);
  const layout = $derived<LayoutMode>(splitLayout.matches ? 'split' : 'stacked');
  const pageMotion = $derived({
    direction: appView.navDirection,
    animation: appView.navigationAnimation,
    layout,
  });
  let stackedPageDurationMs = $state<number>();
  onMount(() => {
    // 页面挂载后预读整页动效时长，不能在新旧页面交接时强制刷新样式树。
    stackedPageDurationMs = motionDurationMs('--motion-slow');
  });
  // any-pointer 会汇报所有可用的指针，两种精度可同时匹配；不依赖主要指针或窗口宽度。
  const coarsePointer = useMediaQuery('(any-pointer: coarse)');
  const finePointer = useMediaQuery('(any-pointer: fine)');
  let rightPanelInputMode = $derived<RightPanelInputMode>(
    isMock && mockRightPanelInputMode !== 'system'
      ? mockRightPanelInputMode
      : !coarsePointer.matches
        ? 'pointer'
        : finePointer.matches
          ? 'hybrid'
          : 'touch',
  );

  // 窄屏设置和插件都是覆盖主界面的整页入口；侧栏和遮罩一起留在旧页内。
  const shellPage = $derived(
    !showWorkspaceSurface && layout === 'stacked' && appView.current !== AppViewType.Chat
      ? appView.current
      : 'main',
  );
  const shellKind = $derived(floating.compactPresentation ? 'compact' : shellPage);
  let shellStack = $state<HTMLDivElement>();
  const shellBackSwipe = useBackSwipeLayers(() => shellStack, () =>
    shellKind !== 'main' && shellKind !== 'compact' &&
      (appView.parentRoute?.type === 'chat' || appView.parentRoute?.type === 'conversation'),
  );
  const previewChat = $derived(shellBackSwipe.visible && shellPage !== 'main');
  const shellMotion = $derived({
    ...pageMotion,
    animation: shellBackSwipe.active ? 'interactive' as const : pageMotion.animation,
    durationMs: layout === 'stacked' ? stackedPageDurationMs : undefined,
  });
  /**
   * 副屏呈现由宿主切换，不让聊天外壳跟着旧路由方向推入或滑出。
   */
  let shellSwitchInvolvesCompact = false;
  let previousShellKind: typeof shellKind | undefined;
  // 必须在 DOM 更新前记下，外壳分支的转场在 DOM 更新时读取它。
  $effect.pre(() => {
    const kind = shellKind;
    shellSwitchInvolvesCompact = previousShellKind === 'compact' || kind === 'compact';
    previousShellKind = kind;
  });

  function shellEnter(node: Element, params: Parameters<typeof viewPageEnter>[1]): TransitionConfig {
    return shellSwitchInvolvesCompact ? { duration: 0 } : shellPageTransition(node, params, 'enter');
  }

  function shellLeave(node: Element, params: Parameters<typeof viewPageLeave>[1]): TransitionConfig {
    return shellSwitchInvolvesCompact ? { duration: 0 } : shellPageTransition(node, params, 'leave');
  }

  // 应用服务由组合根持有，此处只创建一次控制器，界面状态由其内部响应式读取。
  const dock = untrack(() =>
    createAppRightPanels(runtime, startup, {
      readSession: () => activeSession,
      readInputMode: () => rightPanelInputMode,
      canSwipeOpen: () =>
        appView.current === AppViewType.Chat &&
        nativeEditorHost.webOverlayDepth === 0 &&
        (!showSidebar || splitLayout.matches),
    }),
  );
  const pluginSettings = untrack(() => createAppPluginSettings(runtime, startup));
</script>

{#snippet plugins(pageLayout: LayoutMode)}
  <PluginsView
    layout={pageLayout}
    appPlugins={pluginSettings.items}
    visualLayerOrderGroups={pluginSettings.visualLayerOrderGroups}
    appPluginsAvailable={pluginSettings.available}
    onToggleAppPlugin={pluginSettings.toggleAppPlugin}
    onConfigureAppPlugin={pluginSettings.configureAppPlugin}
    onMoveVisualLayer={pluginSettings.moveVisualLayer}
  />
{/snippet}

{#snippet mainLayout()}
    <SidebarSplitShell bind:desktopSidebarOpen>
      {#snippet sidebar()}
        <Sidebar
          {activeSessionId}
          sessionListView={page.sessionListView}
          sessions={page.sessionOverview}
          {conversationStatuses}
          {workspaces}
          onCreateWorkspace={projects.openCreate}
          onEditWorkspace={projects.editProject}
          onRemoveWorkspace={projects.removeWorkspace}
          onOpenSession={openConversation}
          onSessionListViewChange={page.setSessionListView}
          {showSidebar}
          bind:desktopSidebarOpen
          closeSidebar={() => (showSidebar = false)}
          openSidebar={openConversationSidebar}
          edgeGestureTarget={appView.current === AppViewType.Chat &&
          nativeEditorHost.webOverlayDepth === 0 &&
          appView.rightPanel.status !== 'open'
            ? chatDrawerGestureTarget
            : undefined}
          onStartNewSession={projects.startNewSession}
        />
      {/snippet}

      {#snippet content()}
        <div class="app-keyboard-content relative flex min-w-0 flex-1">
          {#if pluginStartup.type === 'ready'}
            <MainContentBackgroundSlot />
          {/if}
          {#if !showWorkspaceSurface}<MessageContainer store={sharedMessageStore} />{/if}
          {#if layout === 'split' && appView.current === AppViewType.Plugins}
            <div
              class="flex min-w-0 flex-1"
              in:viewPageEnter={pageMotion}
              out:viewPageLeave={pageMotion}
            >
              {@render plugins('split')}
            </div>
          {:else}
            <div
              bind:this={chatDrawerGestureTarget}
              class="flex min-w-0 flex-1 max-md:[touch-action:pan-y_pinch-zoom]"
              style:--chat-scrollbar-safe-right={dockPanelSplit.matches && (filePreviewOpen ||
              (pluginStartup.type === 'ready' && appView.rightPanel.status === 'open'))
                ? '0px'
                : undefined}
              in:viewPageEnter={pageMotion}
              out:viewPageLeave={pageMotion}
            >
              <ChatArea
                {layout}
                showComposerPet={$composerPetRuntime && settings.composerPetEnabled
                  && appView.current === AppViewType.Chat
                  && appView.rightPanel.status !== 'open'}
                {activeSessionId}
                {taskTrackAppearance}
                session={activeSession}
                subagentTrack={page.subagentTrack}
                sessionOverview={page.sessionOverview}
                {newSessionIntent}
                {workspaces}
                onNewSessionIntentChange={projects.selectDraftProject}
                onQuickCreateProject={projects.openQuickCreate}
                onOpenSession={openConversation}
                {desktopSidebarOpen}
                rightPanel={dock.control}
                onOpenSidebar={openConversationSidebar}
              />
            </div>
          {/if}

          {#if !filePreviewOpen}
            <AppRightDock {dock} split={dockPanelSplit.matches} {pluginStartup} />
          {/if}
          <ChatFilePreviewPanel state={filePreviewState} preview={filePreviewContribution}
            layout={dockPanelSplit.matches ? 'side' : 'fullscreen'} onClose={filePreview.close} />
        </div>
      {/snippet}
    </SidebarSplitShell>
    {#if layout === 'split' && !showWorkspaceSurface && appView.current === AppViewType.Settings}
      <DesktopSettingsWindow onClose={() => appView.switchToChat()}>
        <SettingsView layout="split" />
      </DesktopSettingsWindow>
    {/if}
{/snippet}

<div bind:this={shellStack} class="relative flex min-h-0 min-w-0 flex-1">
  <NavigationPageBackdrop visible={shellPage !== 'main'} motion={shellMotion} preview={previewChat} />

  <!-- 按页保留离场分支，返回时不把设置或插件内容提前换成下一页。 -->
  {#each previewChat ? ['main' as const, shellPage] : [shellPage] as surface (surface)}
    <div
      data-back-swipe-layer={previewChat ? (surface === 'main' ? 'back' : 'front') : undefined}
      class={['flex min-w-0 flex-1', surface !== 'main' && 'app-keyboard-content relative']}
      class:opacity-0={surface === 'main' && showWorkspaceSurface}
      inert={surface === 'main' && (showWorkspaceSurface || previewChat)}
      in:shellEnter={shellMotion}
      out:shellLeave={shellMotion}
      onintroend={(event) => event.currentTarget.removeAttribute('data-shell-motion-layer')}
    >
      <div class="contents" data-back-swipe-content={previewChat && surface === 'main' ? '' : undefined}>
        {#if surface === 'main'}
          {@render mainLayout()}
        {:else}
          {#if pluginStartup.type === 'ready'}
            <MainContentBackgroundSlot />
          {/if}
          {#if surface === AppViewType.Settings}
            <SettingsView layout="stacked" />
          {:else}
            {@render plugins('stacked')}
          {/if}
          <MessageContainer store={sharedMessageStore} />
        {/if}
      </div>
    </div>
  {/each}
</div>

{#if referenceDrag.state.type !== 'idle'}
  <ConversationReferenceDragOverlay gesture={referenceDrag.state} onPreviewEnd={referenceDrag.finishPreview} />
{/if}

<ComposerSketch presentation={splitLayout.matches && !floating.compactPresentation ? 'desktop' : 'compact'} />
