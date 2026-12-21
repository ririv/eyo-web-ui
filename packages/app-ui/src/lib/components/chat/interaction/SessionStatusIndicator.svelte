<script lang="ts">
  import type { Snippet } from 'svelte';
  import { Check, RotateCw, SlidersHorizontal } from '@lucide/svelte';
  import { Popover } from '@ririv/shared-kit-svelte';
  import { fade } from 'svelte/transition';
  import { McpIcon } from '@ririv/agent-ui';
  import { McpServerState, type EnvironmentConnectionStatus, type McpStartupStatus } from '$lib/types';
  import { appView } from '$lib/stores/appState.svelte';
  import { parseExecutionEnvironmentId } from '$lib/executionProviders/executionEnvironment';
  import ExecutionEnvironmentIcon from '$lib/components/execution/ExecutionEnvironmentIcon.svelte';
  import * as m from '$lib/paraglide/messages.js';

  /**
   * 会话级状态收在一个圆点按钮里，弹层按来源分组（最多三个）。
   * 没有状态的来源不出现。
   */
  let {
    mcp,
    environment,
    onReconnectEnvironment,
    triggerClass = '',
  }: {
    mcp: Record<string, McpStartupStatus> | null;
    environment: EnvironmentConnectionStatus | null;
    onReconnectEnvironment?: () => Promise<void>;
    triggerClass?: string;
  } = $props();

  type SourceId = 'environment' | 'mcp';
  type Severity = 'failed' | 'pending' | 'resolved';
  type ShownEnvironment = { state: 'connecting' | 'failed' | 'connected'; environmentId: string; name: string; error?: string };
  const maxVisibleSources = 3;
  // 连接中是每次启动都会经历的正常过程，短时间内连上就不打扰；超过阈值才露出入口。
  const pendingRevealDelayMs = 3000;

  let isOpen = $state(false);
  let triggerElement = $state<HTMLButtonElement>();
  // 失败按内容确认：同样的失败确认过就不再打扰，出现新的失败再亮起。
  let acknowledged = $state<Partial<Record<SourceId, string>>>({});

  let mcpEntries = $derived(Object.entries(mcp ?? {}));
  let mcpFailedCount = $derived(
    mcpEntries.filter(([, item]) => item.state === McpServerState.Failed).length,
  );
  let failureSignatures = $derived<Record<SourceId, string>>({
    environment: environment?.state === 'failed' ? `${environment.environmentId}:${environment.error}` : '',
    mcp: mcpEntries
      .flatMap(([name, item]) => (item.state === McpServerState.Failed ? [`${name}:${item.error}`] : []))
      .sort()
      .join('|'),
  });
  let pending = $derived<Record<SourceId, boolean>>({
    environment: environment?.state === 'connecting',
    mcp: mcpEntries.some(([, item]) => item.state === McpServerState.Starting),
  });

  let revealed = $state<Record<SourceId, boolean>>({ environment: false, mcp: false });
  // 用户在弹层里点了重连：立即显示连接中，不走后台连接的延迟露出；
  // 连上后状态会被清空，这里留住这一行显示“已连接”，直到弹层关闭。
  let reconnecting = $state(false);
  let reconnectTarget = $state<{ environmentId: string; name: string } | null>(null);
  let shownEnvironment = $derived<ShownEnvironment | null>(
    environment ?? (reconnectTarget && { ...reconnectTarget, state: reconnecting ? 'connecting' : 'connected' }),
  );
  $effect(() => {
    if (!isOpen) reconnectTarget = null;
  });
  function revealAfterDelay(source: SourceId, isPending: boolean) {
    if (!isPending) {
      revealed[source] = false;
      return;
    }
    const timer = window.setTimeout(() => (revealed[source] = true), pendingRevealDelayMs);
    return () => window.clearTimeout(timer);
  }
  $effect(() => revealAfterDelay('environment', pending.environment));
  $effect(() => revealAfterDelay('mcp', pending.mcp));

  function severityOf(source: SourceId): Severity | null {
    const signature = failureSignatures[source];
    if (signature && signature !== acknowledged[source]) return 'failed';
    if (source === 'environment' && reconnectTarget) {
      return shownEnvironment?.state === 'connecting' ? 'pending' : 'resolved';
    }
    if (pending[source] && revealed[source]) return 'pending';
    return null;
  }

  let sources = $derived(
    (['environment', 'mcp'] as const)
      .map((id) => ({ id, severity: severityOf(id) }))
      .filter((source): source is { id: SourceId; severity: Severity } => source.severity !== null)
      .slice(0, maxVisibleSources),
  );
  let severity = $derived<Severity>(
    (['failed', 'pending', 'resolved'] as const).find((level) => sources.some((source) => source.severity === level)) ?? 'pending',
  );
  const dotFeedbackClass =
    'transition-[scale,box-shadow] duration-[var(--motion-fast)] motion-reduce:transition-none group-hover:scale-120 group-hover:ring-4 group-data-open:scale-120 group-data-open:ring-4';
  let summary = $derived(sources.map(({ id, severity }) => summaryOf(id, severity)).join('\n'));

  function summaryOf(source: SourceId, severity: Severity) {
    if (source === 'environment' && shownEnvironment) {
      if (severity === 'failed') return m.chat_environment_failed_short({ name: shownEnvironment.name });
      if (severity === 'resolved') return m.chat_environment_connected_short({ name: shownEnvironment.name });
      return m.chat_environment_connecting_short({ name: shownEnvironment.name });
    }
    return severity === 'failed' ? m.chat_mcp_failed_short({ count: mcpFailedCount }) : m.chat_mcp_initializing_short();
  }

  function mcpStateLabel(item: McpStartupStatus) {
    switch (item.state) {
      case McpServerState.Starting:
        return m.chat_mcp_state_starting();
      case McpServerState.Ready:
        return m.chat_mcp_state_ready();
      case McpServerState.Failed:
        return m.chat_mcp_state_failed();
      case McpServerState.Cancelled:
        return m.chat_mcp_state_cancelled();
    }
  }

  function mcpStateDotClass(item: McpStartupStatus) {
    switch (item.state) {
      case McpServerState.Starting:
        return 'bg-info';
      case McpServerState.Ready:
        return 'bg-success';
      case McpServerState.Failed:
        return 'bg-danger';
      case McpServerState.Cancelled:
        return 'bg-text-muted';
    }
  }

  function manage(source: SourceId) {
    isOpen = false;
    if (source === 'environment') appView.selectSettingsPage('execution');
    else appView.switchToPlugins('mcp');
  }

  async function reconnectEnvironment() {
    if (!onReconnectEnvironment || !environment || reconnecting) return;
    reconnectTarget = { environmentId: environment.environmentId, name: environment.name };
    reconnecting = true;
    try {
      await onReconnectEnvironment();
    } finally {
      reconnecting = false;
    }
  }

  function acknowledgeFailures() {
    for (const source of sources) {
      if (source.severity === 'failed') acknowledged[source.id] = failureSignatures[source.id];
    }
    isOpen = false;
  }
