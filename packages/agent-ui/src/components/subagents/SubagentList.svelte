<script lang="ts">
  import { onMount } from 'svelte';
  import { CircleCheck, CircleStop, CircleX, Clock3, LoaderCircle } from '@lucide/svelte';
  import { AppListRow } from '@ririv/shared-kit-svelte';
  import type { SubagentNode, SubagentStatus } from '../../model/index.js';
  import * as m from '../../paraglide/messages.js';

  const statusAppearance = {
    waiting: { Icon: Clock3, label: m.chat_header_agent_waiting, tone: 'text-warning' },
    running: { Icon: LoaderCircle, label: m.chat_header_agent_running, tone: 'text-info' },
    failed: { Icon: CircleX, label: m.chat_header_agent_failed, tone: 'text-danger' },
    interrupted: { Icon: CircleStop, label: m.chat_header_agent_interrupted, tone: 'text-violet-500 dark:text-violet-300' },
    completed: { Icon: CircleCheck, label: m.chat_header_agent_completed, tone: 'text-success' },
  } satisfies Record<Exclude<SubagentStatus, 'unknown'>, { Icon: typeof CircleCheck; label: () => string; tone: string }>;

  let {
    nodes,
    root,
    currentThreadId,
    showRoot = true,
    onSelect,
  }: {
    nodes: SubagentNode[];
    root: { threadId: string; label: string };
    currentThreadId: string;
    /** 主会话内的任务轨道不需要「返回主会话」这一行。 */
    showRoot?: boolean;
    onSelect: (threadId: string) => void;
  } = $props();
  let list = $state<HTMLDivElement>();
  onMount(() => {
    list?.querySelector('[aria-current="page"]')?.scrollIntoView({ block: 'nearest' });
  });
</script>

{#snippet rows(items: SubagentNode[], nested = false)}
  <ul class:branches={nested} class="m-0 list-none p-0">
    {#each items as node (node.threadId)}
      {@const id = node.threadId}
      {@const selected = id === currentThreadId}
      {@const status = node.status}
      <li class="relative" aria-current={selected ? 'page' : undefined}>
        {#if nested}<span class="branch-link" aria-hidden="true"></span>{/if}
        {#snippet statusBadge()}
          {#if status !== 'unknown'}
            {@const { Icon, label, tone } = statusAppearance[status]}
            {@const description = label()}
            <span class="flex size-4 items-center justify-center {tone}" title={description}>
              <Icon
                size={16}
                aria-hidden="true"
                class={status === 'running' ? 'motion-safe:animate-spin' : undefined}
              />
              <span class="sr-only">{description}</span>
            </span>
          {/if}
        {/snippet}
        <AppListRow
          {selected}
          radius="menu"
          trailing={status === 'unknown' ? undefined : statusBadge}
          onclick={() => onSelect(id)}
        >
          <span class="block truncate text-text-primary">{node.label}</span>
        </AppListRow>
        {#if node.children.length > 0}{@render rows(node.children, true)}{/if}
      </li>
    {/each}
  </ul>
{/snippet}

<div bind:this={list}>
  {#if showRoot}
    <div
      aria-current={root.threadId === currentThreadId ? 'page' : undefined}
      class="mb-1 border-b border-border-subtle pb-1"
    >
      <AppListRow
        selected={root.threadId === currentThreadId}
        radius="menu"
        onclick={() => onSelect(root.threadId)}
      >
        <span class="block text-text-primary">{m.chat_header_main_thread()}</span>
        <span class="block truncate text-xs text-text-muted">{root.label}</span>
      </AppListRow>
    </div>
  {/if}
  {@render rows(nodes)}
</div>

<style>
  .branches {
    margin-left: 10px;
    padding-left: 16px;
  }
  .branches > li::before {
    content: '';
    position: absolute;
    left: -16px;
    top: 0;
    bottom: 0;
    width: 1px;
    background: var(--color-border-subtle);
  }
  .branches > li:last-child::before {
    bottom: auto;
    height: 20px;
  }
  .branch-link {
    position: absolute;
    left: -16px;
    top: 20px;
    width: 12px;
    height: 1px;
    background: var(--color-border-subtle);
    pointer-events: none;
  }
</style>
