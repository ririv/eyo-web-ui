<script lang="ts">
  import { getContext, onMount, tick, untrack } from 'svelte';
  import { safeErrorKind } from '@ririv/shared-kit';
  import { BRIDGE_CONTEXT_KEY, type BridgeClient } from '$lib/appServer';
  import type { ProjectSettings } from '$lib/appServer/api/projects';
  import type { ExecutionEnvironmentSelection } from '$lib/executionProviders/executionEnvironmentSelectionRepository';
  import { APP_ACTION_CONTROL_CLASS } from '$lib/styles/appControls';
  import { projectNameFromDirectory } from '$lib/workspaces/projectName';
  import { appPlatform } from '$lib/stores/appPlatform.svelte';
  import * as m from '$lib/paraglide/messages.js';
  import ProjectDialog from './ProjectDialog.svelte';
  import ProjectDirectoryPicker from './ProjectDirectoryPicker.svelte';
  import { createLocalProjectDirectory } from './localProjectDirectory.svelte';
  import ProjectDirectoryFeedback from './ProjectDirectoryFeedback.svelte';

  let { isOpen = true, environment, onCreate, onClose, onAfterClose }: {
    isOpen?: boolean;
    environment: ExecutionEnvironmentSelection | null;
    onCreate: (settings: ProjectSettings) => Promise<unknown>;
    onClose: (mode: 'animate' | 'noSurface') => void;
    onAfterClose?: () => void;
  } = $props();

  const bridge = getContext<BridgeClient>(BRIDGE_CONTEXT_KEY);
  // 系统选择器只选本机路径；没有系统选择能力的宿主走明确的目录浏览入口。
  const useSystemPicker = untrack(() => environment === null && bridge.supportsSystemDirectoryPicker());
  type State =
    | { type: 'browsing' }
    | { type: 'creating' }
    | { type: 'browseFailed'; path: string; message: string }
    | { type: 'systemFailed'; message: string };
  let creation = $state<State>({ type: 'browsing' });
  let mounted = $state(false);
  const directory = createLocalProjectDirectory(bridge, {
    isAndroid: () => appPlatform.os === 'android',
    onSelect: (path) => void create(path),
    onCancel: () => onClose('noSurface'),
  });

  onMount(() => {
    mounted = true;
    if (useSystemPicker) void directory.pick();
    return () => { mounted = false; };
  });

  function failSystemSelection(error: unknown, message: string) {
    if (!mounted) return;
    console.warn('本机项目目录选择失败', safeErrorKind(error));
    creation = { type: 'systemFailed', message };
  }

  function retryLocalDirectory() {
    creation = { type: 'browsing' };
    void directory.pick();
  }

  async function create(path: string) {
    if (creation.type === 'creating') return;
    creation = { type: 'creating' };
    // 原生选完后，先让保存状态挂载，再允许已完成的保存触发浮层退场。
    await tick();
    if (!mounted) return;
    try {
      await onCreate({ name: projectNameFromDirectory(path), environmentId: environment?.environmentId ?? null, path, roots: [path] });
      if (mounted) onClose('animate');
    } catch (error) {
      if (useSystemPicker) failSystemSelection(error, m.project_quick_create_failed());
      else if (mounted) {
        creation = { type: 'browseFailed', path, message: error instanceof Error ? error.message : String(error) };
      }
    }
  }
</script>

{#if mounted && directory.state.type !== 'picking'}
  <ProjectDialog {isOpen} {onAfterClose} title={m.project_quick_create()} kind={useSystemPicker ? 'form' : 'directory'} onClose={() => {
    if (!directory.busy && creation.type !== 'creating') onClose('animate');
  }}>
    {#if creation.type === 'creating'}
      <p class="px-2 py-2 text-sm text-text-secondary" role="status">
        {m.settings_saving()}
      </p>
    {:else if creation.type === 'systemFailed'}
      <p class="px-2 py-1 text-sm text-status-error" role="alert">{creation.message}</p>
      <button class={APP_ACTION_CONTROL_CLASS} type="button" onclick={retryLocalDirectory}>
        {m.project_folder_pick_again()}
      </button>
    {:else if useSystemPicker}
      <ProjectDirectoryFeedback {directory} />
    {:else}
      {#if creation.type === 'browseFailed'}
        <p class="px-2 py-1 text-sm text-status-error" role="alert">{creation.message}</p>
      {/if}
      <ProjectDirectoryPicker
        environmentId={environment?.environmentId ?? null}
        environmentName={environment?.displayName}
        initialPath={creation.type === 'browseFailed' ? creation.path : undefined}
        onSelect={(path) => void create(path)}
      />
    {/if}
  </ProjectDialog>
{/if}