</script>

{#snippet sourceIcon(source: SourceId, size: number)}
  {#if source === 'environment' && shownEnvironment}
    <ExecutionEnvironmentIcon environment={parseExecutionEnvironmentId(shownEnvironment.environmentId)} {size} />
  {:else}
    <McpIcon {size} class="shrink-0" />
  {/if}
{/snippet}

{#snippet statusRow(name: string, label: string, dotClass: string, error?: string, trailing?: Snippet)}
  <div class="flex min-w-0 items-start gap-1.5 rounded-control px-2 py-1.5">
    <span class="flex w-3.5 shrink-0 justify-center pt-1.5">
      <span class="size-1.5 rounded-full {dotClass}"></span>
    </span>
    <div class="min-w-0 flex-1">
      <div class="flex min-w-0 items-center justify-between gap-3">
        <span class="truncate text-xs font-medium text-text-secondary">{name}</span>
        {#if trailing}
          {@render trailing()}
        {:else}
          <span class="shrink-0 text-[11px] text-text-muted">{label}</span>
        {/if}
      </div>
      {#if error}
        <p class="mt-0.5 line-clamp-2 text-[11px] leading-4 text-danger">{error}</p>
      {/if}
    </div>
  </div>
{/snippet}

{#snippet details(source: SourceId, title: string, body: Snippet)}
  <div class="flex items-center justify-between gap-2 px-2 pt-1 pb-1.5">
    <div class="flex items-center gap-1.5 text-[13px] font-semibold text-text-primary">
      <span class="text-text-muted">{@render sourceIcon(source, 14)}</span>
      <span>{title}</span>
    </div>
    <button
      type="button"
      class="-mr-2 flex shrink-0 items-center gap-1.5 rounded-control px-2 py-1 text-xs text-text-muted transition-colors hover:bg-surface-hover"
      onclick={() => manage(source)}
    >
      <SlidersHorizontal size={13} />
      <span>{m.chat_mcp_manage()}</span>
    </button>
  </div>
  {@render body()}
{/snippet}

{#snippet environmentBody()}
  {#if shownEnvironment?.state === 'failed'}
    {@render statusRow(
      shownEnvironment.name,
      m.chat_mcp_state_failed(),
      'bg-danger',
      shownEnvironment.error,
      onReconnectEnvironment ? reconnectButton : undefined,
    )}
  {:else if shownEnvironment?.state === 'connected'}
    {@render statusRow(shownEnvironment.name, m.chat_mcp_state_ready(), 'bg-success')}
  {:else if shownEnvironment}
    {@render statusRow(
      shownEnvironment.name,
      m.chat_mcp_state_starting(),
      'bg-info',
      undefined,
      reconnecting ? reconnectButton : undefined,
    )}
  {/if}
{/snippet}

{#snippet reconnectButton()}
  <button
    type="button"
    class="-my-1 -mr-1.5 flex size-6 shrink-0 items-center justify-center rounded-control text-text-muted transition-colors enabled:hover:bg-surface-hover enabled:hover:text-text"
    aria-label={reconnecting ? m.chat_mcp_state_starting() : m.chat_environment_reconnect()}
    title={reconnecting ? m.chat_mcp_state_starting() : m.chat_environment_reconnect()}
    disabled={reconnecting}
    onclick={reconnectEnvironment}
  >
    <RotateCw size={13} class={reconnecting ? 'motion-safe:animate-spin' : ''} aria-hidden="true" />
  </button>
{/snippet}

{#snippet mcpBody()}
  <div class="space-y-0.5">
    {#each mcpEntries as [name, item] (name)}
      {@render statusRow(
        name,
        mcpStateLabel(item),
        mcpStateDotClass(item),
        item.state === McpServerState.Failed ? item.error : undefined,
      )}
    {/each}
  </div>
{/snippet}

{#if sources.length > 0}
  <div class="relative shrink-0" transition:fade={{ duration: 150 }}>
    <button
      bind:this={triggerElement}
      type="button"
      class="group flex size-8 touch-target items-center justify-center rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/40 {triggerClass}"
      data-open={isOpen || undefined}
      title={summary}
      aria-label={summary}
      aria-expanded={isOpen}
      onclick={() => (isOpen = !isOpen)}
    >
      <!-- 状态圆点：失败为琥珀色实心点，连接中为蓝色呼吸扩散，重连成功为绿色实心点（弹层关闭后消失）。
           按钮本身不铺底色，悬浮和展开时圆点略微放大并带一圈同色浅环。 -->
      <span class="relative flex size-4 items-center justify-center" aria-hidden="true">
        {#if severity === 'resolved'}
          <span class="size-2 rounded-full bg-success ring-0 ring-success/25 {dotFeedbackClass}"></span>
        {:else if severity === 'failed'}
          <span class="size-2 rounded-full bg-warning ring-0 ring-warning/25 {dotFeedbackClass}"></span>
        {:else}
          <span class="absolute size-2 rounded-full bg-info/50 motion-safe:animate-ping"></span>
          <span class="relative size-2 rounded-full bg-info ring-0 ring-info/25 {dotFeedbackClass}"></span>
        {/if}
      </span>
    </button>

    <span class="sr-only" role="status" aria-live="polite">{summary}</span>

    <Popover
      {isOpen}
      side="bottom"
      align="start"
      exclude={[triggerElement]}
      portalAnchor={triggerElement}
      onClose={() => (isOpen = false)}
      class="w-[min(18rem,calc(100vw-1rem))] p-2"
    >
      <div class="space-y-1.5">
        {#each sources as source, index (source.id)}
          <section class={index > 0 ? 'border-t border-border-subtle pt-1.5' : ''}>
            {#if source.id === 'environment'}
              {@render details(source.id, m.chat_status_environment(), environmentBody)}
            {:else}
              {@render details(source.id, m.chat_mcp_servers(), mcpBody)}
            {/if}
          </section>
        {/each}
      </div>
      {#if severity === 'failed'}
        <div class="mt-1">
          <button
            type="button"
            class="flex w-full items-center justify-center gap-1.5 rounded-control px-2 py-1.5 text-xs text-text-muted transition-colors hover:bg-surface-hover"
            onclick={acknowledgeFailures}
          >
            <Check size={13} />
            <span>{m.chat_mcp_acknowledge()}</span>
          </button>
        </div>
      {/if}
    </Popover>
  </div>
{/if}
