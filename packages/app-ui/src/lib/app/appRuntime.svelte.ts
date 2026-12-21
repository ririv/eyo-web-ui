import { setContext, untrack } from "svelte";
import type { ImagePreviewContribution, UiRenderer } from "@ririv/app-plugin-runtime";
import { createRootBridgeClient, BRIDGE_CONTEXT_KEY } from "$lib/appServer";
import { createOverlayStack } from "$lib/navigation/overlayStack";
import { nativeEditorHost } from "$lib/bridge/nativeEditor.svelte";
import { getSystemTextSelectionToolbar } from "$lib/bridge/systemTextSelectionToolbar.svelte";
import { provideOverlayStack } from "$lib/navigation/overlayStackContext";
import { provideActionMenuViewport, useMediaQuery } from "@ririv/shared-kit-svelte";
import BottomSheet from "$lib/components/ui/BottomSheet.svelte";
import { SPLIT_LAYOUT_MEDIA_QUERY } from "$lib/viewport/layoutMode";
import { AppPluginRuntime, AppPluginCapability, AppPluginServiceKey, createDynamicClientPluginRunner, createIndexedDbDynamicPluginRegistryStorage, createApplicationPluginManager, DynamicPluginRegistry, evaluateDynamicClientPlugin, validateDynamicClientPlugin } from "@ririv/app-plugin-runtime";
import { HOST_APPROVALS_CONTEXT_KEY, createHostApprovals } from "$lib/hostApprovals";
import { PhoneControlApprovalStore } from "$lib/android/phoneControlApproval.svelte";
import { sharedMessageStore } from "$lib/stores/sharedMessageStore.svelte";
import { safeErrorKind } from "@ririv/shared-kit";
import { isAppDeepLink, parseConversationDeepLink } from "$lib/navigation/conversationDeepLink";
import { conversationMarkdownReferences } from "$lib/components/controls/conversationMarkdownReferences";
import { formatConversationDeepLink } from "$lib/navigation/conversationDeepLink";
import { appView } from "$lib/stores/appState.svelte";
import { createAppThemeRuntime } from "$lib/theme/definitions";
import { setAgentUiHost, type SelectedTextLookupRequest } from "@ririv/agent-ui";
import { readViewportGeometry, subscribeViewportGeometry } from "$lib/viewport/visualViewport";
import { parseAppMockView } from "$lib/viewport/agentViewportMock";
import * as m from "$lib/paraglide/messages.js";
import { createWorkspacePluginApi, openLocalImagePreview } from "$lib/plugins/workspaceApi";
import { createChatFilePreview } from "./chatFilePreview.svelte";
import { createRemoteFilePreview } from "./remoteFilePreview";
import { agentPluginPackages } from "$lib/plugins/agentPluginPackages";
import { AGENT_PLUGIN_BACKGROUND_CONTEXT, createAgentPluginBackground } from "$lib/plugins/agentPluginBackground";
import { createInteractivePreviewReader } from "$lib/interactivePreview/contentReader";
import { createSiteIconLoader, SITE_ICON_METHOD } from "$lib/appServer/api/siteIcon";
import { WEB_SEARCH_CALL_METHOD } from "$lib/appServer/api/webSearchCall";
import { createMcpToolIconLoader } from "$lib/plugins/mcpToolIcon";
import { settings } from "$lib/stores/settings.svelte";
import { MOCK_CALCULATOR_HTML, MOCK_CALCULATOR_HTML_PATH, MOCK_INTERACTIVE_HTML, MOCK_INTERACTIVE_HTML_PATH, MOCK_MISSING_HTML_PATH } from "$lib/interactivePreview/mock";
import { appPluginCatalog, appPluginServiceProviders } from "$lib/plugins/appPluginCatalog";
import { isBuiltInAppPluginAvailable } from "$lib/plugins/appPluginAvailability";
import { createApplicationPluginStorage } from "$lib/plugins/applicationPluginStorage";
import { provideApplicationPlugins } from "$lib/plugins/applicationPluginContext";
import { isMock } from "$lib/bridge/mockMode";
import { createDynamicPluginToolRegistrations, installDynamicPluginTools } from "$lib/plugins/dynamicPluginTools";
import { DynamicPluginApprovalStore } from "$lib/plugins/dynamicPluginApproval.svelte";
import { SshExecutionApprovalStore } from "$lib/executionProviders/sshExecutionApproval.svelte";
import { HostExecutionApproval } from "$lib/executionProviders/hostExecutionApproval.svelte";
import { ExecutionEnvironmentService, EXECUTION_ENVIRONMENT_SERVICE_CONTEXT_KEY } from "$lib/executionProviders/executionEnvironmentService";
import { createSshConnectionOrder } from "$lib/executionProviders/sshConnectionOrder";
import { createSshExecutionEnvironmentResolver } from "$lib/executionProviders/sshExecutionEnvironmentResolver";
import { appUiTools } from "$lib/appServer/runtime/app-ui-tools";
import { createDynamicPluginRegistryHost } from "$lib/plugins/dynamicPluginRegistryHost";
import { provideAppPluginRuntime } from "$lib/plugins/pluginRuntimeContext";
import { createPluginInfrastructure, type PluginInfrastructureState } from "$lib/startup/pluginInfrastructure";
import { createThemeStartup, type CoreStartupState } from "$lib/startup/themeStartup";
import { androidSystemThemeSource } from "$lib/theme/appThemePreferenceStorage";
import { appAccentPreference } from "$lib/theme/accentPreference";
import { installAndroidThemeProjection } from "$lib/theme/androidThemeProjection";
import { createMockConfigurableApplicationPlugin } from "$lib/components/debug/mockConfigurableAppPlugin";
import { createMockThemeApplicationPlugin } from "$lib/components/debug/mockThemePlugin";
import { readUiSlotOrder } from "$lib/plugins/uiSlotOrderPreferences";
import { BuildFeature, isFeatureEnabled } from "$lib/developmentFeatures";
import { dictionaryPackage, dictionaryPort, dictionarySettingsView } from '$lib/plugins/dictionaryPlugin';
import { DICTIONARY_PANEL_ID, dictionaryManifest } from '@ririv/plugin-dictionary/manifest';
import { createDictionaryView } from '$lib/plugins/dictionaryView';
import { MockDictionaryId } from '$lib/bridge/mock/fixtures/dictionaryIds';
import type { DictionaryPreference } from '@ririv/plugin-dictionary/contract';
import { readDictionaryPreferences } from '$lib/plugins/dictionaryPreferences';
import { isMobileWebView } from '$lib/appServer/runtime/dispatcher';
import { getLocale } from '$lib/paraglide/runtime.js';

