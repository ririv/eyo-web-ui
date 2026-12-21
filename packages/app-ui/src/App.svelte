<script lang="ts">
  import { setContext, untrack } from 'svelte';
  import type { AppMock } from './lib/bridge/mock/startup';
  import { MOCK_PLATFORM_EXAMPLES, type MockPlatformExamples } from './lib/bridge/mock/platformExamplesContext';
  import DynamicPluginApprovalDialog from "./lib/components/plugins/DynamicPluginApprovalDialog.svelte";
  import SshExecutionApprovalSheet from "./lib/components/execution/SshExecutionApprovalSheet.svelte";
  import type { RightPanelInputMode } from "./lib/plugins/rightPanels";
  import { experimentalFeatureControl } from '$lib/developmentFeatures';
  import ShellBackgroundSlot from "./lib/components/plugins/slots/ShellBackgroundSlot.svelte";
  import './lib/viewport/agentViewportTransitions.css';
  import '@ririv/agent-ui/styles.css';
  import { createAppRuntime } from '$lib/app/appRuntime.svelte';
  import { createAppStartup, type AppStartup } from '$lib/app/appStartup.svelte';
  import { createAppPageState } from '$lib/app/appPageState.svelte';
  import { createAppFloatingSurfaces } from '$lib/app/appFloatingSurfaces.svelte';
  import { createAppProjects } from '$lib/app/appProjects.svelte';
  import AppStartupGate from '$lib/app/AppStartupGate.svelte';
  import AppStartupOverlays from '$lib/app/AppStartupOverlays.svelte';
  import AppFloatingLayers from '$lib/app/AppFloatingLayers.svelte';
  import AppMainShell from '$lib/app/AppMainShell.svelte';
  import DictionaryWindow from '$lib/components/plugins/DictionaryWindow.svelte';
  import AppDialogHost from '$lib/app/AppDialogHost.svelte';
  import AppProjectEditorHost from '$lib/app/AppProjectEditorHost.svelte';
  import { createConversationStatuses } from '$lib/navigation/conversationStatuses.svelte';
  import { startBackgroundTerminalStatusPolling } from '$lib/app/backgroundTerminalStatusPolling';
  import { safeErrorKind } from '@ririv/shared-kit';

  let { mock }: { mock: AppMock | null } = $props();
  setContext<MockPlatformExamples | null>(MOCK_PLATFORM_EXAMPLES, untrack(() => mock?.withMockPlatformToolExamples ?? null));
  const runtime = createAppRuntime();
  const dictionaryView = $derived(runtime.dictionaryWindow.view);
  const page = createAppPageState({});
  const readConversationStatuses = createConversationStatuses(
    () => page.sessionOverview,
    () => runtime.client.navigation.activeThreadId,
  );
  let appShell: HTMLElement;
  let mockRightPanelInputMode = $state<RightPanelInputMode | 'system'>('system');
  const hasExperimentalFeatureControls = experimentalFeatureControl().type === 'available';
  const mockScenariosAvailable = $derived(runtime.coreStartup.type === 'ready' &&
    (runtime.pluginStartup.type === 'ready' || runtime.pluginStartup.type === 'disabled'));

  const floating = createAppFloatingSurfaces(runtime, page, () => startup);
  const startup: AppStartup = createAppStartup(runtime, page, {
    root: () => appShell,
    welcomeBlocked: () => floating.compactUi || floating.phonePresentation !== null,
    openAndroidDraft: () => { void projects.startNewSession({ type: 'default' }, 'android'); },
  });
  const projects = createAppProjects(runtime, () => startup.initialized);
  const terminalThreads = $derived(Object.entries(page.sessionOverview)
    .filter(([, session]) => session.activeBackgroundTasks.length > 0).map(([id]) => id));
  const hasTerminals = $derived(terminalThreads.length > 0);
  $effect(() => {
    if (!hasTerminals) return;
    return startBackgroundTerminalStatusPolling({
      readThreadIds: () => terminalThreads,
      visible: () => document.visibilityState === 'visible',
      refresh: (id) => runtime.client.refreshBackgroundTerminals(id),
      onError: (error) => console.error('刷新运行中的后台终端失败', safeErrorKind(error)),
    });
  });
</script>

<!-- 根容器由视口模块写入局部几何，作为 Android 宿主 IME 与浏览器可视视口的共同边界。 -->
<main
  bind:this={appShell}
  class="app-ui-shell fixed inset-x-0 top-0 isolate flex h-dvh w-full overflow-hidden text-text-primary"
>
  {#if runtime.coreStartup.type === 'ready' && !floating.compactUi}
    <ShellBackgroundSlot />
  {/if}

  {#if mock && startup.initialized && runtime.coreStartup.type !== 'loading' && !floating.compactUi && (mockScenariosAvailable || hasExperimentalFeatureControls)}
    <mock.Controls
      bind:rightPanelInputMode={mockRightPanelInputMode}
      mode={mockScenariosAvailable ? 'scenarios' : 'featuresOnly'}
    />
  {/if}

  <AppStartupGate {runtime} {startup}>
    <AppFloatingLayers {runtime} {page} {floating} conversationStatuses={readConversationStatuses()}
      onNewConversation={() => { void projects.startNewSession({ type: 'default' }); }} />
    <AppMainShell {runtime} {startup} {page} {projects} {floating} {mockRightPanelInputMode}
      conversationStatuses={readConversationStatuses()} />
    {#if dictionaryView && !floating.compactUi}
      <DictionaryWindow reader={dictionaryView.reader} title={dictionaryView.title}
        anchor={dictionaryView.anchor} onClose={runtime.dictionaryWindow.close}
        onExpand={runtime.dictionaryWindow.expand} />
    {/if}

    {#if !floating.compactUi}
      {#if runtime.pluginStartup.type === 'ready'}
        <DynamicPluginApprovalDialog store={runtime.dynamicPluginApproval} />
      {/if}
      <SshExecutionApprovalSheet store={runtime.sshExecutionApproval} />
    {/if}
  </AppStartupGate>

  <AppDialogHost />
  <AppStartupOverlays {startup} />
  <AppProjectEditorHost {projects} />
  {#if mock}
    <mock.DirectoryPicker picker={mock.directoryPicker} />
  {/if}
</main>
