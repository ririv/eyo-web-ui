<script lang="ts">
  import { untrack } from 'svelte';
  import type {
    NativeControl,
    NativeControlPublisher,
    NativeMenuMeter,
  } from '$lib/bridge/nativeEditor.svelte';
  import { Scissors } from '@lucide/svelte';
  import { Popover, PopoverScrollArea } from '@ririv/shared-kit-svelte';
  import BottomSheet from '$lib/components/ui/BottomSheet.svelte';
  import * as m from '$lib/paraglide/messages.js';
  import type { ConversationTokenUsage } from '@ririv/codex-api-adapter';

  import { describeContextUsage, describeRecentTokenBreakdown, formatTokensCompact } from './contextUsage';
  import ContextUsageRing from './ContextUsageRing.svelte';
  const meterColors = {
    accent: 'text-accent/75',
    warning: 'text-warning',
    critical: 'text-danger',
  } satisfies Record<NativeMenuMeter['tone'], string>;

  type UsageRow = { id: string; label: string; value: string; level: 'total' | 'detail' };

  function formatDetail(tokens: number | null) {
    return tokens === null ? m.context_usage_detail_unavailable() : formatTokensCompact(tokens);
  }

  type Presentation =
    | { type: 'toolbar' }
    | { type: 'native'; publish: NativeControlPublisher }
    | { type: 'sheet'; open: boolean; onClose: () => void };

  let {
    tokenUsage = null,
    onCompact,
    presentation = { type: 'toolbar' },
  }: {
    tokenUsage?: ConversationTokenUsage | null;
    onCompact?: () => void;
    presentation?: Presentation;
  } = $props();

  let isOpen = $state(false);
  let triggerElement = $state<HTMLButtonElement>();

  let usage = $derived.by(() => {
    if (!tokenUsage) return null;
    const { last, total, modelContextWindow } = tokenUsage;
    const recentTokens = formatTokensCompact(last.totalTokens);
    const { percent: remainingPercent, title } = describeContextUsage(tokenUsage);
    const meter: NativeMenuMeter | null =
      remainingPercent == null
        ? null
        : {
            usedPercent: 100 - remainingPercent,
            tone: remainingPercent <= 10 ? 'critical' : remainingPercent <= 20 ? 'warning' : 'accent',
          };
    const latest: UsageRow = {
      id: 'tokens',
      level: 'total',
      label:
        modelContextWindow == null ? m.context_usage_used_tokens() : m.context_usage_used_limit(),
      value:
        modelContextWindow == null
          ? recentTokens
          : `${recentTokens} / ${formatTokensCompact(modelContextWindow)}`,
    };
    const recent = describeRecentTokenBreakdown(last);
    const details: UsageRow[] = recent.type === 'totalOnly' ? [] : [
      { id: 'input', level: 'total', label: m.context_usage_input(), value: formatTokensCompact(recent.input) },
      { id: 'cache-hit', level: 'detail', label: m.context_usage_cache_hit(), value: formatDetail(recent.cacheHit) },
      { id: 'cache-write', level: 'detail', label: m.context_usage_cache_write(), value: formatDetail(recent.cacheWrite) },
      { id: 'output', level: 'total', label: m.context_usage_output(), value: formatTokensCompact(recent.output) },
      { id: 'reasoning', level: 'detail', label: m.context_usage_reasoning(), value: formatDetail(recent.reasoning) },
    ];
    const cumulative: UsageRow = {
      id: 'cumulative',
      level: 'total',
      label: m.context_usage_cumulative(),
      value: formatTokensCompact(total.totalTokens),
    };
    return {
      remainingPercent,
      meter,
      latest,
      details,
      detailsHeading: recent.type === 'totalOnly' ? m.context_usage_total_only() : m.context_usage_latest_request(),
      cumulative,
      title,
    };
  });
  type UsageDetails = NonNullable<typeof usage>;

  function toggleDetails() {
    isOpen = !isOpen;
  }
  function closeDetails() {
    if (presentation.type === 'sheet') presentation.onClose();
    else isOpen = false;
  }

  function compact() {
    closeDetails();
    onCompact?.();
  }

  function nativeRow({ id, label, value }: UsageRow): NativeControl {
    return { type: 'info', id, label: `${label}: ${value}` };
  }

  $effect(() => {
    if (presentation.type !== 'native') return;
    const { publish } = presentation;
    const control: NativeControl = {
      type: 'menu',
      id: 'context',
      section: 'toolbar',
      icon: 'context',
      label: usage?.title ?? m.context_usage_title(),
      enabled: usage !== null,
      items: [
        ...(usage?.meter
          ? [{
              type: 'info' as const,
              id: 'used',
              label: m.context_usage_used_percent({ percent: usage.meter.usedPercent }),
              meter: usage.meter,
            }]
          : []),
        ...(usage ? [nativeRow(usage.latest)] : []),
        ...(usage ? [{ type: 'info' as const, id: 'latest-request', label: usage.detailsHeading }] : []),
        ...(usage?.details.map(nativeRow) ?? []),
        ...(usage ? [nativeRow(usage.cumulative)] : []),
        ...(usage && usage.meter === null
          ? [
              {
                type: 'info',
                id: 'unknown-window',
                label: m.context_usage_window_unknown(),
              } as const,
            ]
          : []),
        ...(usage && onCompact
          ? [
              {
                type: 'action' as const,
                id: 'compact',
                label: m.context_usage_compact(),
                run: onCompact,
              },
            ]
          : []),
      ],
    };
    untrack(() => publish(control));
  });
