<script lang="ts">
  import { getContext } from 'svelte';
  import { Settings } from '@lucide/svelte';
  import { AppListRow } from '@ririv/shared-kit-svelte';
  import * as m from '$lib/paraglide/messages.js';
  import { BRIDGE_CONTEXT_KEY, type BridgeClient } from '$lib/appServer';
  import type { ConnectedExecutionProvider } from '$lib/appServer/api/execution-providers';
  import {
    ExecutionEnvironmentService,
    EXECUTION_ENVIRONMENT_SERVICE_CONTEXT_KEY,
  } from '$lib/executionProviders/executionEnvironmentService';
  import {
    executionEnvironmentSelection,
    listConversationEnvironmentChoices,
    type ExecutionEnvironmentChoice,
  } from '$lib/executionProviders/executionEnvironmentChoices';
  import { parseExecutionEnvironmentId } from '$lib/executionProviders/executionEnvironment';
  import ExecutionDeviceIcon from '$lib/components/execution/ExecutionDeviceIcon.svelte';
  import ComposerSelect from './ComposerSelect.svelte';
  import { appView } from '$lib/stores/appState.svelte';
  import { APP_SECONDARY_ICON_CONTROL_CLASS } from '$lib/styles/appControls';

  type DiscoveryState =
    | { type: 'idle' }
    | { type: 'loading' }
    | { type: 'ready' }
    | { type: 'failed'; message: string };

  const bridge = getContext<BridgeClient>(BRIDGE_CONTEXT_KEY);
  const service = getContext<ExecutionEnvironmentService>(
    EXECUTION_ENVIRONMENT_SERVICE_CONTEXT_KEY,
  );
  const profileSnapshot = service.profileSnapshot;
  const destination = { type: 'nextThread' } as const;

  let isOpen = $state(false);
  let connectedProviders = $state<ConnectedExecutionProvider[]>([]);
  let selectedEnvironmentId = $state<string>('local');
  let selectedEnvironmentName = $state<string | null>(null);
  let discoveryState = $state<DiscoveryState>({ type: 'idle' });

  let sources = $derived({ profiles: $profileSnapshot, connectedProviders, availableProviders: [] });
  let choices = $derived(listConversationEnvironmentChoices(sources));

  let selectedChoice = $derived(
    choices.find((choice) => choice.environmentId === selectedEnvironmentId) ?? null,
  );
  /**
   * 选中的环境未必在列表里：下拉没展开过时还没读 SSH 配置和发现结果。
   * 这时退回存下来的显示名，而不是让按钮短暂显示成「本机」。
   */
  let buttonLabel = $derived(
    selectedChoice?.displayName ?? selectedEnvironmentName ?? m.execution_environment_local(),
  );
  let buttonEnvironment = $derived(
    selectedChoice?.environment ?? parseExecutionEnvironmentId(selectedEnvironmentId),
  );

  function refreshSelection() {
    connectedProviders = bridge.listConnectedExecutionProviders();
    const selection = bridge.selectedExecutionEnvironment(destination);
    // 打开已有同机项目时保留它的实际目录；设备入口仍显示本机。
    const remote = selection?.reconnect.type === 'manual' ? selection : null;
    selectedEnvironmentId = remote?.environmentId ?? 'local';
    selectedEnvironmentName = remote?.displayName ?? null;
  }

  async function loadProfiles() {
    discoveryState = { type: 'loading' };
    try {
      await service.listProfiles();
      discoveryState = { type: 'ready' };
    } catch (error) {
      discoveryState = {
        type: 'failed',
        message: error instanceof Error ? error.message : String(error),
      };
    }
  }

  function handleOpen() {
    refreshSelection();
    void loadProfiles();
  }

  /**
   * 选择只记录意图，连接留到发送消息时建立。
   *
   * 这里不为「还没连上的环境」单独走一条连接流程：那样会让同一个下拉里
   * 一半选项点完立刻生效、另一半要先等一段连接，而且连接失败的时机也会
   * 提前到用户还没决定要发什么的时候。
   */
  function selectChoice(choice: ExecutionEnvironmentChoice) {
    const selection = executionEnvironmentSelection(choice, sources);
    if (selection) {
      bridge.selectExecutionEnvironment(destination, selection);
    } else {
      bridge.selectLocalExecutionEnvironment(destination);
    }
    selectedEnvironmentId = choice.environmentId;
    selectedEnvironmentName = choice.displayName;
    isOpen = false;
  }

  $effect(refreshSelection);
</script>

<ComposerSelect
  bind:isOpen
  label={m.execution_environment_selector_label()}
  valueLabel={buttonLabel}
  onOpen={handleOpen}
>
  {#snippet icon()}
    <ExecutionDeviceIcon environment={buttonEnvironment} platformOs={selectedChoice?.platformOs} />
  {/snippet}

  {#snippet header(closeThen)}
    <span class="flex w-3.5 shrink-0 justify-center">
      <button
        type="button"
        class={APP_SECONDARY_ICON_CONTROL_CLASS}
        title={m.execution_environment_configure()}
        aria-label={m.execution_environment_configure()}
        onclick={() => closeThen(() => appView.selectSettingsPage('execution'))}
      >
        <Settings size={14} />
      </button>
    </span>
  {/snippet}

  {#snippet children()}
    <div role="radiogroup" aria-label={m.execution_environment_selector_label()}>
      {#each choices as choice (choice.environmentId)}
        {@const selected = selectedEnvironmentId === choice.environmentId}
        <AppListRow
          class="app-list-row"
          radius="menu"
          leadingColor="inherit"
          role="radio"
          ariaChecked={selected}
          {selected}
          onclick={() => selectChoice(choice)}
        >
          {#snippet leading()}
            <ExecutionDeviceIcon environment={choice.environment} platformOs={choice.platformOs} size={14} />
          {/snippet}
          <span class="block min-w-0 truncate font-medium">{choice.displayName}</span>
          {#snippet trailing()}
            {#if !choice.connected}
              <!-- 未连接不是错误，只是连接还没发生，所以用中性文字而不是警示色。 -->
              <span class="text-[11px] whitespace-nowrap text-text-muted">
                {selected
                  ? m.execution_environment_connect_on_first_message()
                  : m.execution_environment_not_connected()}
              </span>
            {/if}
          {/snippet}
        </AppListRow>
      {/each}
    </div>

    {#if discoveryState.type === 'failed'}
      <p class="app-list-note text-status-error">
        {discoveryState.message}
      </p>
    {/if}
  {/snippet}
</ComposerSelect>