/** 建立当前页面的宿主服务和上下文；挂载与销毁顺序由启动模块持有。 */
export function createAppRuntime() {
  const appPluginsEnabled = isFeatureEnabled(BuildFeature.ApplicationPlugins);
  const mockView = isMock
    ? parseAppMockView(window.location.search)
    : ({ type: 'application' } as const);
  const client = createRootBridgeClient();
  setContext(BRIDGE_CONTEXT_KEY, client);
  const agentPluginBackground = createAgentPluginBackground(agentPluginPackages(client), localStorage,
    () => `${isMock ? 'mock' : client.getPlatformOs()}:${client.getCodexHome()}`);
  setContext(AGENT_PLUGIN_BACKGROUND_CONTEXT, agentPluginBackground);
  provideActionMenuViewport({ read: readViewportGeometry, subscribe: subscribeViewportGeometry });
  const appTheme = createAppThemeRuntime(androidSystemThemeSource(), appAccentPreference);
  const pluginRuntime = new AppPluginRuntime(
    appTheme,
    appPluginsEnabled ? readUiSlotOrder() : undefined,
  );
  let pluginStartup: PluginInfrastructureState = $state({ type: 'loading' });
  let coreStartup: CoreStartupState = $state({ type: 'loading' });
  const themeStartup = createThemeStartup(
    appTheme,
    (state) => (coreStartup = state),
    (theme) => installAndroidThemeProjection(
      theme,
      (error) => {
        console.error('无法保存 Android 主题', safeErrorKind(error));
        sharedMessageStore.error(m.settings_save_failed());
      },
      appPluginsEnabled ? () => pluginInfrastructure.prepare(AppPluginCapability.Theme) : undefined,
    ),
  );
  provideAppPluginRuntime(pluginRuntime, () => pluginStartup.type);
  const dynamicPluginRegistry = new DynamicPluginRegistry();
  const pluginHostCapabilities = { localDictionary: isMock || isMobileWebView() };
  const baseCatalog = appPluginCatalog.filter(
    ({ package: pkg }) => isBuiltInAppPluginAvailable(pkg.manifest.id, pluginHostCapabilities),
  );
  type DictionaryIntent = SelectedTextLookupRequest & { revision: number };
  type DictionaryPresentation =
    | { type: 'closed' }
    | { type: 'popover'; intent: DictionaryIntent }
    | { type: 'dock'; intent: DictionaryIntent | null };
  let dictionaryPresentation = $state.raw<DictionaryPresentation>({ type: 'closed' });
  const dictionaryIntent = $derived(dictionaryPresentation.type === 'closed' ? null : dictionaryPresentation.intent);
  let dictionaryHeading = $state('');
  let dictionaryReader = $state.raw<{ renderer: UiRenderer<unknown>; dispose: () => void }>();
  const dictionaryEnabled = $derived(dictionaryReader !== undefined);
  let dictionaryRevision = 0;
  const dictionaryStorage = isMock ? null : localStorage;
  const dictionaryStorageKey = 'dictionary.sources';
  const dictionarySupported = isBuiltInAppPluginAvailable(dictionaryManifest.id, pluginHostCapabilities);
  function initialDictionaryPreferences(): readonly DictionaryPreference[] {
    if (!dictionarySupported) return [];
    if (isMock) return Object.values(MockDictionaryId).map((id) => ({ id, enabled: true }));
    return readDictionaryPreferences(localStorage.getItem(dictionaryStorageKey));
  }
  let dictionaryPreferences = $state.raw(initialDictionaryPreferences());
  const dictionarySources = $derived(dictionaryPreferences.filter(({ enabled }) => enabled).map(({ id }) => id));
  const localDictionary = dictionaryPort(client);
  function saveDictionaryPreferences(preferences: readonly DictionaryPreference[]) {
    dictionaryStorage?.setItem(dictionaryStorageKey, JSON.stringify(preferences));
    dictionaryPreferences = preferences;
  }
  function openDictionarySelection(request: SelectedTextLookupRequest) {
    if (!dictionaryEnabled) return;
    if (!dictionaryHeading) dictionaryHeading = request.term;
    const intent = { ...request, revision: ++dictionaryRevision };
    if (appView.isRightPanelOpen(DICTIONARY_PANEL_ID)) {
      dictionaryPresentation = { type: 'dock', intent };
      appView.openRightPanel(DICTIONARY_PANEL_ID, false);
    } else {
      dictionaryPresentation = { type: 'popover', intent };
    }
  }
  function resetDictionaryReader() {
    dictionaryPresentation = { type: 'closed' };
    dictionaryHeading = '';
    dictionaryReader?.dispose();
  }
  function closeDictionaryWindow() {
    const panel = appView.rightPanel;
    if (panel.status === 'open') {
      const tab = panel.tabs.find(({ contributionId }) => contributionId === DICTIONARY_PANEL_ID);
      if (tab) appView.closeRightPanelTab(tab.id);
    }
    resetDictionaryReader();
  }
  function expandDictionaryWindow() {
    if (dictionaryPresentation.type !== 'popover') return;
    chatFilePreview.close();
    dictionaryPresentation = { type: 'dock', intent: dictionaryPresentation.intent };
    appView.openRightPanel(DICTIONARY_PANEL_ID, false);
  }
  $effect(() => {
    const dockIsOpen = appView.isRightPanelOpen(DICTIONARY_PANEL_ID);
    untrack(() => {
      if (dockIsOpen && dictionaryPresentation.type !== 'dock') {
        const intent = dictionaryPresentation.type === 'popover' ? dictionaryPresentation.intent : null;
        dictionaryPresentation = { type: 'dock', intent };
      } else if (!dockIsOpen && dictionaryPresentation.type === 'dock') resetDictionaryReader();
    });
  });
  const dictionaryWindow = {
    get view() {
      if (dictionaryPresentation.type !== 'popover' || !dictionaryReader) return null;
      return { reader: dictionaryReader.renderer, anchor: dictionaryPresentation.intent.anchor, title: dictionaryHeading };
    },
    close: closeDictionaryWindow,
    expand: expandDictionaryWindow,
  };
  const dictionaryOptions = {
    port: localDictionary,
    readLanguage: (): 'zh' | 'en' => getLocale() === 'zh' ? 'zh' : 'en',
  };
  const dictionarySettings = dictionarySupported
    ? dictionarySettingsView({ ...dictionaryOptions,
      readPreferences: () => dictionaryPreferences, savePreferences: saveDictionaryPreferences }) : null;
  const catalog = dictionarySupported
    ? [...baseCatalog, dictionaryPackage({
      ...dictionaryOptions,
      readSources: () => dictionarySources,
      registerReader(mountView) {
        const reader = createDictionaryView(mountView);
        dictionaryReader = reader;
        return { renderer: reader.renderer, dispose() { closeDictionaryWindow(); dictionaryReader = undefined; } };
      },
      readTerm: () => dictionaryIntent,
      readPanelHeading: () => dictionaryPresentation.type === 'dock' ? dictionaryHeading : null,
      setHeading: (heading) => { dictionaryHeading = heading; },
    })]
    : baseCatalog;
  const applicationPlugins = createApplicationPluginManager({
    runtime: pluginRuntime,
    providers: appPluginServiceProviders,
    bundled: isMock && appPluginsEnabled
      ? [...catalog, createMockConfigurableApplicationPlugin(), createMockThemeApplicationPlugin()]
      : catalog,
    storage: createApplicationPluginStorage(),
  });
  const pluginInfrastructure = createPluginInfrastructure(
    applicationPlugins,
    (state) => (pluginStartup = state),
  );
  provideApplicationPlugins(applicationPlugins);
  const dynamicPluginRunner = createDynamicClientPluginRunner({
    runtime: pluginRuntime,
    registry: dynamicPluginRegistry,
    evaluate: evaluateDynamicClientPlugin,
  });
  const dynamicPluginRegistryHost = createDynamicPluginRegistryHost({
    registry: dynamicPluginRegistry,
    runner: dynamicPluginRunner,
    storage: createIndexedDbDynamicPluginRegistryStorage(),
    waitUntilRuntimeReady: () => pluginInfrastructure.ready(),
  });
  const dynamicPluginApproval = new DynamicPluginApprovalStore();
  const dynamicPluginToolRegistrations = createDynamicPluginToolRegistrations({
    registry: dynamicPluginRegistry,
    runner: dynamicPluginRunner,
    approval: dynamicPluginApproval,
    validateSource: validateDynamicClientPlugin,
    waitUntilRegistryReady: async () => {
      await dynamicPluginRegistryHost.ready();
      await pluginInfrastructure.ready();
    },
  });
  const uninstallDynamicPluginTools = appPluginsEnabled
    ? installDynamicPluginTools(appUiTools, dynamicPluginToolRegistrations)
    : undefined;
  const sshExecutionApproval = new SshExecutionApprovalStore();
  const executionEnvironmentService = new ExecutionEnvironmentService(
    client, createSshConnectionOrder(isMock ? sessionStorage : localStorage),
  );
  const hostExecutionApproval = new HostExecutionApproval(
    client,
    () => void executionEnvironmentService.listProfiles().catch((error: unknown) => {
      console.error('无法更新 SSH 连接配置', safeErrorKind(error));
    }),
    () => sharedMessageStore.error(m.ssh_execution_approval_reply_failed()),
  );
  // 设置页与输入区展示同一组执行环境，共用一个实例，避免各自读一份 SSH 配置。
  setContext(EXECUTION_ENVIRONMENT_SERVICE_CONTEXT_KEY, executionEnvironmentService);
  // 选中的 SSH 环境在真正使用时才建立连接。
  client.setManualExecutionEnvironmentResolver(
    createSshExecutionEnvironmentResolver(executionEnvironmentService, sshExecutionApproval),
  );
  const phoneControlApproval = new PhoneControlApprovalStore(
    client,
    () => sharedMessageStore.error(m.phone_control_approval_reply_failed()),
  );
  const hostApprovals = createHostApprovals(hostExecutionApproval, phoneControlApproval);
  setContext(HOST_APPROVALS_CONTEXT_KEY, hostApprovals);
  const workspacePluginApi = createWorkspacePluginApi(client, window.codexBridge?.workspacePreview);
  const chatFilePreview = createChatFilePreview(
    workspacePluginApi,
    (threadId) => client.sessionSnapshot?.[threadId]?.sessionItem,
    () => pluginRuntime.contributions.getPreview(AppPluginServiceKey.FilePreview) !== undefined,
    createRemoteFilePreview(client),
  );
  const readInteractivePreview = createInteractivePreviewReader(async (path) => {
    if (isMock && path === MOCK_MISSING_HTML_PATH) throw new Error('Mock HTML file not found');
    if (isMock && path === MOCK_CALCULATOR_HTML_PATH)
      return {
        url: 'data:text/html;charset=utf-8,' + encodeURIComponent(MOCK_CALCULATOR_HTML),
        mimeType: 'text/html',
      };
    if (isMock && path === MOCK_INTERACTIVE_HTML_PATH)
      return {
        url: 'data:text/html;charset=utf-8,' + encodeURIComponent(MOCK_INTERACTIVE_HTML),
        mimeType: 'text/html',
      };
    // visualize 指向本机文件；消息渲染时读取，不暴露宿主 URL 给沙箱。
    const separator = Math.max(path.lastIndexOf('/'), path.lastIndexOf('\\'));
    if (separator < 0) throw new Error('Interactive preview requires an absolute file path');
    return workspacePluginApi.openPreview({
      target: {
        type: 'workspaceFile',
        workspaceId: path.slice(0, separator + 1),
        relativePath: path.slice(separator + 1),
      },
    });
  });
  const wideViewport = useMediaQuery(SPLIT_LAYOUT_MEDIA_QUERY);
  const loadMcpToolIcon = createMcpToolIconLoader((params) => client.mcpServerStatusList(params));
  let imagePreview = $state.raw<ImagePreviewContribution>();
  $effect(() => {
    if (pluginStartup.type !== 'ready') return;
    const registry = pluginRuntime.contributions;
    const sync = () => {
      imagePreview = registry.getPreview(AppPluginServiceKey.ImagePreview);
    };
    sync();
    return registry.subscribe(sync);
  });
  setAgentUiHost({
    imagePreview: () => imagePreview?.View,
    openMarkdownFileLink: chatFilePreview.open,
    markdownReferenceLinks: conversationMarkdownReferences,
    get lookupSelectedText() {
      return dictionaryEnabled ? openDictionarySelection : undefined;
    },
    conversationHref: formatConversationDeepLink,
    toolArgumentsSheet: () => wideViewport.matches ? undefined : BottomSheet,
    get systemTextSelectionToolbar() {
      return getSystemTextSelectionToolbar();
    },
    openExternalUrl: async (url) => {
      if (isAppDeepLink(url)) {
        const threadId = parseConversationDeepLink(url);
        if (threadId === null) sharedMessageStore.error(m.session_link_open_failed());
        else appView.openConversationLink(threadId);
        return;
      }
      await client.openExternalUrl(url);
    },
    localFileUrl: (path) => openLocalImagePreview(workspacePluginApi, path),
    loadSiteIcon: createSiteIconLoader((origin) => client.rpc(SITE_ICON_METHOD, { origin })),
    readWebSearchCall: (threadId, callId) => client.rpc(WEB_SEARCH_CALL_METHOD, { threadId, callId }),
    loadMcpToolIcon: (scope, server) => loadMcpToolIcon(scope, server, settings.themeScheme),
    readInteractivePreview,
  });

  // 浮层的返回栈。返回键要先关掉压在页面上的那一层，而不是直接换页。
  const overlayStack = createOverlayStack(window, (depth) => {
    nativeEditorHost.webOverlayDepth = depth;
  });
  provideOverlayStack(overlayStack);

  return {
    client, appPluginsEnabled, mockView, overlayStack, pluginHostCapabilities,
    get coreStartup() { return coreStartup; },
    get pluginStartup() { return pluginStartup; },
    themeStartup, pluginRuntime, pluginInfrastructure, applicationPlugins,
    dynamicPluginRegistryHost, dynamicPluginApproval, uninstallDynamicPluginTools,
    executionEnvironmentService, sshExecutionApproval, hostExecutionApproval, phoneControlApproval,
    hostApprovals, workspacePluginApi, chatFilePreview, agentPluginBackground, dictionaryWindow, dictionarySettings,
  };
}

export type AppRuntime = ReturnType<typeof createAppRuntime>;
