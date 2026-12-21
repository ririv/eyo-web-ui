<script lang="ts" generics="TTab extends DockTab">
  import type { Snippet } from 'svelte';
  import DockTabBar from './DockTabBar.svelte';
  import type { DockTab } from './types';

  let {
    tabs,
    activeTabId,
    onBack,
    onActivate,
    onClose,
    onAdd,
    closeLabel,
    addLabel,
    backLabel,
    tabContent,
    content,
    class: className = '',
  }: {
    tabs: readonly TTab[];
    activeTabId: string;
    onBack?: () => void;
    onActivate: (tab: TTab) => void;
    onClose?: (tab: TTab) => void;
    /** 参数是触发按钮，便于调用方在它旁边弹出选择菜单。 */
    onAdd?: (trigger: HTMLElement) => void;
    closeLabel: (tab: TTab) => string;
    addLabel?: string;
    backLabel?: string;
    tabContent?: Snippet<[TTab, boolean]>;
    content: Snippet<[TTab]>;
    class?: string;
  } = $props();

  let activeTab = $derived(tabs.find((tab) => tab.id === activeTabId));
</script>

<section class="flex h-full min-h-0 w-full min-w-0 flex-col bg-bg-primary {className}">
  <DockTabBar
    {tabs}
    {activeTabId}
    {onBack}
    {onActivate}
    {onClose}
    {onAdd}
    {closeLabel}
    {addLabel}
    {backLabel}
    {tabContent}
  />

  {#if activeTab}
    <div class="min-h-0 min-w-0 flex-1 overflow-hidden">
      {@render content(activeTab)}
    </div>
  {/if}
</section>
