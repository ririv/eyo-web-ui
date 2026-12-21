<script lang="ts">
  import type { Tool } from '@ririv/codex-api/generated/Tool';
  import type { Snippet } from 'svelte';
  import { Switch } from '@ririv/shared-kit-svelte';
  import { ExternalLink, Loader, LogIn } from '@lucide/svelte';
  import type { McpOauthLoginState } from '$lib/plugins/mcpOauthLogin.svelte';
  import McpServerIcon from './McpServerIcon.svelte';
  import type { McpServerIconCache } from '$lib/plugins/mcpServerIcon';
  import type { McpToolDirectory } from '$lib/plugins/mcpServerCatalog.svelte';
  import {
    APP_ACTION_CONTROL_MUTED_CLASS,
    APP_BLOCK_BUTTON_PRIMARY_CLASS,
    APP_BLOCK_BUTTON_SECONDARY_CLASS,
  } from '$lib/styles/appControls';
  import * as m from '$lib/paraglide/messages.js';

  let { name, directory, iconCache, toggle, actions, onRetry, login }: {
    name: string;
    directory: McpToolDirectory;
    iconCache: McpServerIconCache;
    toggle: {
      enabled: boolean;
      onChange: (enabled: boolean) => void;
    } | null;
    actions: Snippet;
    onRetry: () => void;
    login: { state: McpOauthLoginState; onStart: () => void; onReopen: () => void };
  } = $props();
  const status = $derived(directory.status);
  const showLogin = $derived(login.state.type !== 'idle' || status?.authStatus === 'notLoggedIn');
  const version = $derived(status?.serverInfo?.version);
  const tools = $derived(directory.type === 'ready'
    ? Object.values(directory.status.tools).filter((tool): tool is Tool => tool !== undefined)
    : []);
</script>

<article class="w-full space-y-6" aria-label={name}>
  <header class="flex min-w-0 items-start gap-3">
    <div class="flex size-12 shrink-0 items-center justify-center text-text-secondary">
      <McpServerIcon {status} {iconCache} size={32} fallbackSize={24} />
    </div>
    <div class="min-w-0 flex-1">
      <h1 class="break-words font-semibold text-text-primary">{name}</h1>
      {#if status?.serverInfo?.description}
        <p class="selectable-content mt-1 break-words whitespace-pre-wrap text-sm text-text-secondary">{status.serverInfo.description}</p>
      {/if}
    </div>
    <div class="flex shrink-0 flex-col items-center gap-1.5">
      {#if toggle}
        <Switch
          checked={toggle.enabled}
          label={m.plugins_toggle_mcp_server({ name })}
          onChange={toggle.onChange}
        />
      {/if}
      {@render actions()}
    </div>
  </header>

  {#if version}
    <dl class="selectable-content grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 text-sm">
      <dt class="text-text-muted">{m.plugins_package_info_version()}</dt>
      <dd class="min-w-0 break-words">{version}</dd>
    </dl>
  {/if}

  {#if showLogin}
    <section class="space-y-2.5" aria-label={m.plugins_mcp_auth_login()}>
      {#if login.state.type === 'starting' || login.state.type === 'presenting' || login.state.type === 'waiting'}
        <div role="status"
          class="flex w-full items-center justify-center gap-2 rounded-control bg-surface-hover px-3 py-2.5 text-sm font-medium text-text-secondary">
          <Loader size={16} class="animate-spin" />
          {login.state.type === 'starting' ? m.login_starting() : m.login_browser_pending()}
        </div>
        {#if login.state.type === 'waiting'}
          <button type="button" class={APP_BLOCK_BUTTON_SECONDARY_CLASS} onclick={login.onReopen}>
            <ExternalLink size={16} />{m.login_reopen_browser()}
          </button>
        {/if}
      {:else if login.state.type === 'closed' || login.state.type === 'windowFailed'}
        <p class="text-sm text-text-secondary" role={login.state.type === 'windowFailed' ? 'alert' : 'status'}>
          {login.state.type === 'windowFailed' ? m.plugins_auth_window_open_failed() : m.plugins_mcp_auth_window_closed()}
        </p>
        <button type="button" class={APP_BLOCK_BUTTON_SECONDARY_CLASS} onclick={login.onReopen}>
          <ExternalLink size={16} />{m.plugins_auth_continue()}
        </button>
      {:else}
        <p class="text-sm text-text-secondary" role={login.state.type === 'failed' ? 'alert' : undefined}>
          {login.state.type === 'failed' ? m.plugins_mcp_auth_failed() : m.plugins_mcp_auth_required()}
        </p>
        <button type="button" class={APP_BLOCK_BUTTON_PRIMARY_CLASS} onclick={login.onStart}>
          <LogIn size={16} />{m.plugins_mcp_auth_login()}
        </button>
      {/if}
    </section>
  {/if}

  <section class="space-y-3" aria-label={m.plugins_mcp_details_tools()}>
    <h2 class="text-sm font-semibold">{m.plugins_mcp_details_tools()}</h2>
    {#if directory.type === 'loading'}
      <p role="status" class="text-sm text-text-muted">{m.plugins_mcp_tools_loading()}</p>
    {:else if directory.type === 'disabled'}
      <p class="text-sm text-text-muted">{m.plugins_mcp_details_tools_unavailable()}</p>
    {:else if directory.type === 'failed'}
      <div class="flex flex-wrap items-center gap-2 text-sm text-text-muted">
        <p role="alert">{m.plugins_mcp_details_tools_failed()}</p>
        <button type="button" class="touch-target {APP_ACTION_CONTROL_MUTED_CLASS}" onclick={onRetry}
          >{m.plugins_mcp_tools_retry()}</button>
      </div>
    {:else if tools.length === 0}
      <p class="text-sm text-text-muted">{m.plugins_mcp_details_no_tools()}</p>
    {:else}
      <ul class="selectable-content space-y-3">
        {#each tools as tool (tool.name)}
          <li class="space-y-1 break-words">
            <div class="text-sm font-medium text-text-primary">{tool.title || tool.name}</div>
            {#if tool.description}
              <p class="whitespace-pre-wrap text-sm text-text-secondary">{tool.description}</p>
            {/if}
          </li>
        {/each}
      </ul>
    {/if}
  </section>
</article>
