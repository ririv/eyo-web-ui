<script lang="ts">
  import { getContext, onMount } from 'svelte';
  import { Package, Plus } from '@lucide/svelte';
  import { hookEventLabel } from '@ririv/agent-ui';
  import type { AppSummary } from '@ririv/codex-api/generated/v2/AppSummary';
  import type { PluginDetail } from '@ririv/codex-api/generated/v2/PluginDetail';
  import { BRIDGE_CONTEXT_KEY, type BridgeClient } from '$lib/appServer';
  import {
    canInstallMarketplacePlugin, marketplacePluginName, type MarketplacePluginRef, pluginMarketplace,
  } from '$lib/plugins/pluginMarketplace';
  import {
    APP_DETAIL_PRIMARY_ACTION_CLASS, APP_DETAIL_SECONDARY_ACTION_CLASS, type AppPageContentWidth,
  } from '$lib/styles/appControls';
  import { dialogStore } from '$lib/stores/dialogStore.svelte';
  import * as m from '$lib/paraglide/messages.js';
  import PluginPackageContentsOverview from './PluginPackageContentsOverview.svelte';
  import PluginDetailHeader from './PluginDetailHeader.svelte';
  import PluginPageScroll from './PluginPageScroll.svelte';

  let { reference, width, onTitle, onChange }: {
    reference: MarketplacePluginRef;
    width: AppPageContentWidth;
    onTitle: (title: string) => void;
    onChange: () => void;
  } = $props();
  const bridge = getContext<BridgeClient>(BRIDGE_CONTEXT_KEY);
  const api = pluginMarketplace(bridge);
  type Load = { type: 'loading' } | { type: 'ready'; detail: PluginDetail } | { type: 'failed'; message: string };
  let result = $state.raw<Load>({ type: 'loading' });
  let operation = $state<'idle' | 'changing'>('idle');
  let auth = $state.raw<readonly AppSummary[]>([]);
  let closedAuthorizations = $state.raw<readonly string[]>([]);
  let issue = $state('');
  const errorMessage = (error: unknown) => error instanceof Error ? error.message : String(error);

  function authorizationUrl(app: AppSummary) {
    if (!app.installUrl) return null;
    try {
      const url = new URL(app.installUrl);
      return url.protocol === 'https:' && !url.username && !url.password ? url.href : null;
    } catch {
      return null;
    }
  }

  async function load() {
    try {
      const detail = await api.read(reference);
      result = { type: 'ready', detail };
      onTitle(marketplacePluginName(detail.summary));
    } catch (error) {
      result = { type: 'failed', message: errorMessage(error) };
    }
  }
  onMount(() => { void load(); });

  async function change(action: () => Promise<unknown>, affectsCatalog = true) {
    if (operation !== 'idle') return;
    operation = 'changing';
    issue = '';
    try {
      await action();
      if (affectsCatalog) {
        onChange();
        await load();
      }
    } catch (error) {
      issue = errorMessage(error);
    } finally {
      operation = 'idle';
    }
  }

  async function install() {
    return change(async () => {
      auth = (await api.install(reference)).appsNeedingAuth;
      closedAuthorizations = [];
    });
  }

  function authorize(appId: string, url: string) {
    const openedFor = reference;
    return change(async () => {
      const outcome = await bridge.openPluginAuthorizationWindow(url, { type: 'connector' });
      if (outcome !== 'closed' || reference !== openedFor) return;
      if (!closedAuthorizations.includes(appId)) closedAuthorizations = [...closedAuthorizations, appId];
      if (await api.appIsAccessible(appId) && reference === openedFor) {
        auth = auth.filter(({ id }) => id !== appId);
      }
    }, false);
  }

  function uninstall(detail: PluginDetail) {
    dialogStore.confirm({
      title: m.plugins_package_uninstall(),
      message: m.plugins_package_uninstall_confirm({ name: marketplacePluginName(detail.summary) }),
      intent: 'danger',
      onConfirm: () => change(async () => {
        await api.uninstall(detail.summary.id);
        auth = [];
        closedAuthorizations = [];
      }),
    });
  }
</script>

