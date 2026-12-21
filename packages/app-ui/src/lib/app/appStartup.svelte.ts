import { onMount } from "svelte";
import { installSystemLocaleUpdates } from "$lib/startup/preferences";
import { conversationPresentation } from "$lib/appServer/runtime/conversationPresentation.svelte";
import { createPageSession } from "$lib/navigation/pageSession";
import { createAndroidConversationSelection } from "$lib/navigation/androidConversationSelection";
import { floatingAssistantRpc, floatingConversationFor, parseDisplayedConversation, phoneFloating } from "$lib/bridge/phoneFloating.svelte";
import { nativeEditorHost } from "$lib/bridge/nativeEditor.svelte";
import { createHostNavigation, installHostNavigation } from "$lib/navigation/hostBack";
import { installContentBackSwipe } from "$lib/navigation/contentBackSwipe";
import { provideBackSwipePresentation } from "$lib/navigation/backSwipePresentation.svelte";
import { AppPluginCapability } from "@ririv/app-plugin-runtime";
import { appView, AppViewType } from "$lib/stores/appState.svelte";
import { sharedMessageStore } from "$lib/stores/sharedMessageStore.svelte";
import { safeErrorKind } from "@ririv/shared-kit";
import { BridgeConnectionPhase, bridgeConnection } from "$lib/stores/bridgeConnection.svelte";
import { installViewportLayout } from "$lib/viewport/visualViewport";
import { installHostImeFocusTracking } from "$lib/viewport/hostIme";
import { agentViewport } from "$lib/viewport/agentViewport.svelte";
import { connectAgentViewportRoute } from "$lib/navigation/agentViewportRoute";
import { connectConversationLinks } from "$lib/navigation/conversationLink";
import { parseAppRoute } from "$lib/navigation/appRoute";
import * as m from "$lib/paraglide/messages.js";
import { isMock } from "$lib/bridge/mockMode";
import { MOCK_PREVIEW_SSH_SYSTEMS } from '$lib/bridge/mock/platform/sshStorage';
import type { ConnectedExecutionProvider } from '$lib/appServer/api/execution-providers';
import { MOCK_PRIMARY_THREAD_ID } from "$lib/bridge/mock/fixtures/threadIds";
import { type StartupScreenState } from "$lib/components/startup/StartupScreen.svelte";
import { initializeWelcomeState, writeWelcomeState, type WelcomeState, type WelcomeStep } from "$lib/startup/welcome";
import { traceStartup } from "$lib/startup/startupDiagnostics";
import { mockStartupPreview } from "$lib/components/debug/mockStartupPreview.svelte";
import { writeUiSlotOrder } from "$lib/plugins/uiSlotOrderPreferences";
import type { AppRuntime } from './appRuntime.svelte';
import type { AppPageState } from './appPageState.svelte';

type StartupOptions = {
  root: () => HTMLElement;
  welcomeBlocked: () => boolean;
  openAndroidDraft: () => void;
};