</script>

{#snippet row(item: UsageRow)}
  <div class="grid grid-cols-[1fr_auto] items-baseline gap-3" class:ps-2={item.level === 'detail'}>
    <dt>{item.label}</dt>
    <dd class="justify-self-end font-medium text-text-secondary tabular-nums">{item.value}</dd>
  </div>
{/snippet}

{#snippet compactAction()}
  {#if onCompact}
    <button
      class="inline-flex items-center gap-1.5 justify-self-end rounded-control px-1.5 py-1 text-[11px] font-medium text-text-tertiary transition-colors duration-[var(--motion-fast)] hover:bg-surface-hover hover:text-text-primary"
      title={m.context_usage_compact()}
      type="button"
      onclick={compact}
    >
      <Scissors size={12} />
      <span>{m.context_usage_compact()}</span>
    </button>
  {/if}
{/snippet}

{#snippet usageDetails(usage: UsageDetails)}
  {#if usage.meter}
    {@const meter = usage.meter}
    <div
      class="space-y-1.5"
      role="meter"
      aria-label={m.context_usage_used_tokens()}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={meter.usedPercent}
      aria-valuetext={m.context_usage_used_percent({ percent: meter.usedPercent })}
    >
      <div class="flex items-baseline justify-between gap-3" aria-hidden="true">
        <span class="text-xs text-text-muted">{m.context_usage_used_tokens()}</span>
        <span class="text-lg leading-none font-semibold text-text-primary tabular-nums"
          >{meter.usedPercent}%</span
        >
      </div>
      <div class="h-1 overflow-hidden rounded-full bg-border-subtle">
        <div
          class="h-full rounded-full bg-current motion-safe:transition-[width,color] {meterColors[
            meter.tone
          ]}"
          style:width={`${meter.usedPercent}%`}
        ></div>
      </div>
    </div>
  {/if}

  <div class="space-y-2 text-xs text-text-muted">
    <dl class="space-y-1">
      {@render row(usage.latest)}
    </dl>
    <div class="space-y-1 border-t border-border-subtle pt-2">
      <p class="text-[11px]">{usage.detailsHeading}</p>
      {#if usage.details.length}
        <dl class="space-y-1">
          {#each usage.details as item (item.id)}
            {@render row(item)}
          {/each}
        </dl>
      {/if}
    </div>
    <dl class="space-y-1 border-t border-border-subtle pt-2">
      {@render row(usage.cumulative)}
    </dl>
    {#if usage.meter == null}
      <p class="text-[11px] text-text-muted">{m.context_usage_window_unknown()}</p>
    {/if}
  </div>
{/snippet}

{#if usage && presentation.type === 'sheet'}
  <BottomSheet isOpen={presentation.open} label={m.context_usage_title()} onClose={closeDetails} actions={compactAction}>
    <div class="space-y-3 px-2 pt-1 pb-2">
      {@render usageDetails(usage)}
    </div>
  </BottomSheet>
{:else if usage && presentation.type === 'toolbar'}
  <div class="relative" role="presentation">
    <button
      bind:this={triggerElement}
      class="flex h-10 w-10 items-center justify-center rounded-full text-text-secondary transition-colors hover:bg-surface-hover md:h-[26px] md:w-[26px] {isOpen
        ? 'bg-surface-selected'
        : ''}"
      title={usage.title}
      aria-label={usage.title}
      aria-expanded={isOpen}
      type="button"
      onclick={toggleDetails}
    >
      <ContextUsageRing percent={usage.remainingPercent} class="size-[26px] md:size-[18px]" />
    </button>

    <Popover
      {isOpen}
      side="top"
      align="center"
      exclude={[triggerElement]}
      onClose={() => (isOpen = false)}
      class="mb-2 w-56"
    >
      <PopoverScrollArea maxHeight="min(352px, 48dvh)" class="space-y-2 p-3">
        <div class="grid grid-cols-[1fr_auto] items-center gap-3">
          <span class="text-[13px] font-semibold text-text-primary"
            >{m.context_usage_title()}</span
          >
          {@render compactAction()}
        </div>

        {@render usageDetails(usage)}
      </PopoverScrollArea>
    </Popover>
  </div>
{/if}
