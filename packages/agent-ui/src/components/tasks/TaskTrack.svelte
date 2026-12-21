<script lang="ts">
  import { onDestroy, type Snippet } from 'svelte';
  import { cubicInOut } from 'svelte/easing';
  import { prefersReducedMotion, Tween } from 'svelte/motion';
  import { SvelteMap } from 'svelte/reactivity';
  import { slide } from 'svelte/transition';
  import {
    ChevronDown,
    ChevronLeft,
    ListTodo,
    Pin,
    Square,
  } from '@lucide/svelte';
  import { overflowFade, useDismissLayer } from '@ririv/shared-kit-svelte';
  import { clickOutside, FROSTED_GLASS_SURFACE_CLASS, POPOVER_FRAME_CLASS, type TaskPillKind, type TaskTrackAppearance, type TaskTrackPaint } from '@ririv/shared-kit';
  import * as m from '../../paraglide/messages.js';
  import {
    PlanStepStatus,
    type BackgroundTask,
    type PlanUpdate as PlanUpdateType,
  } from '../../model/index.js';
  import TerminalIcon from '../ui/TerminalIcon.svelte';
  import OverlayScrollbar from '../ui/OverlayScrollbar.svelte';
  import { SvgIcon, subagentRobotIconUrl } from '@ririv/icons';
  import {
    countRunningSubagents,
    countSubagentTree,
    countWaitingSubagents,
    findActiveSubagent,
  } from '../../presentation/subagentTree.js';
  import PlanUpdateView from '../plan/PlanUpdateView.svelte';
  import SubagentList from '../subagents/SubagentList.svelte';
  import SubagentMascot from '../subagents/SubagentMascot.svelte';
  import TerminalBlock from '../agent-events/TerminalBlock.svelte';
  import TaskPill from './TaskPill.svelte';
  import BackgroundTerminalList from './BackgroundTerminalList.svelte';
  import TerminalStopButton from './TerminalStopButton.svelte';
  import {
    revealTaskPanel,
    TASK_PANEL_TRANSITION_DURATION_MS,
    TASK_TRACK_TRANSITION_DURATION_MS,
  } from './taskTrackLayout.js';
  import type { TrackSubagents } from './types.js';

  /** 面板内的次要文字按钮样式。 */
  const PANEL_TEXT_ACTION_CLASS =
    'inline-flex shrink-0 items-center rounded-full px-2 py-1 text-text-muted transition-colors duration-[var(--motion-fast)] hover:bg-surface-hover';
  const PANEL_ACTION_CLASS = `${PANEL_TEXT_ACTION_CLASS} gap-1.5 text-[11px] font-medium`;
  const PANEL_TITLE_TEXT_CLASS = 'text-xs font-bold tracking-wider uppercase';
  const PANEL_ICON_ACTION_CLASS =
    '-m-1 inline-flex shrink-0 items-center rounded-full p-1 transition-colors duration-[var(--motion-fast)] hover:bg-surface-hover';
  const PANEL_ICON_ACTION_SIZE = 14;

  const HOVER_PREVIEW_DELAY_MS = 500;

  /** 展开中的面板。后台终端同属一类，合并为一个胶囊与一个面板。 */
  type PanelKind = 'plan' | 'subagents' | 'terminals';
  type PanelState =
    | { type: 'closed' }
    | { type: 'preview'; kind: PanelKind; source: 'hover' | 'long-press' }
    | { type: 'temporary' | 'pinned'; kind: PanelKind };

  let {
    threadId,
    appearance,
    scheme = 'light',
    plan,
    subagents = null,
    tasks,
    placement = 'bottom',
    pillBackground = 'var(--color-composer-background)',
    panelMaterial,
    onOpenThread,
    onCleanBackgroundTasks,
    onStopBackgroundTask,
    onPanelHeightChange,
    onPanelVisualHeightChange,
  }: {
    threadId: string;
    appearance?: TaskTrackAppearance;
    scheme?: 'light' | 'dark';
    plan: PlanUpdateType | null;
    subagents?: TrackSubagents | null;
    tasks: BackgroundTask[];
    /** 轨道在正文上方时向下展开，在输入栏上方时向上展开。 */
    placement?: 'top' | 'bottom';
    /** 胶囊底色随宿主的浮层区域配置。 */
    pillBackground?: string;
    /** 宿主可以为展开面板指定同一组底色和滤镜，不影响胶囊。 */
    panelMaterial?: Readonly<{ background: string; backdropFilter: string }>;
    onOpenThread?: (threadId: string) => void;
    onCleanBackgroundTasks: () => void;
    onStopBackgroundTask: (taskId: string) => void;
    /** 上报点击展开或固定面板的留白，顶部随过渡连续变化。 */
    onPanelHeightChange?: (height: number) => void;
    /** 上报当前可见面板的高度，消息列表据此应用相同渐隐。 */
    onPanelVisualHeightChange?: (height: number) => void;
  } = $props();

  let panelState = $state<PanelState>({ type: 'closed' });
  const visiblePanel = $derived(panelState.type === 'closed' ? null : panelState.kind);
  let terminalId = $state<string | null>(null);
  const terminalDetail = $derived(
    visiblePanel === 'terminals' && terminalId !== null
      ? tasks.find((task) => task.id === terminalId)
      : undefined,
  );
  const panelOpenedByClick = $derived(panelState.type === 'temporary' || panelState.type === 'pinned');
  let panelHeights = $state<Record<PanelKind, number>>({ plan: 0, subagents: 0, terminals: 0 });
  let bottomSpaceOwner = $state<PanelKind | null>(null);
  const topProgress = $state<Record<PanelKind, number>>({ plan: 0, subagents: 0, terminals: 0 });
  // 退出的面板也保留占位资格，直到同一条转场退到零。切换面板时只占用两者中较大的可见高度。
  const topSpaceOwners = new SvelteMap<PanelKind, Tween<number>>();
  let reportedPanelHeight = 0;
  let reportedPanelVisualHeight = 0;
  let previewOpenTimer: ReturnType<typeof setTimeout> | null = null;
  let previewCloseTimer: ReturnType<typeof setTimeout> | null = null;
  let trackElement = $state<HTMLDivElement | null>(null);
  let trackContent = $state<HTMLDivElement | null>(null);
  const trackControlId = $props.id();

  useDismissLayer(
    () => panelState.type === 'temporary' || terminalDetail !== undefined,
    () => { if (terminalDetail) terminalId = null; else dismissTemporaryPanel(); },
  );

  let totalSteps = $derived(plan?.steps.length ?? 0);
  let completedSteps = $derived(
    plan?.steps.filter((step) => step.status === PlanStepStatus.Completed).length ?? 0,
  );
  let currentStep = $derived(
    plan?.steps.find((step) => step.status === PlanStepStatus.InProgress) ?? null,
  );

  let hasSubagents = $derived((subagents?.nodes.length ?? 0) > 0);
  let subagentCount = $derived(subagents ? countSubagentTree(subagents.nodes) : 0);
  let runningSubagentCount = $derived(subagents ? countRunningSubagents(subagents.nodes) : 0);
  let waitingSubagentCount = $derived(subagents ? countWaitingSubagents(subagents.nodes) : 0);
  /** 有运行中的子代理时显示「运行中/总数」，全部结束后只显示总数。 */
  let subagentBadge = $derived(
    runningSubagentCount > 0 ? `${runningSubagentCount}/${subagentCount}` : `${subagentCount}`,
  );
  let subagentTitle = $derived(
    [
      m.chat_header_subagents({ count: subagentCount }),
      runningSubagentCount > 0 ? m.chat_subagents_running({ count: runningSubagentCount }) : null,
      waitingSubagentCount > 0 ? m.chat_subagents_waiting({ count: waitingSubagentCount }) : null,
    ]
      .filter(Boolean)
      .join(', '),
  );
  let activeSubagent = $derived(subagents ? findActiveSubagent(subagents.nodes) : null);

  let hasTerminals = $derived(tasks.length > 0);
  const hasPlan = $derived(plan !== null);

  const decorate = $derived.by(() => {
    // 更换会话须创建独立外观实例，但不向插件传递会话 ID。
    void threadId;
    return appearance?.();
  });
  let paints = $state.raw<TaskTrackPaint>({});

  $effect.pre(() => {
    const visible: TaskPillKind[] = [];
    if (hasPlan) visible.push('plan');
    if (hasSubagents) visible.push('subagents');
    if (hasTerminals) visible.push('terminals');
    paints = decorate ? decorate(visible, scheme) : {};
  });

  let trackItemCount = $derived((hasPlan ? 1 : 0) + (hasSubagents ? 1 : 0) + (hasTerminals ? 1 : 0));

  onDestroy(() => {
    if (previewOpenTimer !== null) clearTimeout(previewOpenTimer);
    if (previewCloseTimer !== null) clearTimeout(previewCloseTimer);
    if (reportedPanelHeight !== 0) onPanelHeightChange?.(0);
    if (reportedPanelVisualHeight !== 0) onPanelVisualHeightChange?.(0);
  });

  // 对应的数据消失时收起面板，避免残留空面板。
  $effect(() => {
    if (terminalId !== null && !terminalDetail) terminalId = null;
    if (
      (visiblePanel === 'plan' && !hasPlan) ||
      (visiblePanel === 'subagents' && !hasSubagents) ||
      (visiblePanel === 'terminals' && !hasTerminals)
    ) closePanel();
  });

  $effect(() => {
    // 正文只消费当前帧的真实留白；是否可滚动也按同一帧计算，不另做视觉位移。
    const nextHeight = placement === 'top'
      ? Math.max(0, ...Array.from(topSpaceOwners, ([kind, promotion]) =>
          panelHeights[kind] * Math.min(topProgress[kind], promotion.current),
        ))
      : bottomSpaceOwner === null ? 0 : panelHeights[bottomSpaceOwner];
    if (nextHeight === reportedPanelHeight) return;
    reportPanelHeight(nextHeight);
  });

  // 只要面板可见就同步渐隐高度；悬浮和长按预览不改变正文留白。
  $effect(() => {
    const nextHeight = Math.max(...Object.values(panelHeights));
    if (nextHeight === reportedPanelVisualHeight) return;
    reportedPanelVisualHeight = nextHeight;
    onPanelVisualHeightChange?.(nextHeight);
  });

  function pillExpansion(kind: PanelKind) {
    if (visiblePanel !== kind) return 'closed';
    return panelState.type === 'pinned' ? 'pinned' : 'preview';
  }

  function reportPanelHeight(height: number) {
    reportedPanelHeight = height;
    onPanelHeightChange?.(height);
  }

  function closePanel() {
    cancelPreviewOpen();
    cancelPreviewClose();
    panelState = { type: 'closed' };
  }

  function reservePanelSpace(kind: PanelKind) {
    if (placement === 'bottom') {
      bottomSpaceOwner = kind;
      return;
    }
    if (topSpaceOwners.has(kind)) return;
    // 预览已经显示，转为固定或临时面板时只需要动画留白，不重播面板转场。
    const promotion = new Tween(panelState.type === 'preview' && panelState.kind === kind ? 0 : 1);
    topSpaceOwners.set(kind, promotion);
    if (promotion.current === 0) {
      void promotion.set(1, {
        duration: prefersReducedMotion.current ? 0 : TASK_PANEL_TRANSITION_DURATION_MS,
        easing: cubicInOut,
      });
    }
  }

  function dismissTemporaryPanel() {
    if (panelState.type === 'temporary') closePanel();
  }

  function openTerminal(id: string) {
    if (panelState.type === 'preview') togglePanel('terminals');
    terminalId = id;
  }

  function togglePanel(kind: PanelKind) {
    if (panelOpenedByClick && visiblePanel === kind) {
      closePanel();
      return;
    }
    cancelPreviewOpen();
    cancelPreviewClose();
    reservePanelSpace(kind);
    panelState = { type: 'temporary', kind };
  }

  function togglePin() {
    if (panelState.type === 'closed') return;
    if (panelState.type === 'pinned') {
      closePanel();
      return;
    }
    cancelPreviewOpen();
    cancelPreviewClose();
    reservePanelSpace(panelState.kind);
    panelState = { type: 'pinned', kind: panelState.kind };
  }

  function openSubagentThread(threadId: string) {
    closePanel();
    if (threadId !== subagents?.currentThreadId) onOpenThread?.(threadId);
  }

  function cancelPreviewClose() {
    if (previewCloseTimer === null) return;
    clearTimeout(previewCloseTimer);
    previewCloseTimer = null;
  }

  function cancelPreviewOpen() {
    if (previewOpenTimer === null) return;
    clearTimeout(previewOpenTimer);
    previewOpenTimer = null;
  }

  function schedulePreviewOpen(kind: PanelKind, event: PointerEvent) {
    if (event.pointerType === 'touch' || panelOpenedByClick || isLongPressPreview()) return;
    cancelPreviewOpen();
    cancelPreviewClose();
    if (visiblePanel === kind) return;
    previewOpenTimer = setTimeout(() => {
      previewOpenTimer = null;
      panelState = { type: 'preview', source: 'hover', kind };
    }, HOVER_PREVIEW_DELAY_MS);
  }

  function showLongPressPreview(kind: PanelKind) {
    if (panelOpenedByClick) return;
    cancelPreviewOpen();
    cancelPreviewClose();
    panelState = { type: 'preview', source: 'long-press', kind };
  }

  function isLongPressPreview() {
    return panelState.type === 'preview' && panelState.source === 'long-press';
  }

  function closeLongPressPreview() {
    if (isLongPressPreview()) closePanel();
  }

  function schedulePreviewClose(event: PointerEvent) {
    if (event.pointerType === 'touch' || panelOpenedByClick || isLongPressPreview()) return;
    cancelPreviewOpen();
    cancelPreviewClose();
    previewCloseTimer = setTimeout(() => {
      previewCloseTimer = null;
      if (panelState.type === 'preview' && panelState.source === 'hover') closePanel();
    }, 80);
  }