{#snippet top()}
  {#if result.type === 'ready'}
    {@const detail = result.detail}
    {@const summary = detail.summary}
    <PluginDetailHeader title={marketplacePluginName(summary)}>
      {#snippet leading()}<Package size={24} aria-hidden="true" />{/snippet}
      {#snippet actions()}
        {#if summary.installed}
          <button type="button" class={APP_DETAIL_SECONDARY_ACTION_CLASS} disabled={operation !== 'idle'} onclick={() => uninstall(detail)}>
            {m.plugins_package_uninstall()}
          </button>
          <button type="button" class={APP_DETAIL_SECONDARY_ACTION_CLASS} disabled={operation !== 'idle' || summary.availability !== 'AVAILABLE'} onclick={() => void change(() => api.setEnabled(summary.id, !summary.enabled))}>
            {summary.enabled ? m.plugins_market_disable() : m.plugins_market_enable()}
          </button>
        {:else if canInstallMarketplacePlugin(summary)}
          <button type="button" class={APP_DETAIL_PRIMARY_ACTION_CLASS} disabled={operation !== 'idle'} onclick={() => void install()}>
            <Plus size={16} aria-hidden="true" />
            {m.plugins_market_install()}
          </button>
        {/if}
      {/snippet}
      {#snippet feedback()}
        {#if !summary.installed}
          <p class="text-xs text-text-muted">
            {canInstallMarketplacePlugin(summary) ? m.plugins_market_install_warning() : m.plugins_market_unavailable()}
          </p>
        {/if}
        {#if operation === 'changing'}
          <p role="status" class="text-xs text-text-muted">{m.plugins_market_working()}</p>
        {/if}
        {#if issue}
          <p role="alert" class="selectable-content whitespace-pre-wrap break-words text-xs text-danger">{issue}</p>
        {/if}
      {/snippet}
    </PluginDetailHeader>
  {/if}
{/snippet}

<article aria-label={m.plugins_market_package()} class="flex min-h-0 min-w-0 flex-1 flex-col text-sm">
  <PluginPageScroll label={m.plugins_market_package()} {width} top={result.type === 'ready' ? top : undefined}>
  <div class="selectable-content space-y-6">
    {#if result.type === 'loading'}
      <p role="status" class="text-text-muted">{m.plugins_package_loading()}</p>
    {:else if result.type === 'failed'}
      <p role="alert" class="break-words text-danger">{result.message}</p>
    {:else}
      {@const detail = result.detail}
      {@const summary = detail.summary}
      <div class="space-y-2">
        <p class="break-words text-xs text-text-muted">{m.plugins_market_source({ name: detail.marketplaceName })}</p>
        {#if detail.description}
          <p class="whitespace-pre-wrap break-words text-text-secondary">{detail.description}</p>
        {/if}
        {#if summary.localVersion || summary.version}
          <p class="text-xs text-text-muted">{m.plugins_package_info_version()} · {summary.localVersion ?? summary.version}</p>
        {/if}
      </div>
      <PluginPackageContentsOverview skills={detail.skills} mcpServers={detail.mcpServers} />
      {#if detail.hooks.length > 0}
        <section class="space-y-2" aria-label={m.plugins_market_hooks()}>
          <h2 class="font-semibold text-text-primary">{m.plugins_market_hooks()}</h2>
          <p class="text-text-secondary">{m.plugins_package_hook_declared({
            events: Array.from(new Set(detail.hooks.map(({ eventName }) => eventName))).map(hookEventLabel).join(' · '),
          })}</p>
          <p class="text-xs text-text-muted">{m.plugins_market_hooks_warning()}</p>
        </section>
      {/if}
      {#if detail.apps.length > 0}
        <p>{m.plugins_market_apps()}: {detail.apps.map(({ name }) => name).join(' · ')}</p>
      {/if}
      {#if auth.length > 0}
        <p role="status">{m.plugins_market_auth_needed({ names: auth.map(({ name }) => name).join(' · ') })}</p>
        <div class="flex flex-wrap gap-2">
          {#each auth as app (app.id)}
            {@const url = authorizationUrl(app)}
            {#if url}
              <button type="button" class={APP_DETAIL_SECONDARY_ACTION_CLASS} disabled={operation !== 'idle'} onclick={() => void authorize(app.id, url)}>
                {closedAuthorizations.includes(app.id) ? m.plugins_market_authorize_continue({ name: app.name }) : m.plugins_market_authorize({ name: app.name })}
              </button>
            {/if}
          {/each}
        </div>
      {/if}
    {/if}
  </div>
  </PluginPageScroll>
</article>