/** 页面启动、恢复和清理由同一个生命周期持有。 */
export function createAppStartup(runtime: AppRuntime, page: AppPageState, options: StartupOptions) {
  const backSwipePresentation = provideBackSwipePresentation();
  const {
    client, appPluginsEnabled, mockView, overlayStack, pluginRuntime, applicationPlugins,
    pluginInfrastructure, themeStartup, dynamicPluginRegistryHost,
    dynamicPluginApproval, uninstallDynamicPluginTools, sshExecutionApproval,
    executionEnvironmentService, hostExecutionApproval, phoneControlApproval, agentPluginBackground,
  } = runtime;

  let welcomeState = $state<WelcomeState | null>(null);
  let welcomeProviderId = $state<string | null>(null);
  let welcomePhoneMethodsExpanded = $state(false);

  let bootstrapState = $state<'loading' | 'ready' | 'failed'>('loading');
  let initialized = $derived(bootstrapState === 'ready');
  let applicationReady = $derived(
    initialized &&
      !(isMock && (mockStartupPreview.mode === 'loading' || mockStartupPreview.mode === 'failed')),
  );
  let startApplication: () => Promise<void>;
  // 仅用于区分同一文档内的根组件重建，不依赖安全上下文才能使用的 UUID API。
  const startupInstance = `${performance.timeOrigin}:${performance.now()}`;
  traceStartup({ type: 'root-created', instance: startupInstance });
  let viewportRoute: ReturnType<typeof connectAgentViewportRoute> | undefined;
  let conversationLinks: ReturnType<typeof connectConversationLinks> | undefined;
  $effect(() => {
    if (!initialized) return;
    void agentViewport.state;
    viewportRoute?.publish();
  });
  let pluginRevision = $state(0);
  let connectionMessage = $derived.by(() => {
    switch (bridgeConnection.phase) {
      case BridgeConnectionPhase.WaitingForWsAddress:
        return m.connection_waiting_for_ws_address();
      case BridgeConnectionPhase.ConnectingWs:
        return m.connection_connecting_ws();
      case BridgeConnectionPhase.InitializingBackend:
        return m.connection_initializing_backend();
      case BridgeConnectionPhase.EmbeddedBackendStartupFailed:
        return m.connection_backend_startup_failed();
      case BridgeConnectionPhase.WaitingForInitialState:
        return m.connection_waiting_for_initial_state();
      case BridgeConnectionPhase.Disconnected:
      case BridgeConnectionPhase.EmbeddedBackendDisconnected:
        return m.connection_disconnected();
      case BridgeConnectionPhase.WaitingForHostBridge:
      case BridgeConnectionPhase.Ready:
        return m.connection_waiting_for_host_bridge();
    }
  });

  let startupRetry = $state<'idle' | 'pending' | 'failed'>('idle');
  let startupScreen = $derived.by((): StartupScreenState | null => {
    if (embeddedBackendDisconnected) return null;
    if (bridgeConnection.phase === BridgeConnectionPhase.EmbeddedBackendStartupFailed) {
      return { type: 'failed', retry: startupRetry, onRetry: retryBackendStartup };
    }
    if (bootstrapState === 'failed') {
      return { type: 'frontendFailed', onRetry: () => location.reload() };
    }
    if (isMock && mockStartupPreview.mode === 'failed') {
      return { type: 'failed', retry: 'idle', onRetry: retryMockStartupPreview };
    }
    if (runtime.coreStartup.type === 'themeRecovery' || runtime.coreStartup.type === 'failed') return null;
    if (!initialized || runtime.coreStartup.type === 'loading') {
      return { type: 'loading', message: initialized ? m.chat_loading() : connectionMessage };
    }
    return isMock && mockStartupPreview.mode === 'loading'
      ? { type: 'loading', message: m.connection_initializing_backend() }
      : null;
  });
  let embeddedBackendDisconnected = $derived(
    bridgeConnection.phase === BridgeConnectionPhase.EmbeddedBackendDisconnected ||
      (isMock && mockStartupPreview.mode === 'disconnected'),
  );

  async function retryBackendStartup() {
    if (startupRetry === 'pending') return;
    startupRetry = 'pending';
    try {
      await client.rpc('i-platform/appServer/retryStartup');
      bridgeConnection.setPhase(BridgeConnectionPhase.InitializingBackend);
      startupRetry = 'idle';
      await startApplication();
    } catch (error) {
      startupRetry = 'failed';
      console.error('未能重新启动本地服务', safeErrorKind(error));
    }
  }

  function retryMockStartupPreview() {
    // 仅故障演示模拟再次失败，实际界面初始化失败不进入此流程。
    mockStartupPreview.setMode('loading');
    setTimeout(() => {
      if (mockStartupPreview.mode === 'loading') mockStartupPreview.setMode('failed');
    }, 1200);
  }

  // 仅在离散状态变化时记录，不采集正文／地址，也不做逐帧采样。
  $effect(() => {
    traceStartup({
      type: 'startup-state',
      instance: startupInstance,
      initialized,
      core: runtime.coreStartup.type,
      plugins: runtime.pluginStartup.type,
      bridge: bridgeConnection.phase,
      visible: startupScreen !== null,
      source: isMock && mockStartupPreview.mode !== 'idle' ? 'mock' : 'runtime',
    });
  });

  const supportsWelcomePhone = $derived(client.getPlatformOs() === 'android');
  const welcomeStep = $derived.by((): WelcomeStep | null => {
    if (
      !applicationReady || runtime.coreStartup.type !== 'ready' || embeddedBackendDisconnected ||
      options.welcomeBlocked()
    ) return null;
    const page = isMock ? mockStartupPreview.welcomeRoute : welcomeState;
    if (page === null || page === 'completed') return null;
    return page === 'model' ? 'model' : supportsWelcomePhone ? 'phone' : null;
  });

  function setWelcomeState(state: WelcomeState) {
    welcomeProviderId = null;
    welcomePhoneMethodsExpanded = false;
    if (isMock) {
      if (state === 'completed') mockStartupPreview.setMode('idle');
      else mockStartupPreview.openWelcome(state);
      return;
    }
    writeWelcomeState(localStorage, state);
    welcomeState = state;
  }

  function finishWelcome() {
    setWelcomeState('completed');
  }

  function setWelcomePhoneMethodsExpanded(expanded: boolean) {
    if (isMock) mockStartupPreview.openWelcome(expanded ? 'phone-methods' : 'phone');
    else welcomePhoneMethodsExpanded = expanded;
  }

  function continueAfterWelcomeModel() {
    if (supportsWelcomePhone) setWelcomeState('phone');
    else finishWelcome();
  }

  function welcomeBackAction(): (() => void) | null {
    if (welcomeStep === 'phone') return () => setWelcomeState('model');
    if (welcomeStep === 'model' && welcomeProviderId !== null) return () => { welcomeProviderId = null; };
    if (welcomeStep === 'model' && isMock) return finishWelcome;
    return null;
  }

  function backInWelcome(): boolean {
    const goBack = welcomeBackAction();
    if (goBack === null) return false;
    goBack();
    return true;
  }

  const hostNavigation = createHostNavigation(
    () => nativeEditorHost.webOverlayDepth > 0,
    () => overlayStack.dismissTop(),
    () => welcomeStep !== null
      ? welcomeBackAction()
      : appView.canNavigateUp ? () => { appView.navigateUp(); } : null,
  );
  onMount(() => {
    const uninstallSystemLocaleUpdates = installSystemLocaleUpdates();
    const uninstallConversationPresentation = conversationPresentation.install(document);
    let pageSession: ReturnType<typeof createPageSession> | undefined;
    const usesAndroidSelection = () => !isMock && nativeEditorHost.floatingChat && client.getPlatformOs() === 'android';
    const reportSelectionError = (error: unknown) => {
      console.error('同步 Android 当前会话失败', safeErrorKind(error));
      sharedMessageStore.error(m.session_action_failed());
    };
    let androidSelection: ReturnType<typeof createAndroidConversationSelection> | undefined;
    const unsubscribeAndroidConversation = phoneFloating.subscribeConversation((snapshot, show) =>
      androidSelection?.receive(snapshot, show),
    );
    const readAndroidConversation = async () =>
      parseDisplayedConversation(await floatingAssistantRpc({ action: 'readConversation' }));
    const refreshAndroidConversation = () => {
      if (document.hidden || !initialized || !androidSelection) return;
      const selection = androidSelection;
      void readAndroidConversation().then((snapshot) => selection.receive(snapshot)).catch(reportSelectionError);
    };
    document.addEventListener('visibilitychange', refreshAndroidConversation);
    traceStartup({ type: 'root-mounted', instance: startupInstance });
    const unsubscribeApplicationPlugins = applicationPlugins.subscribe(() => pluginRevision++);
    const uninstallViewportLayout = installViewportLayout(
      options.root(), () => appView.current === AppViewType.Chat ? 'chat'
        : appView.current === AppViewType.Settings ? 'settings' : 'none',
    );
    const uninstallHostImeFocusTracking = installHostImeFocusTracking();
    const disconnectLocation = appView.connectLocation(runtime.pluginHostCapabilities);
    const uninstallHostNavigation = installHostNavigation(window, hostNavigation);
    const uninstallContentBackSwipe = installContentBackSwipe(document, {
      ...hostNavigation,
      canGoBack: () => applicationReady && hostNavigation.canGoBack(),
    }, () => nativeEditorHost.webOverlayDepth === 0 ? backSwipePresentation.begin() : null);

    // 启动前订阅状态，避免漏掉初始化期间的通知。
    const unsubscribeHostExecution = hostExecutionApproval.subscribe();
    const unsubscribePhoneControl = phoneControlApproval.subscribe();
    const unsubscribe = client.subscribe((newState, publication) => {
      page.publish(newState, publication);
    });
    const unsubscribeSelection = client.navigation.subscribe((id, source) => {
      pageSession?.write(id);
      if (source === 'web') void androidSelection?.publish(floatingConversationFor(id));
    });
    const unsubscribePlugins = pluginRuntime.subscribe(() => {
      pluginRevision += 1;
      if (appPluginsEnabled) writeUiSlotOrder(pluginRuntime.uiSlots.getListOrder());
      if (runtime.pluginStartup.type !== 'ready') return;
      appView.removeUnavailableRightPanelTabs(
        new Set(pluginRuntime.contributions.listRightPanels().map((panel) => panel.id)),
      );
    });

    void themeStartup
      .start(async () => {
        if (!appPluginsEnabled) throw new Error(m.theme_external_unavailable());
        await pluginInfrastructure.prepare(AppPluginCapability.Theme);
      })
      .finally(() => pluginInfrastructure.start());

    startApplication = async () => {
      bootstrapState = 'loading';
      pageSession = undefined;
      androidSelection?.dispose();
      androidSelection = undefined;
      try {
        await client.bootstrap();
        if (isMock) {
          const providers = await client.rpc<ConnectedExecutionProvider[]>(MOCK_PREVIEW_SSH_SYSTEMS);
          for (const provider of providers) client.rememberHostExecutionProvider(provider);
        }
        void agentPluginBackground.refresh().catch((error: unknown) => {
          console.error('无法恢复 Agent 插件背景', safeErrorKind(error));
        });
        void executionEnvironmentService.listProfiles().catch((error: unknown) => {
          console.error('无法读取 SSH 连接配置', safeErrorKind(error));
        });
        // 工作区初始化后才读取展示快照，避免 bootstrap 的空激活项覆盖上次页面。
        // 恢复只读取/恢复会话；不重放 turn/start、审批答复或工具操作。
        const checkpoint = usesAndroidSelection() ? undefined : createPageSession(
          localStorage,
          `${isMock ? 'mock' : 'runtime'}:${client.getPlatformOs()}:${client.getCodexHome()}`,
        );
        if (!checkpoint) {
          androidSelection = createAndroidConversationSelection({
            select: async (conversation) => parseDisplayedConversation(await floatingAssistantRpc({
              action: 'selectConversation', conversation,
            })),
            apply: (threadId, show) => {
              if (show && threadId === null) {
                options.openAndroidDraft();
                return;
              }
              const changed = client.navigation.activeThreadId !== threadId;
              if (show || changed) appView.switchToChat(true);
              if (!changed) return;
              if (threadId === null) client.navigation.openDraft('android');
              else void client.openSession(threadId, 'android').catch(reportSelectionError);
            },
            onError: reportSelectionError,
          });
        }
        const savedThreadId = androidSelection
          ? androidSelection.initialize(await readAndroidConversation())
          : checkpoint?.read() ?? (isMock ? MOCK_PRIMARY_THREAD_ID : null);
        let restoredConversation = false;
        const hasConversationLink = parseAppRoute(window.location.hash).type === 'conversation';
        const isOpenedThread = (threadId: string) =>
          client.navigation.activeThreadId === threadId && !!page.current[threadId];
        const hasInlineHistoryFailure = (threadId: string) =>
          isOpenedThread(threadId) && client.initialHistoryStatus(threadId) === 'failed';
        // 链接直达优先于上次打开的会话；失效时不恢复另一条会话冒充链接目标。
        if (!hasConversationLink && savedThreadId) {
          try {
            await client.openSession(savedThreadId, androidSelection ? 'android' : 'web');
            restoredConversation = isOpenedThread(savedThreadId);
          } catch (error) {
            console.error('恢复当前会话失败', safeErrorKind(error));
            if (hasInlineHistoryFailure(savedThreadId)) {
              // 保留已打开的会话，首次读取失败和重试由聊天区接管。
              restoredConversation = true;
            } else {
              sharedMessageStore.error(m.session_action_failed());
            }
          }
        }
        pageSession = checkpoint;
        pageSession?.write(client.navigation.activeThreadId);
        conversationLinks?.destroy();
        conversationLinks = connectConversationLinks({
          readHash: () => window.location.hash,
          listen: (listener) => {
            window.addEventListener('hashchange', listener);
            return () => window.removeEventListener('hashchange', listener);
          },
          open: async (threadId) => {
            try {
              await client.openSession(threadId);
            } catch (error) {
              if (!hasInlineHistoryFailure(threadId)) throw error;
            }
            if (!page.current[threadId]) throw new Error('会话不存在');
          },
          onError: (threadId, error, initial) => {
            console.error('打开会话链接失败', safeErrorKind(error));
            if (initial || client.navigation.activeThreadId === threadId) {
              client.navigation.openDraft();
            }
            sharedMessageStore.error(m.session_link_open_failed());
          },
        });
        if (await conversationLinks.ready === 'opened') {
          restoredConversation = client.navigation.activeThreadId !== null;
        }
        if (!isMock) {
          // 必须在 bootstrap 变为 ready 之前完成判定，首帧不能先默认显示欢迎页。
          welcomeState = initializeWelcomeState(
            localStorage,
            restoredConversation ? 'restoredConversation' : 'noRestoredConversation',
          );
        }
        if (client.getPlatformOs() === 'android') {
          void hostExecutionApproval.refresh();
          void phoneControlApproval.refresh();
        }
        if (
          mockView.type === 'agentViewport' &&
          parseAppRoute(window.location.hash).type === 'chat'
        ) {
          appView.showAgentViewport(
            {
              type: 'agentViewport',
              threadId: MOCK_PRIMARY_THREAD_ID,
              panel: mockView.panel,
            },
            true,
          );
        }
        viewportRoute = connectAgentViewportRoute({
          readHash: () => window.location.hash,
          listen: (listener) => {
            window.addEventListener('hashchange', listener);
            return () => window.removeEventListener('hashchange', listener);
          },
          readHost: () => agentViewport.state,
          navigate: (route, replace) => appView.showAgentViewport(route, replace),
          returnToChat: () => appView.switchToChat(true),
          loadThread: (threadId) => client.openSession(threadId),
          resume: ({ threadId, panel }) =>
            client.rpc('i-platform/workspace/layout/set', { threadId, layout: 'fullscreen', panel }),
          shrink: (threadId) =>
            client.rpc('i-platform/workspace/layout/set', { threadId, layout: 'windowed' }),
          onError: (error) => {
            console.error('恢复副屏路由失败', safeErrorKind(error));
            sharedMessageStore.error(m.agent_viewport_return_failed());
          },
        });
        await viewportRoute.ready;
        if (appPluginsEnabled) {
          await dynamicPluginRegistryHost.start();
        }
        bootstrapState = 'ready';
        refreshAndroidConversation();
      } catch (error) {
        bootstrapState = 'failed';
        console.error('初始化界面状态失败', safeErrorKind(error));
      }
    };
    void startApplication();

    return () => {
      uninstallSystemLocaleUpdates();
      uninstallConversationPresentation();
      document.removeEventListener('visibilitychange', refreshAndroidConversation);
      unsubscribeAndroidConversation();
      androidSelection?.dispose();
      traceStartup({ type: 'root-destroyed', instance: startupInstance });
      disconnectLocation();
      uninstallHostNavigation();
      uninstallContentBackSwipe();
      viewportRoute?.destroy();
      conversationLinks?.destroy();
      overlayStack.destroy();
      uninstallViewportLayout();
      uninstallHostImeFocusTracking();
      unsubscribe();
      unsubscribeSelection();
      pageSession = undefined;
      unsubscribePlugins?.();
      unsubscribeApplicationPlugins?.();
      uninstallDynamicPluginTools?.();
      unsubscribeHostExecution();
      hostExecutionApproval.focus(null);
      unsubscribePhoneControl();
      phoneControlApproval.focus(null);
      dynamicPluginRegistryHost.dispose();
      dynamicPluginApproval.dispose();
      sshExecutionApproval.dispose();
      themeStartup.dispose();
      agentPluginBackground.dispose();
      void pluginRuntime.dispose();
    };
  });

  return {
    startupInstance,
    get initialized() { return initialized; },
    get applicationReady() { return applicationReady; },
    get startupScreen() { return startupScreen; },
    get embeddedBackendDisconnected() { return embeddedBackendDisconnected; },
    get pluginRevision() { return pluginRevision; },
    get welcomeStep() { return welcomeStep; },
    get supportsWelcomePhone() { return supportsWelcomePhone; },
    get welcomeProviderId() { return welcomeProviderId; },
    get welcomePhoneMethodsExpanded() { return welcomePhoneMethodsExpanded; },
    get hasCompletedWelcome() { return welcomeState === 'completed'; },
    chooseWelcomeProvider(id: string | null) { welcomeProviderId = id; },
    continueAfterWelcomeModel, setWelcomePhoneMethodsExpanded, backInWelcome, finishWelcome,
  };
}

export type AppStartup = ReturnType<typeof createAppStartup>;
