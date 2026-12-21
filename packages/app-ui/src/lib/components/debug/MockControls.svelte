<script lang="ts">
  import { nativeEditorHost } from '$lib/bridge/nativeEditor.svelte';
  import type { RightPanelInputMode } from '$lib/plugins/rightPanels';
  import { onMount, onDestroy, getContext } from 'svelte';
  import { startMockImeAnimation } from './mockImeAnimation';
  import { appPlatform, type Platform } from '$lib/stores/appPlatform.svelte';
  import { BRIDGE_CONTEXT_KEY, type BridgeClient } from '$lib/appServer';
  import { EXECUTION_ENVIRONMENT_SERVICE_CONTEXT_KEY, type ExecutionEnvironmentService } from '$lib/executionProviders/executionEnvironmentService';
  import { isMockReplyDemoTurn, MockAction, type MockActionType } from '$lib/bridge/mock';
  import { isMock } from '$lib/bridge/mockMode';
  import { serverRetryStore } from '$lib/stores/serverRetryStore.svelte';
  import { AppTabs, StyledSelect, Switch } from '@ririv/shared-kit-svelte';
  import { experimentalFeatureControl, reloadWithExperimentalFeatures } from '$lib/developmentFeatures';
  import { SvgIcon } from '@ririv/icons';
  import * as m from '$lib/paraglide/messages.js';
  import { sharedMessageStore } from '$lib/stores/sharedMessageStore.svelte';
  import { Bug, X, Search, ChevronRight } from '@lucide/svelte';
  import { chatScenarios } from './mock-scenarios/chat';
  import { toolCallScenarios } from './mock-scenarios/toolCalls';
  import { androidToolScenarios } from './mock-scenarios/androidTools';
  import { composerScenarios } from './mock-scenarios/composer';
  import { createMockPluginScenarios } from './mock-scenarios/plugins.svelte';
  import { settingsScenarios } from './mock-scenarios/settings';
  import { notificationScenarios } from './mock-scenarios/notifications';
  import { sidebarScenarios } from './mock-scenarios/sidebar';
  import type { MockEntry, MockSection, MockSectionEntry, MockTab } from './mock-scenarios/types';
  import { viewportScenarios } from './mock-scenarios/viewport';

  let {
    mode,
    rightPanelInputMode = $bindable('system'),
  }: {
    mode: 'scenarios' | 'featuresOnly';
    rightPanelInputMode: RightPanelInputMode | 'system';
  } = $props();

  const experimentalFeatures = experimentalFeatureControl();

  // 场景只修改被模拟的功能；面板开合由调试者自己控制。
  const PANEL_VISIBILITY_KEY = 'infinity.mock-controls.panel-visibility';
  let visible = $state(typeof sessionStorage === 'undefined' || sessionStorage.getItem(PANEL_VISIBILITY_KEY) !== 'collapsed');
  const platformLabelId = $props.id();
  let stopMockIme: (() => void) | undefined;
  $effect(() => {
    nativeEditorHost.debugPanelOpen = visible;
  });
  onDestroy(() => {
    stopMockIme?.();
    nativeEditorHost.debugPanelOpen = false;
  });
  let frame = $state<HTMLDivElement>();
  let surface = $state<HTMLDivElement>();
  let pos = $state<{ x: number; y: number } | null>(null);
  let isDragging = $state(false);
  let dragOffset = $state({ x: 0, y: 0 });
  let dragStart = $state({ x: 0, y: 0 });
  let suppressCollapsedClick = $state(false);
  let replyDemoTurn = $state<{
    threadId: string;
    turnId: string;
    replyPhase: 'replying' | 'finalReplying';
  } | null>(null);
  const replyDemoPhase = $derived.by(() => {
    if (!replyDemoTurn) return null;
    const retry = serverRetryStore.signal;
    return retry?.threadId === replyDemoTurn.threadId && retry.turnId === replyDemoTurn.turnId
      ? 'retrying' : replyDemoTurn.replyPhase;
  });

  const bridge = getContext<BridgeClient>(BRIDGE_CONTEXT_KEY);
  const executionEnvironments =
    getContext<ExecutionEnvironmentService>(EXECUTION_ENVIRONMENT_SERVICE_CONTEXT_KEY);

  const pluginScenarios = createMockPluginScenarios(bridge);

  onMount(() => {
    if (!isMock) return;
    function syncDemoTurn(sessions: NonNullable<ReturnType<BridgeClient['getSessionSnapshot']>>) {
      const threadId = bridge.navigation.activeThreadId;
      const session = threadId ? sessions[threadId] : undefined;
      const turnId = session?.currentTurnId;
      if (threadId && session?.agentTurnRunning && turnId && isMockReplyDemoTurn(turnId)) {
        const turn = session.turns.at(-1);
        const replyPhase = turn?.id === turnId &&
          turn.items.some((item) => item.type === 'agentMessage' && item.phase === 'final_answer')
          ? 'finalReplying' : 'replying';
        if (replyDemoTurn?.threadId !== threadId || replyDemoTurn.turnId !== turnId ||
            replyDemoTurn.replyPhase !== replyPhase) {
          replyDemoTurn = { threadId, turnId, replyPhase };
        }
      } else if (replyDemoTurn) {
        replyDemoTurn = null;
      }
    }
    const stopUpdates = bridge.subscribe(syncDemoTurn);
    const stopSelection = bridge.navigation.subscribe(() => {
      const state = bridge.getSessionSnapshot();
      if (state) syncDemoTurn(state);
    });
    return () => { stopUpdates(); stopSelection(); };
  });

  onDestroy(() => {
    if (typeof window !== 'undefined') {
      removeDragListeners();
    }
  });

  function trigger(action: MockActionType, payload?: string | Record<string, unknown>) {
    console.log(`[MockControls] Triggering action: ${action}`, payload);
    bridge.debugTrigger(action, payload);

    if (action === MockAction.ModelLoading) {
      window.dispatchEvent(new CustomEvent('debug/model/reload', { detail: { type: 'loading' } }));
    } else if (action === MockAction.ModelLoadingClear) {
      window.dispatchEvent(new CustomEvent('debug/model/reload', { detail: { type: 'refresh' } }));
    }
  }

  async function runMockAction(label: string, fn: () => Promise<unknown>) {
    try {
      console.log(`[MockControls] ${label}:`, await fn());
    } catch (err) {
      console.error(`[MockControls] ${label}:`, err);
      sharedMessageStore.error(`${label}: ${err instanceof Error ? err.message : String(err)}`);
    }
  }

  function startDrag(e: PointerEvent, options: { allowButtonTarget?: boolean } = {}) {
    if (!surface) return;
    if (!options.allowButtonTarget && (e.target as HTMLElement).closest('button')) return;
    e.preventDefault();
    isDragging = true;
    suppressCollapsedClick = false;
    dragStart = {
      x: e.clientX,
      y: e.clientY,
    };
    const rect = surface.getBoundingClientRect();
    dragOffset = { x: e.clientX - rect.left, y: e.clientY - rect.top };
    window.addEventListener('pointermove', onDrag);
    window.addEventListener('pointerup', stopDrag);
    window.addEventListener('pointercancel', stopDrag);
  }

  function onDrag(e: PointerEvent) {
    if (!isDragging || !frame) return;
    e.preventDefault();
    const movedX = Math.abs(e.clientX - dragStart.x);
    const movedY = Math.abs(e.clientY - dragStart.y);
    if (!suppressCollapsedClick && movedX <= 4 && movedY <= 4) return;
    suppressCollapsedClick = true;
    const rect = frame.getBoundingClientRect();
    // 用安全区容器作为拖动坐标原点；最终位置由 CSS 按容器尺寸夹定。
    pos = { x: e.clientX - dragOffset.x - rect.left, y: e.clientY - dragOffset.y - rect.top };
  }

  function stopDrag() {
    isDragging = false;
    removeDragListeners();
  }

  function removeDragListeners() {
    window.removeEventListener('pointermove', onDrag);
    window.removeEventListener('pointerup', stopDrag);
    window.removeEventListener('pointercancel', stopDrag);
  }

  function showCollapsedPanel() {
    if (suppressCollapsedClick) {
      suppressCollapsedClick = false;
      return;
    }
    visible = true;
    sessionStorage.removeItem(PANEL_VISIBILITY_KEY);
  }

  function collapsePanel() {
    visible = false;
    sessionStorage.setItem(PANEL_VISIBILITY_KEY, 'collapsed');
  }

  const PLATFORM_LABELS: Record<Platform, string> = {
    android: 'Android',
    ios: 'iOS',
    macos: 'macOS',
    windows: 'Windows',
    linux: 'Linux',
  };

  const act = (action: MockActionType, payload?: string | Record<string, unknown>) => (): void =>
    trigger(action, payload);
  const api = (label: string, fn: () => Promise<unknown>) => (): void =>
    void runMockAction(label, fn);


  function playMockIme() {
    stopMockIme?.();
    stopMockIme = startMockImeAnimation(m.mock_ime_keyboard());
  }

  const scenarioActions = { act, api, trigger };

  const sections: MockSection[] = $derived([
    ...chatScenarios(scenarioActions, bridge, {
      phase: () => replyDemoPhase,
      active: () => replyDemoTurn !== null,
    }),
    ...toolCallScenarios(scenarioActions, bridge),
    notificationScenarios(scenarioActions),
    ...(appPlatform.os === 'android' ? [androidToolScenarios(scenarioActions)] : []),
    sidebarScenarios({ api }, bridge),
    ...composerScenarios(scenarioActions, bridge, executionEnvironments, playMockIme),
    ...viewportScenarios(scenarioActions, bridge),
    ...settingsScenarios(scenarioActions, bridge, executionEnvironments, {
      get: () => rightPanelInputMode,
      set: (mode) => (rightPanelInputMode = mode),
    }),
    ...pluginScenarios(scenarioActions),
  ]);


  let query = $state('');
  let activeTab = $state<MockTab>('main');
  let scenarioList = $state<HTMLDivElement>();
  const tabOptions = $derived<{ value: MockTab; label: string }[]>([
    { value: 'main', label: m.mock_tab_main() },
    { value: 'tools', label: m.mock_tab_tools() },
    { value: 'settings', label: m.mock_tab_settings() },
    { value: 'notifications', label: m.mock_tab_notifications() },
  ]);

  function selectTab(tab: MockTab) {
    if (tab === activeTab) return;
    activeTab = tab;
    if (scenarioList) scenarioList.scrollTop = 0;
  }

  const normalizedQuery = $derived(query.trim().toLowerCase());
  const matchesQuery = (...texts: (string | undefined)[]): boolean =>
    !normalizedQuery || texts.some((text) => text?.toLowerCase().includes(normalizedQuery));

  // 平时按标签浏览；搜索跨标签，分组标题命中时保留整组。
  const visibleSections = $derived(
    sections
      .filter((section) => normalizedQuery !== '' || section.tab === activeTab)
      .map((section) => ({
        ...section,
        entries: matchesQuery(section.title)
          ? section.entries
          : section.entries.flatMap((entry): MockSectionEntry[] => {
              if ('options' in entry) {
                // 搜到任一系统就显示下拉框，菜单仍保留全部候选项。
                return matchesQuery(entry.label, ...entry.options.map((os) => PLATFORM_LABELS[os]))
                  ? [entry] : [];
              }
              if (!('entries' in entry)) {
                return matchesQuery(entry.label, entry.title) ? [entry] : [];
              }
              if (matchesQuery(entry.label)) return [entry];
              const entries = entry.entries.filter((child) => matchesQuery(child.label, child.title));
              return entries.length > 0 ? [{ ...entry, entries }] : [];
            }),
      }))
      .filter((section) => section.entries.length > 0),
  );

  const COLLAPSED_STORAGE_KEY = 'infinity.mock-controls.collapsed';
  let collapsedSections = $state<string[]>(readCollapsedSections());

  function readCollapsedSections(): string[] {
    if (typeof localStorage === 'undefined') return [];
    const stored: unknown = JSON.parse(localStorage.getItem(COLLAPSED_STORAGE_KEY) ?? '[]');
    return Array.isArray(stored) ? stored.filter((id) => typeof id === 'string') : [];
  }

  function toggleSection(id: string) {
    collapsedSections = collapsedSections.includes(id)
      ? collapsedSections.filter((item) => item !== id)
      : [...collapsedSections, id];
    localStorage.setItem(COLLAPSED_STORAGE_KEY, JSON.stringify(collapsedSections));
  }

  // 搜索时展开全部命中分组，避免结果藏在折叠组里。
  const isSectionOpen = (id: string, collapsedByDefault = false): boolean =>
    normalizedQuery !== '' || collapsedSections.includes(id) === collapsedByDefault;

  const entryClass =
    'flex min-w-0 items-center gap-2 rounded px-2 py-1 text-left text-xs transition-colors aria-pressed:bg-surface-selected aria-pressed:font-medium';