</script>

<svelte:window
  onkeydown={(event) => {
    if (event.key !== 'Escape') return;
    if (terminalDetail) terminalId = null;
    else if (panelState.type !== 'pinned') closePanel();
  }}
/>

<!-- 面板从胶囊行朝正文一侧展开，调用方可按轨道位置预留相应空间。 -->
{#snippet panel(kind: PanelKind, title: string | null, icon: Snippet, content: Snippet, extraAction?: Snippet)}
  <div
    role="presentation"
    class="pointer-events-none absolute inset-x-0 z-50 {placement === 'top'
      ? 'top-full'
      : 'bottom-[var(--app-task-track-height)]'}"
    bind:clientHeight={panelHeights[kind]}
    use:clickOutside={{
      callback: () => {
        if (visiblePanel === kind) dismissTemporaryPanel();
      },
      enabled: panelState.type === 'temporary',
      exclude: [trackElement ?? undefined],
    }}
    onpointerenter={cancelPreviewClose}
    onpointerleave={schedulePreviewClose}
  >
    <div
      class="px-2 {placement === 'top' ? 'pt-1.5' : 'pb-1.5'}"
    >
      <!-- 外层始终测量完整高度。裁剪直接作用于毛玻璃表面，避免祖先裁剪截断背景取样。 -->
      <div
        class="pointer-events-auto max-h-[50vh] overflow-y-auto rounded-popover {POPOVER_FRAME_CLASS} {FROSTED_GLASS_SURFACE_CLASS}"
        style:--glass-surface-background={panelMaterial?.background}
        style:--glass-surface-backdrop-filter={panelMaterial?.backdropFilter}
        transition:revealTaskPanel={placement === 'top'
          ? {
              placement,
              reducedMotion: prefersReducedMotion.current,
              onProgress: (progress: number) => (topProgress[kind] = progress),
            }
          : { placement, reducedMotion: prefersReducedMotion.current }}
        onintroend={() => (topProgress[kind] = 1)}
        onoutroend={() => {
          if (visiblePanel === kind) return;
          panelHeights[kind] = 0;
          topProgress[kind] = 0;
          topSpaceOwners.delete(kind);
          // 底部闭合到最后才释放占位；切换面板时不清掉新面板的占位。
          if (bottomSpaceOwner === kind) bottomSpaceOwner = null;
        }}
      >
        <header class="flex min-h-9 items-center gap-3 px-4 text-text-muted">
          <div class="flex min-w-0 flex-1 items-center gap-2" class:text-text-secondary={kind === 'subagents'}>
            {#if title !== null}
              <span class="flex size-4 shrink-0 items-center justify-center" aria-hidden="true">
                {@render icon()}
              </span>
              <span class="truncate {PANEL_TITLE_TEXT_CLASS}">{title}</span>
            {:else}
              {@render icon()}
            {/if}
          </div>
          <div class="flex shrink-0 items-center gap-2">
            {@render extraAction?.()}
            {@render pinnedIndicator()}
          </div>
        </header>
        {@render content()}
      </div>
    </div>
  </div>
{/snippet}

{#snippet planIcon()}<ListTodo size={16} />{/snippet}
{#snippet subagentsIcon()}<SvgIcon src={subagentRobotIconUrl} size={16} />{/snippet}
{#snippet terminalsIcon()}<TerminalIcon size={16} />{/snippet}
{#snippet terminalBackIcon()}
  <button
    type="button"
    class="-ms-2 {PANEL_TEXT_ACTION_CLASS} gap-2 {PANEL_TITLE_TEXT_CLASS}"
    aria-label={m.chat_task_terminal_back()}
    onclick={() => (terminalId = null)}
  >
    <ChevronLeft size={16} aria-hidden="true" />
    <span>{m.chat_task_terminal_back_label()}</span>
  </button>
{/snippet}
{#snippet terminalDetailActions()}
  {#if terminalDetail}
    {@const taskId = terminalDetail.id}
    <TerminalStopButton
      onclick={() => onStopBackgroundTask(taskId)}
      label={m.chat_task_background_stop()}
      class={PANEL_ACTION_CLASS}
    />
  {/if}
{/snippet}
{#snippet expandedIcon()}<ChevronDown size={16} />{/snippet}

{#snippet planPanel()}
  <div class="selectable-content">
    <PlanUpdateView data={plan!} minimal={true} showHeader={false} />
  </div>
{/snippet}

{#snippet subagentsPanel()}
  <div class="px-[var(--menu-inset)] pb-[var(--menu-inset)]">
    <SubagentList
      nodes={subagents!.nodes}
      root={subagents!.root}
      currentThreadId={subagents!.currentThreadId}
      showRoot={false}
      onSelect={openSubagentThread}
    />
  </div>
{/snippet}

{#snippet pinnedIndicator()}
  {#if visiblePanel}
    {@const pinned = panelState.type === 'pinned'}
    <button
      type="button"
      class="{PANEL_ICON_ACTION_CLASS} {pinned
        ? 'text-text-secondary'
        : 'text-text-muted'}"
      aria-pressed={pinned}
      aria-label={pinned ? m.chat_task_unpin() : m.chat_task_pin()}
      title={pinned ? m.chat_task_unpin() : m.chat_task_pin()}
      onclick={togglePin}
    >
      <!-- 固定状态直接切换；旋转或落针会削弱一下钉住的感觉。 -->
      <Pin
        size={PANEL_ICON_ACTION_SIZE}
        class={pinned ? '' : 'rotate-45'}
        fill={pinned ? 'currentColor' : 'none'}
        aria-hidden="true"
      />
    </button>
  {/if}
{/snippet}

<!--
  后台终端合并在一个面板里，逐条复用时间线的终端块。
  浮层本身已是表面，因此关掉终端块自带的卡片底，条目之间只用极淡的分隔线。
-->
{#snippet terminalsPanel()}
  {#if terminalDetail}
    {#key terminalDetail.id}
      <div class="selectable-content">
        <TerminalBlock command={terminalDetail.command} output={terminalDetail.output} maxLines={10} surface={false} />
      </div>
    {/key}
  {:else}
    <BackgroundTerminalList {tasks} onOpen={openTerminal} onStop={onStopBackgroundTask} />
  {/if}
{/snippet}

{#snippet cleanButton()}
  <button
    type="button"
    class={PANEL_ACTION_CLASS}
    onclick={onCleanBackgroundTasks}
    title={m.chat_task_background_clean_title()}
  >
    <Square size={10} fill="currentColor" aria-hidden="true" />
    <span>{m.chat_task_background_clean()}</span>
  </button>
{/snippet}

<div
  class="task-track pointer-events-none z-20 {placement === 'top'
    ? 'relative'
    : 'absolute inset-x-0 bottom-full pt-[var(--app-task-track-fade)]'}"
  style:--task-pill-background={pillBackground}
>
  <!-- 面板与胶囊行各自开合，不占轨道高度，也不被胶囊行的动画裁掉。 -->
  {#if visiblePanel === 'plan' && plan}
    {@render panel('plan', m.msg_plan_title(), planIcon, planPanel)}
  {:else if visiblePanel === 'subagents' && hasSubagents}
    {@render panel('subagents', m.chat_header_subagent_tree(), subagentsIcon, subagentsPanel)}
  {:else if visiblePanel === 'terminals' && hasTerminals}
    {@render panel(
      'terminals',
      terminalDetail ? null : m.chat_task_terminals({ count: tasks.length }),
      terminalDetail ? terminalBackIcon : terminalsIcon,
      terminalsPanel,
      terminalDetail ? terminalDetailActions : cleanButton,
    )}
  {/if}

  {#if trackItemCount > 0}
    <div
      class="task-track-row box-content flex h-[var(--app-task-track-height)] w-full items-center gap-1.5 {placement ===
      'top'
        ? 'pt-[var(--app-task-track-top-gap)]'
        : 'pointer-events-auto'}"
      transition:slide={{
        axis: 'y',
        duration: prefersReducedMotion.current ? 0 : TASK_TRACK_TRANSITION_DURATION_MS,
      }}
    >
      <div class="relative min-w-0 flex-1">
        <div
          bind:this={trackElement}
          use:overflowFade={{ content: trackContent }}
          id={trackControlId}
          class="task-pill-track pointer-events-auto overflow-x-auto {placement ===
          'top'
            ? 'w-fit max-w-full'
            : 'w-full'}"
        >
          <!-- 只有正在进行的条目带名称：进行中的步骤、运行或等待中的子代理、后台终端的最新命令。 -->
          <div bind:this={trackContent} class="flex w-max items-center gap-1.5">
            {#if plan}
              <div class="shrink-0" transition:slide={{ axis: 'x', duration: 180 }}>
                <TaskPill
                  paint={paints.plan}
                  expansion={pillExpansion('plan')}
                  icon={planIcon}
                  {expandedIcon}
                  title={m.chat_task_plan_progress()}
                  label={currentStep?.text}
                  badge={totalSteps > 0 ? `${completedSteps}/${totalSteps}` : undefined}
                  onclick={() => togglePanel('plan')}
                  onlongpress={panelOpenedByClick ? undefined : () => showLongPressPreview('plan')}
                  onlongpressend={closeLongPressPreview}
                  onpointerenter={(event) => schedulePreviewOpen('plan', event)}
                  onpointerleave={schedulePreviewClose}
                />
              </div>
            {/if}

            {#if hasSubagents}
              <div class="shrink-0" transition:slide={{ axis: 'x', duration: 180 }}>
                <TaskPill
                  paint={paints.subagents}
                  expansion={pillExpansion('subagents')}
                  {expandedIcon}
                  title={subagentTitle}
                  label={activeSubagent?.label}
                  badge={subagentBadge}
                  onclick={() => togglePanel('subagents')}
                  onlongpress={panelOpenedByClick
                    ? undefined
                    : () => showLongPressPreview('subagents')}
                  onlongpressend={closeLongPressPreview}
                  onpointerenter={(event) => schedulePreviewOpen('subagents', event)}
                  onpointerleave={schedulePreviewClose}
                >
                  {#snippet icon()}
                    <SubagentMascot
                      colorClass="text-inherit"
                      running={runningSubagentCount > 0}
                      waiting={waitingSubagentCount > 0}
                    />
                  {/snippet}
                </TaskPill>
              </div>
            {/if}

            {#if hasTerminals}
              <div class="shrink-0" transition:slide={{ axis: 'x', duration: 180 }}>
                <TaskPill
                  paint={paints.terminals}
                  expansion={pillExpansion('terminals')}
                  icon={terminalsIcon}
                  {expandedIcon}
                  title={m.chat_task_terminals({ count: tasks.length })}
                  label={tasks.at(-1)?.command}
                  badge={tasks.length > 1 ? `${tasks.length}` : undefined}
                  onclick={() => togglePanel('terminals')}
                  onlongpress={panelOpenedByClick
                    ? undefined
                    : () => showLongPressPreview('terminals')}
                  onlongpressend={closeLongPressPreview}
                  onpointerenter={(event) => schedulePreviewOpen('terminals', event)}
                  onpointerleave={schedulePreviewClose}
                />
              </div>
            {/if}
          </div>
        </div>
        <OverlayScrollbar
          container={trackElement}
          content={trackContent}
          controls={trackControlId}
          label={m.scrollbar_task_track()}
          orientation="horizontal"
          mode="indicator"
        />
      </div>

    </div>
  {/if}
</div>

<style>
  /* 轨道靠横向滑动承载多个任务，隐藏滚动条避免占用高度。 */
  .task-pill-track {
    scrollbar-width: none;
  }

  .task-pill-track::-webkit-scrollbar {
    display: none;
  }
</style>
