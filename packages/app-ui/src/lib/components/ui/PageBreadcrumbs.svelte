<script lang="ts">
  import { ChevronRight } from '@lucide/svelte';
  import { OverlayScrollbar } from '@ririv/agent-ui';
  import { APP_ACTION_CONTROL_CLASS, APP_COMPACT_CONTROL_SIZE } from '$lib/styles/appControls';

  let {
    label,
    items,
    overflow = 'truncate',
    current = 'page',
  }: {
    label: string;
    items: readonly ({ key: string; label: string; title?: string } & (
      | { href?: string; onclick?: never }
      | { href?: never; onclick: () => void }
    ))[];
    overflow?: 'truncate' | 'scroll';
    current?: 'page' | 'location';
  } = $props();

  let navigation = $state<HTMLElement>();
  let list = $state<HTMLElement>();
  const navigationId = $props.id();
  const scrollable = $derived(overflow === 'scroll');
  const itemClass = $derived(`breadcrumb-label min-w-0 justify-center text-center font-medium ${APP_ACTION_CONTROL_CLASS} focus-visible:ring-2 focus-visible:ring-border-strong focus-visible:outline-none focus-visible:ring-inset ${scrollable ? `${APP_COMPACT_CONTROL_SIZE.heightClass} max-w-40 touch-target` : ''}`);
  $effect(() => {
    if (!navigation || !scrollable) return;
    // 路径增加层级时保持当前位置可见，上级仍可横向滑动访问。
    void items;
    navigation.scrollLeft = navigation.scrollWidth;
  });
</script>

{#if scrollable}
  <div class="relative min-w-0">
    {@render trail('overlay-scrollbar-target min-w-0 overflow-x-auto overscroll-x-contain')}
    <OverlayScrollbar container={navigation} content={list} controls={navigationId} {label} orientation="horizontal" mode="indicator" />
  </div>
{:else}
  {@render trail()}
{/if}

{#snippet trail(navClass?: string)}
<nav bind:this={navigation} id={navigationId} aria-label={label} class={navClass}>
  <ol bind:this={list} class="flex min-w-0 items-center gap-1 text-sm {scrollable ? 'w-max whitespace-nowrap' : ''}">
    {#each items as item, index (item.key)}
      {@const ariaCurrent = index === items.length - 1 ? current : undefined}
      <li class="flex min-w-0 items-center gap-1 {scrollable || index === 0 ? 'shrink-0' : ''}">
        {#if index > 0}
          <ChevronRight size={14} class="shrink-0 text-text-muted" aria-hidden="true" />
        {/if}
        {#if item.onclick}
          <button type="button" class={itemClass} aria-current={ariaCurrent} title={item.title} onclick={item.onclick}>
            <span class="truncate">{item.label}</span>
          </button>
        {:else}
          <a href={item.href} aria-current={ariaCurrent} title={item.title} class={itemClass}>
            <span class="truncate">{item.label}</span>
          </a>
        {/if}
      </li>
    {/each}
  </ol>
</nav>
{/snippet}

<style>
  /* 面包屑是页面导航控件，不使用正文链接的主题色。 */
  .breadcrumb-label {
    color: var(--color-text-tertiary);
  }

  .breadcrumb-label[aria-current] {
    color: var(--color-text-primary);
  }

  a.breadcrumb-label:not([href]) {
    background: transparent;
  }
</style>