</script>

{#snippet mockEntryButton(entry: MockEntry)}
  <button
    class="{entryClass} {entry.disabled
      ? 'opacity-45'
      : entry.danger
        ? 'text-danger hover:bg-danger/10'
        : 'hover:bg-surface-hover'}"
    onclick={entry.run}
    disabled={entry.disabled}
    title={entry.title}
    aria-pressed={entry.pressed?.()}
    type="button"
  >
    {#if entry.iconSrc}
      <SvgIcon src={entry.iconSrc} size={12} />
    {:else if entry.icon}
      <entry.icon size={12} class="shrink-0 {entry.iconClass ?? ''}" />
    {/if}
    <span class="truncate">{entry.label}</span>
  </button>
{/snippet}

{#if isMock}
  <div class="mock-controls-frame pointer-events-none fixed z-[70]" bind:this={frame}>
  <div
    class="mock-controls-surface pointer-events-auto absolute flex flex-col items-end"
    class:expanded={visible}
    bind:this={surface}
    style:--mock-controls-x={pos ? `${pos.x}px` : undefined}
    style:--mock-controls-y={pos ? `${pos.y}px` : undefined}
    role="complementary"
    aria-label="Mock Debug Controls"
  >
    {#if visible}
      <div class="flex min-h-0 w-full flex-col">
        <!-- 主面板 -->
        <div
          class="flex min-h-0 w-full flex-col gap-1 rounded-lg border border-border-subtle bg-bg-secondary p-2 shadow-xl"
        >
          <!-- 标题栏也是拖拽区域 -->
          <div
            class="mock-controls-header mb-0.5 flex h-[22px] shrink-0 cursor-move touch-none items-center justify-between border-b border-border-subtle pb-1.5 select-none"
            onpointerdown={(event) => startDrag(event)}
            role="presentation"
          >
            <span
              class="pointer-events-none flex items-center gap-1 text-xs font-bold text-text-tertiary uppercase"
            >
              <Bug size={12} /> Mock Controls
            </span>
            <button
              class="relative grid w-7 shrink-0 cursor-pointer place-items-center text-text-muted after:absolute after:-inset-x-2 after:-top-4 after:-bottom-1 after:content-[''] hover:text-text-primary"
              onclick={collapsePanel}
              aria-label={m.mock_controls_close()}
              type="button"
            >
              <X size={14} />
            </button>
          </div>

          {#if experimentalFeatures.type === 'available'}
            <div
              class="flex items-center gap-3 rounded-md bg-surface-muted px-2 py-1.5"
            >
              <div class="min-w-0 flex-1">
                <p class="text-xs font-semibold">{m.debug_development_features()}</p>
                <p class="mt-0.5 text-[10px] text-text-tertiary">
                  {m.debug_development_features_desc()}
                </p>
              </div>
              <div class="shrink-0">
                <Switch
                  checked={experimentalFeatures.enabled}
                  label={m.debug_development_features()}
                  onChange={reloadWithExperimentalFeatures}
                />
              </div>
            </div>
          {/if}

          {#if mode === 'scenarios'}
            <label
              class="flex items-center gap-1.5 rounded-md bg-surface-muted px-2 py-1 text-text-muted focus-within:ring-1 focus-within:ring-border-strong"
            >
              <Search size={12} class="shrink-0" />
              <input
                class="min-w-0 flex-1 bg-transparent text-xs text-text-secondary outline-none placeholder:text-input-placeholder"
                type="search"
                placeholder={m.mock_search_placeholder()}
                aria-label={m.mock_search_placeholder()}
                bind:value={query}
              />
            </label>

            {#if normalizedQuery}
              <p class="flex min-h-7 shrink-0 items-center px-1 text-[10px] text-text-tertiary">
                {m.mock_search_all_scenarios()}
              </p>
            {:else}
              <AppTabs
                class="shrink-0"
                tabClass="min-h-7 rounded px-2 text-xs font-medium"
                indicatorClass="rounded"
                ariaLabel={m.mock_tabs_label()}
                value={activeTab}
                options={tabOptions}
                onChange={selectTab}
              />
            {/if}

            <div bind:this={scenarioList} class="custom-scrollbar min-h-0 max-h-[70vh] space-y-1 overflow-y-auto pr-1">
              {#each visibleSections as section (section.id)}
                {@const open = isSectionOpen(section.id)}
                <section>
                  <button
                    class="flex w-full items-center gap-1 rounded px-1 py-1 text-[10px] font-semibold tracking-wide text-text-muted uppercase select-none hover:text-text-secondary"
                    aria-expanded={open}
                    onclick={() => toggleSection(section.id)}
                    type="button"
                  >
                    <ChevronRight
                      size={12}
                      class="shrink-0 transition-transform {open ? 'rotate-90' : ''}"
                    />
                    <span class="flex-1 text-left">{section.title}</span>
                  </button>
                  {#if open}
                    {#if section.hint}
                      <p
                        class="px-2 pb-1 text-[10px] leading-relaxed text-text-tertiary"
                      >
                        {section.hint}
                      </p>
                    {/if}
                    <div class="grid grid-cols-2 gap-1">
                      {#each section.entries as entry (entry.label)}
                        {#if 'options' in entry}
                          <div class="col-span-2 grid grid-cols-[auto_minmax(0,1fr)] items-center gap-2 px-1">
                            <span id={platformLabelId} class="text-xs text-text-tertiary">
                              {entry.label}
                            </span>
                            <StyledSelect
                              value={appPlatform.os}
                              options={entry.options.map((os) => ({ id: os, label: PLATFORM_LABELS[os] }))}
                              ariaDescribedby={platformLabelId}
                              triggerClass="min-h-8 rounded-md bg-surface-input px-2 text-xs text-text-primary outline-none focus-visible:ring-1 focus-visible:ring-accent"
                              onSelect={(os: string) => appPlatform.set(os)}
                            />
                          </div>
                        {:else if 'entries' in entry}
                          <details
                            class="group/mock-submenu col-span-2"
                            open={isSectionOpen(entry.id, entry.collapsedByDefault)}
                            ontoggle={(event) => {
                              if (!normalizedQuery && event.currentTarget.open !== isSectionOpen(entry.id, entry.collapsedByDefault)) {
                                toggleSection(entry.id);
                              }
                            }}
                          >
                            <summary
                              class="{entryClass} cursor-pointer list-none hover:bg-surface-hover [&::-webkit-details-marker]:hidden"
                            >
                              <ChevronRight
                                size={12}
                                class="shrink-0 transition-transform group-open/mock-submenu:rotate-90"
                              />
                              <span class="truncate">{entry.label}</span>
                            </summary>
                            <div class="ml-4 grid grid-cols-2 gap-1 border-l border-border-subtle pl-1">
                              {#each entry.entries as child (child.label)}
                                {@render mockEntryButton(child)}
                              {/each}
                            </div>
                          </details>
                        {:else}
                          {@render mockEntryButton(entry)}
                        {/if}
                      {/each}
                    </div>
                  {/if}
                </section>
              {:else}
                <p class="px-2 py-4 text-center text-xs text-text-muted">{m.mock_search_empty()}</p>
              {/each}
            </div>
          {/if}
        </div>
      </div>
    {:else}
      <!-- 收起后的浮动按钮同样可以拖拽 -->
      <div
        class="touch-none"
        onpointerdown={(event) => startDrag(event, { allowButtonTarget: true })}
        role="presentation"
      >
        <button
          class="flex size-11 touch-none items-center justify-center rounded-full bg-text-primary text-bg-primary shadow-lg transition-colors hover:bg-text-primary/90"
          onclick={showCollapsedPanel}
          aria-label={m.mock_controls_open()}
          title={m.mock_controls_open()}
          type="button"
        >
          <Bug size={20} />
        </button>
      </div>
    {/if}
  </div>
  </div>
{/if}

<style>
  .mock-controls-frame {
    inset:
      calc(var(--app-safe-area-top) + 12px)
      calc(var(--app-safe-area-right) + 12px)
      calc(var(--app-safe-area-bottom) + 12px)
      calc(var(--app-safe-area-left) + 12px);
    container-type: size;
  }

  .mock-controls-surface {
    --mock-controls-width: min(2.75rem, 100cqw);
    --mock-controls-min-height: min(2.75rem, 100cqh);
    --mock-controls-top: clamp(
      0px, var(--mock-controls-y, 0px), calc(100cqh - var(--mock-controls-min-height))
    );
    left: clamp(0px, var(--mock-controls-x, 100cqw), calc(100cqw - var(--mock-controls-width)));
    top: var(--mock-controls-top);
    width: var(--mock-controls-width);
    max-height: calc(100cqh - var(--mock-controls-top));
  }

  .mock-controls-surface.expanded {
    --mock-controls-width: min(20rem, 100cqw);
    --mock-controls-min-height: min(12rem, 100cqh);
  }

  .custom-scrollbar::-webkit-scrollbar {
    width: 4px;
  }
  .custom-scrollbar::-webkit-scrollbar-track {
    background: transparent;
  }
  .custom-scrollbar::-webkit-scrollbar-thumb {
    background: rgba(156, 163, 175, 0.3);
    border-radius: 10px;
  }
  @media (hover: hover) {
    .custom-scrollbar::-webkit-scrollbar-thumb:hover {
      background: rgba(156, 163, 175, 0.5);
    }
  }
</style>
