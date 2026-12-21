<script lang="ts">
  import { getContext, onMount } from 'svelte';
  import {
    Check,
    Download,
    KeyRound,
    LoaderCircle,
    RefreshCw,
    SquareTerminal,
  } from '@lucide/svelte';
  import { CopyButton } from '@ririv/agent-ui';
  import { BRIDGE_CONTEXT_KEY, type BridgeClient } from '$lib/appServer';
  import {
    createTermuxIntegrationApi,
    TERMUX_ALLOW_EXTERNAL_APPS_COMMAND,
    TERMUX_EXECUTOR,
    type TermuxIntegrationStatus,
  } from '$lib/android/termuxIntegration';
  import type { StatusRefresh } from '$lib/android/settingsStatusWatch';
  import { createPolledStatus } from '$lib/android/polledStatus.svelte';
  import { sharedMessageStore } from '$lib/stores/sharedMessageStore.svelte';
  import * as m from '$lib/paraglide/messages.js';
  import {
    APP_BLOCK_BUTTON_SECONDARY_CLASS,
    APP_INLINE_BUTTON_CLASS,
  } from '$lib/styles/appControls';
  import SettingsGroup from '../components/SettingsGroup.svelte';
  import SettingsRow from '../components/SettingsRow.svelte';
  import PermissionGrantAction from '../components/PermissionGrantAction.svelte';

  const reportError = (error: unknown) =>
    sharedMessageStore.error(error instanceof Error ? error.message : m.termux_setup_failed());

  const bridge = getContext<BridgeClient>(BRIDGE_CONTEXT_KEY);
  const api = createTermuxIntegrationApi(bridge);
  const status = createPolledStatus<
    TermuxIntegrationStatus,
    'install' | 'grant' | 'verify' | 'open'
  >(api.status, reportError, checkConnection);
  let mounted = false;
  onMount(() => {
    mounted = true;
    const stop = status.start();
    return () => {
      mounted = false;
      stop();
    };
  });

  let current = $derived(status.view.type === 'ready' ? status.view.value : null);
  let connection = $state<'waiting' | 'checking' | 'connected' | 'blocked' | 'failed'>('waiting');

  // 连通检测会实际启动 Termux 命令。普通节拍只查安装和授权，不能不断执行命令。
  async function checkConnection(value: TermuxIntegrationStatus, reason: StatusRefresh) {
    if (!value.installed || value.permission.type !== 'granted') {
      connection = 'waiting';
      return;
    }
    if (reason === 'tick') {
      if (connection === 'connected' && value.externalApps.type === 'allowed') return;
      if (connection === 'blocked' && value.externalApps.type === 'blocked') return;
      if (connection === 'failed') return;
    }
    connection = 'checking';
    await status.run('verify', async () => {
      const result = await api.verify();
      if (!mounted || document.hidden) {
        connection = 'waiting';
        return result;
      }
      if (result.installed && result.externalApps.type === 'allowed') {
        await bridge.prepareOnDeviceExecutor(TERMUX_EXECUTOR);
        connection = 'connected';
      } else {
        connection = result.installed && result.externalApps.type === 'blocked' ? 'blocked' : 'waiting';
      }
      return result;
    });
    if (connection === 'checking') connection = 'failed';
  }
</script>

{#snippet done(label: string)}
  <span class="flex shrink-0 items-center gap-1 text-[13px] text-text-muted">
    <Check size={14} />{label}
  </span>
{/snippet}

<SettingsGroup title={m.termux_setup_title()} description={m.termux_setup_description()}>
  {#if current}
    <SettingsRow
      icon={Download}
      title={m.termux_setup_install_title()}
      description={m.termux_setup_install_description()}
    >
      {#snippet trailing()}
        {#if current.installed}
          {@render done(m.termux_setup_installed())}
        {:else}
          <button
            type="button"
            class={APP_INLINE_BUTTON_CLASS}
            disabled={status.working !== null}
            onclick={() =>
              void status.run('install', async () => {
                await api.install();
                return api.status();
              })}
          >
            {m.termux_setup_install_action()}
          </button>
        {/if}
      {/snippet}
    </SettingsRow>

    <SettingsRow
      icon={KeyRound}
      title={m.termux_setup_permission_title()}
      description={current.installed
        ? m.termux_setup_permission_description()
        : m.termux_setup_requires_install()}
    >
      {#snippet trailing()}
        {#if current.installed}
          <PermissionGrantAction
            state={current.permission}
            title={m.termux_setup_permission_title()}
            working={status.working === 'grant'}
            disabled={status.working !== null}
            onGrant={() => void status.run('grant', api.grant)}
          />
        {/if}
      {/snippet}
    </SettingsRow>

    {#snippet externalAppsDetail()}
      <div class="flex items-start gap-1 rounded-control bg-surface-hover py-1.5 pr-1 pl-3">
        <code
          class="selectable-content min-w-0 flex-1 py-1 font-mono text-xs leading-relaxed break-all text-text-secondary"
          >{TERMUX_ALLOW_EXTERNAL_APPS_COMMAND}</code
        >
        <CopyButton content={TERMUX_ALLOW_EXTERNAL_APPS_COMMAND} />
      </div>
      {#if current?.installed}
        <button
          type="button"
          class="self-start {APP_INLINE_BUTTON_CLASS}"
          disabled={status.working !== null}
          onclick={() => void status.run('open', async () => {
            const result = await api.open();
            connection = 'waiting';
            return result;
          })}
        >
          {m.termux_setup_open()}
        </button>
      {/if}
    {/snippet}
    <!-- 第三步的命令块放在行的展开块里，检测通过后收起。 -->
    <SettingsRow
      icon={SquareTerminal}
      title={m.termux_setup_external_title()}
      description={connection === 'connected'
        ? m.termux_setup_external_ok_description()
        : m.termux_setup_external_description()}
      alert={connection === 'blocked'
        ? m.termux_setup_external_blocked_description()
        : connection === 'failed' ? m.termux_setup_failed() : undefined}
      detail={connection !== 'connected' ? externalAppsDetail : undefined}
    >
      {#snippet trailing()}
        {#if connection === 'connected'}
          {@render done(m.termux_setup_verified())}
        {:else if connection === 'checking'}
          <span role="status" class="flex shrink-0 items-center gap-1 text-[13px] text-text-muted">
            <LoaderCircle size={14} class="animate-spin motion-reduce:animate-none" />
            {m.termux_setup_verifying()}
          </span>
        {/if}
      {/snippet}
    </SettingsRow>
  {:else if status.view.type === 'error'}
    <div class="p-3">
      <button
        type="button"
        class={APP_BLOCK_BUTTON_SECONDARY_CLASS}
        disabled={status.working !== null}
        onclick={status.refresh}><RefreshCw size={16} />{m.local_adb_refresh()}</button
      >
    </div>
  {/if}
</SettingsGroup>
