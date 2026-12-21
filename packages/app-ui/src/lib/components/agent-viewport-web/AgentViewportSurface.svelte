<script lang="ts">
  import { provideConversationDisclosure } from '@ririv/agent-ui';
  provideConversationDisclosure();
  import { getContext, onDestroy } from 'svelte';
  import {
    drag,
    type DragEventDetail,
    type DragOptions,
    type DragReleaseEventDetail,
  } from '@ririv/shared-kit';
  import { ActionMenu, AppSurface, type ActionMenuItem } from '@ririv/shared-kit-svelte';
  import { ChevronDown, ChevronUp, Ellipsis, Maximize2, Minus } from '@lucide/svelte';
  import { type SessionStatePayload } from '$lib/types';
  import { BRIDGE_CONTEXT_KEY, type BridgeClient } from '$lib/appServer';
  import { renderItemsFromSession } from '$lib/appServer/runtime/session-turns';
  import * as m from '$lib/paraglide/messages.js';
  import { conversationFlowSections, lastConversationTurn } from '@ririv/agent-ui';
  import AgentViewportComposer from './AgentViewportComposer.svelte';
  import ConversationReadOnlyNotice from '../chat/interaction/ConversationReadOnlyNotice.svelte';
  import { allowsDirectInput } from '$lib/subagents/directInput';
  import AgentViewportTurnBody from './AgentViewportTurnBody.svelte';
  import AgentViewportDrawer from './AgentViewportDrawer.svelte';
  import { agentViewport } from '$lib/viewport/agentViewport.svelte';
  import { readViewportFrame } from '$lib/viewport/safeArea';
  import { viewportLayout } from '$lib/viewport/visualViewport';
  import {
    AGENT_VIEWPORT_CONTROL_MORPH_KEY,
    type AgentViewportMorphTransition,
  } from './agentViewportMorph';
  import type { AgentViewportCompactControlPlacement } from '$lib/viewport/agentViewportCompactControl';
  import {
    CARD_DRAG_PREVIEW_SCALE,
    cardSheetHeight,
    resolveCardDropTarget,
    resolveCardSheetRelease,
    shouldDetachCard,
    resolveCardReleaseTarget,
    type CardDropTarget,
  } from './agentViewportCardDrag';
  import {
    createReturnDragPreview,
    returnCornerPlacement,
    returnCornerRect,
    returnDockRect,
    RETURN_DRAG_SNAP_DURATION_MS,
    RETURN_DRAG_START_DISTANCE,
    type ReturnDragPreview,
    type ReturnDragSnap,
  } from '$lib/viewport/agentViewportReturnDrag';

  let {
    threadId,
    session,
    sessions,
    panel,
    onSetPanel,
    onShrinkViewport,
    onReadingChange,
    draft,
    onDraftChange,
    morphSend,
    morphReceive,
  }: {
    threadId: string;
    session: SessionStatePayload;
    sessions: Record<string, SessionStatePayload>;
    panel: 'composer' | 'currentTurn';
    onSetPanel: (
      panel: 'icon' | 'composer' | 'currentTurn',
      iconPlacement?: AgentViewportCompactControlPlacement,
    ) => Promise<boolean>;
    onShrinkViewport: () => Promise<void>;
    onReadingChange: (reading: boolean) => void;
    draft: string;
    onDraftChange: (value: string) => void;
    morphSend: AgentViewportMorphTransition;
    morphReceive: AgentViewportMorphTransition;
  } = $props();

  let chatWindow = $state<HTMLDivElement>();
  let gripElement = $state<HTMLButtonElement>();
  let focused = $state(false);
  function setFocused(value: boolean) {
    focused = value;
    onReadingChange(value);
  }
  function outsidePointer(event: PointerEvent) {
    if (event.target instanceof Node && !chatWindow?.contains(event.target)) setFocused(false);
  }

  const bridge = getContext<BridgeClient>(BRIDGE_CONTEXT_KEY);
  let renderItems = $derived(renderItemsFromSession(session));
  let flowSections = $derived(conversationFlowSections(renderItems));
  let currentTurn = $derived(lastConversationTurn(flowSections));
  let hasTurnContent = $derived(
    !!currentTurn && (currentTurn.agentTurn.entries.length > 0 || session.agentTurnRunning),
  );
  const panelTransitionDurationMs = 180;

  function handleOpenThread(nextThreadId: string) {
    void bridge.openSession(nextThreadId);
  }

  /**
   * 抓手拖动先像底部抽屉：当前轮次区域随手指拉开或收起，松手按速度或是否过半决定展开状态。
   * 横向拖开、进入角落，或拉满后继续上拉，就脱离成缩略图，与聊天页拖回副屏对称：
   * 上半区铺满成完整聊天，底部两角收拢成最小化圆点，下半区按位置停靠成半屏或底部栏。
   */
  type CardDragState =
    | { type: 'idle' }
    | { type: 'sheet'; startHeight: number; maxHeight: number; height: number }
    /** 抽屉松手后高度过渡到目标，结束后再落定展开状态。 */
    | { type: 'settling'; height: number; target: 'composer' | 'currentTurn' }
    | { type: 'committing'; height: number; target: 'composer' | 'currentTurn' }
    | { type: 'dragging'; dropTarget: CardDropTarget }
    | { type: 'restoring' }
    | { type: 'dropping' };
  let cardDrag = $state<CardDragState>({ type: 'idle' });
  /** 抽屉拉动或回弹时抽屉（标题 + 当前轮次）的高度；其余时候由内容自然撑开。 */
  let sheetHeight = $derived(
    cardDrag.type === 'sheet' || cardDrag.type === 'settling' || cardDrag.type === 'committing'
      ? cardDrag.height
      : null,
  );
  let drawer = $state<{ getHeight: () => number }>();
  let drawerNaturalHeight = $state(0);
  let settleTimer: ReturnType<typeof setTimeout> | null = null;
  let cardHidden = $derived(
    cardDrag.type === 'dragging' || cardDrag.type === 'restoring' || cardDrag.type === 'dropping',
  );
  // 拖动时只能用透明度藏起卡片：visibility: hidden 会让持有指针捕获的抓手丢掉捕获、焦点也随之丢失，松手事件就再也收不到。
  let preview: ReturnDragPreview | null = null;
  let restoreTimer: ReturnType<typeof setTimeout> | null = null;
  let destroyed = false;

  function viewportSize() {
    return { width: window.innerWidth, height: window.innerHeight };
  }

  function cardSnap(): ReturnDragSnap {
    if (!chatWindow) throw new Error('副屏卡片尚未挂载');
    const rect = chatWindow.getBoundingClientRect();
    return {
      shape: 'card',
      content: 'snapshot',
      box: { left: rect.left, top: rect.top, width: rect.width, height: rect.height },
    };
  }

  /** 没有当前轮次时没有半屏可展开，停靠只能回到底部栏。 */
  function dockPanel(target: Extract<CardDropTarget, { type: 'dock' }>) {
    return hasTurnContent ? target.panel : 'composer';
  }

  function targetSnap(target: CardDropTarget): ReturnDragSnap | null {
    if (target.type === 'cancel') return null;
    if (target.type === 'corner') {
      return {
        shape: 'icon',
        box: returnCornerRect(target.corner, readViewportFrame()),
        content: 'placeholder',
      };
    }
    const next = dockPanel(target);
    // 停回当前形态就是放回原位，同样以占位预览卡片自身的位置。
    if (next === shownPanel()) return { ...cardSnap(), content: 'placeholder' };
    return {
      shape: 'card',
      box: returnDockRect(readViewportFrame(), next, agentViewport.dockRectsFor(threadId)[next]),
      content: 'placeholder',
    };
  }

  /** 卡片当前实际呈现的形态：没有当前轮次时半屏也只显示输入框。 */
  function shownPanel() {
    return hasTurnContent ? panel : 'composer';
  }

  function clearPreview() {
    if (restoreTimer !== null) clearTimeout(restoreTimer);
    restoreTimer = null;
    preview?.destroy();
    preview = null;
  }

  /** 预览回到卡片原位后再撤掉，真实卡片接着显示，看起来是卡片被放回去了。 */
  function restoreCard() {
    if (!preview) {
      cardDrag = { type: 'idle' };
      return;
    }
    cardDrag = { type: 'restoring' };
    preview.snapTo(cardSnap());
    if (restoreTimer !== null) clearTimeout(restoreTimer);
    restoreTimer = setTimeout(() => {
      clearPreview();
      cardDrag = { type: 'idle' };
    }, RETURN_DRAG_SNAP_DURATION_MS);
  }

  /** 抽屉完全展开时的高度：标题与当前轮次区域（已受自身 max-height 限制）的自然高度之和。 */
  function drawerMaxHeight() {
    return drawerNaturalHeight;
  }

  function handleDragStart() {
    if (!chatWindow || cardDrag.type !== 'idle') return;
    cardMenuOpen = false;
    const startHeight = panel === 'currentTurn' && drawer ? drawer.getHeight() : 0;
    cardDrag = { type: 'sheet', startHeight, maxHeight: drawerMaxHeight(), height: startHeight };
  }

  /** 先完成跟手高度过渡，再等待权威面板回传；等待期间不能恢复自然高度。 */
  function settleSheet(next: 'composer' | 'currentTurn', height: number) {
    cardDrag = { type: 'settling', height, target: next };
    if (settleTimer !== null) clearTimeout(settleTimer);
    settleTimer = setTimeout(async () => {
      settleTimer = null;
      if (destroyed) return;
      cardDrag = { type: 'committing', height, target: next };
      if (panel !== next && !(await onSetPanel(next)) && !destroyed)
        settleSheet(panel, panel === 'currentTurn' ? drawerMaxHeight() : 0);
    }, RETURN_DRAG_SNAP_DURATION_MS);
  }

  $effect(() => {
    if (cardDrag.type === 'committing' && panel === cardDrag.target) cardDrag = { type: 'idle' };
  });

  function handleDragMove({ x, y, deltaX, deltaY }: DragEventDetail) {
    if (cardDrag.type === 'sheet') {
      // 从输入框起拉时抽屉刚挂载，高度上限要随拖动重新量。
      const maxHeight = drawerMaxHeight();
      const sheet = { startHeight: cardDrag.startHeight, maxHeight };
      if (!shouldDetachCard({ x, y }, { x: deltaX, y: deltaY }, viewportSize(), sheet)) {
        cardDrag = {
          ...sheet,
          type: 'sheet',
          height: cardSheetHeight(sheet.startHeight, deltaY, maxHeight),
        };
        return;
      }
      // 脱离抽屉：缩略图从指针处出现，之后整段拖动都以缩略图跟手。
      if (!chatWindow) return;
      clearPreview();
      preview = createReturnDragPreview(chatWindow, { x, y }, { scale: CARD_DRAG_PREVIEW_SCALE });
    }
    moveDrag({ x, y });
  }

  function moveDrag(point: { x: number; y: number }) {
    if (!preview) return;
    const dropTarget = resolveCardDropTarget(point, viewportSize());
    preview.moveTo(point);
    preview.snapTo(targetSnap(dropTarget));
    cardDrag = { type: 'dragging', dropTarget };
  }

  async function handleDragEnd({ x, y, velocityX, velocityY }: DragReleaseEventDetail) {
    if (cardDrag.type === 'sheet') {
      const { height, maxHeight } = cardDrag;
      const next = resolveCardSheetRelease(height, maxHeight, velocityY);
      settleSheet(next, next === 'currentTurn' ? maxHeight : 0);
      return;
    }
    if (cardDrag.type !== 'dragging' || !preview) return;
    const current = cardDrag.dropTarget;
    // 拖动手势给出的速度单位是 px/ms。
    const dropTarget = resolveCardReleaseTarget(
      { x, y },
      { x: velocityX * 1000, y: velocityY * 1000 },
      viewportSize(),
    );
    if (dropTarget.type === 'cancel' || (dropTarget.type === 'dock' && dockPanel(dropTarget) === shownPanel())) {
      restoreCard();
      return;
    }
    cardDrag = { type: 'dropping' };
    if (!sameTarget(dropTarget, current)) {
      // 甩向新落点时先让预览飞过去，再交给对应的状态切换。
      preview.snapTo(targetSnap(dropTarget));
      await new Promise((resolve) => setTimeout(resolve, RETURN_DRAG_SNAP_DURATION_MS));
    }
    if (dropTarget.type === 'corner') {
      // 预览留在角落，直到卡片卸载、最小化图标接手；宿主拒绝时再放回卡片。
      const accepted = await onSetPanel('icon', returnCornerPlacement(dropTarget.corner));
      if (destroyed) return;
      if (!accepted) {
        restoreCard();
        return;
      }
      // 图标退场动画中又被展开时组件会被复用而不是重建，这里必须回到空闲态，否则卡片一直隐身。
      clearPreview();
      cardDrag = { type: 'idle' };
      return;
    }
    // 卡片在隐身中切换形态，展开过渡结束后撤掉占位。
    await onSetPanel(dockPanel(dropTarget));
    await new Promise((resolve) => setTimeout(resolve, panelTransitionDurationMs));
    if (destroyed) return;
    clearPreview();
    cardDrag = { type: 'idle' };
  }

  function sameTarget(a: CardDropTarget, b: CardDropTarget) {
    if (a.type === 'corner' && b.type === 'corner') return a.corner === b.corner;
    if (a.type === 'dock' && b.type === 'dock') return dockPanel(a) === dockPanel(b);
    return a.type === b.type;
  }

  function cancelDrag() {
    if (cardDrag.type === 'sheet') settleSheet(panel, cardDrag.startHeight);
    else if (cardDrag.type === 'dragging') restoreCard();
  }

  $effect(() => {
    if (cardDrag.type !== 'dragging' && cardDrag.type !== 'sheet') return;
    const handleKeydown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      cancelDrag();
    };
    window.addEventListener('keydown', handleKeydown, true);
    return () => window.removeEventListener('keydown', handleKeydown, true);
  });

  /** 常驻抓手与标题栏共用同一套拖动；越过起拖距离前的按压仍是点击。 */
  const cardDragOptions: DragOptions = {
    pointerTypes: ['mouse', 'touch', 'pen'],
    slop: RETURN_DRAG_START_DISTANCE,
    onStart: handleDragStart,
    onMove: handleDragMove,
    onEnd: (detail) => void handleDragEnd(detail),
    onCancel: cancelDrag,
  };

  function togglePanel() {
    if (cardDrag.type !== 'idle') return;
    void onSetPanel(panel === 'currentTurn' ? 'composer' : 'currentTurn');
  }

  /** 轻点抓手弹出卡片操作菜单；拖动过的按压不会触发 click。 */
  let sectionElement = $state<HTMLElement>();
  let cardMenuOpen = $state(false);
  let cardMenuItems = $derived<ActionMenuItem[]>([
    ...(hasTurnContent
      ? [
          panel === 'currentTurn'
            ? {
                id: 'collapse',
                label: m.agent_viewport_current_turn_collapse(),
                icon: ChevronDown,
                onSelect: togglePanel,
              }
            : {
                id: 'expand',
                label: m.agent_viewport_current_turn_expand(),
                icon: ChevronUp,
                onSelect: togglePanel,
              },
        ]
      : []),
    {
      id: 'open-chat',
      label: m.agent_viewport_open_chat(),
      icon: Maximize2,
      onSelect: () => void onShrinkViewport(),
    },
    {
      id: 'minimize',
      label: m.agent_viewport_minimize(),
      icon: Minus,
      onSelect: () => void onSetPanel('icon'),
    },
  ]);

  // 记录底部栏与半屏两种形态下卡片的实际位置，聊天页拖回副屏时停靠预览据此落点。
  $effect(() => {
    if (!chatWindow || cardDrag.type !== 'idle') return;
    const element = chatWindow;
    const recordThreadId = threadId;
    const recordPanel = panel;
    const observer = new ResizeObserver(() => {
      const rect = element.getBoundingClientRect();
      agentViewport.setDockRect(recordThreadId, recordPanel, {
        box: { left: rect.left, top: rect.top, width: rect.width, height: rect.height },
        viewport: { width: window.innerWidth, height: window.innerHeight },
      });
    });
    observer.observe(element);
    return () => observer.disconnect();
  });

  onDestroy(() => {
    destroyed = true;
    onReadingChange(false);
    clearPreview();
    if (settleTimer !== null) clearTimeout(settleTimer);
  });
</script>

<svelte:window onpointerdown={outsidePointer} onblur={() => setFocused(false)} />

<section
  bind:this={sectionElement}
  use:viewportLayout
  class="pointer-events-none fixed inset-x-0 top-0 flex h-dvh min-h-0 w-full flex-col justify-end overflow-hidden px-3 pt-[max(10px,env(safe-area-inset-top))] pb-[max(10px,var(--app-composer-safe-bottom))] text-text-primary"
  aria-label={m.agent_viewport_panel()}
>
  <div
    bind:this={chatWindow}
    data-agent-viewport-morph="window"
    role="region"
    aria-label={m.agent_viewport_panel()}
    class="agent-viewport-chat-window relative mx-auto flex min-h-0 w-full max-w-3xl flex-col"
    class:opacity-0={cardHidden}
    in:morphReceive={{ key: AGENT_VIEWPORT_CONTROL_MORPH_KEY }}
    out:morphSend={{
      key: AGENT_VIEWPORT_CONTROL_MORPH_KEY,
      // 拖到角落时预览已经收成图标落在原位，不再从卡片位置重播一次收缩。
      instant: cardDrag.type === 'dropping',
    }}
    onpointerdown={(event) => {
      // 按住常驻抓手只是要拖动卡片，不算开始阅读。
      if (!(event.target instanceof Node) || !gripElement?.contains(event.target)) setFocused(true);
    }}
    onfocusin={() => setFocused(true)}
    onfocusout={(event) => {
      // 拖动时卡片隐身会让其中的焦点自然丢失，这不是用户离开卡片。
      if (cardDrag.type !== 'idle') return;
      if (!(event.relatedTarget instanceof Node) || !chatWindow?.contains(event.relatedTarget))
        setFocused(false);
    }}
  >
    <AppSurface
      tone="glass"
      radius="composer"
      shadow="popover"
      class="flex min-h-0 flex-col overflow-hidden"
    >
      <AgentViewportDrawer
        bind:this={drawer}
        expanded={panel === 'currentTurn'}
        height={sheetHeight}
        duration={cardDrag.type === 'sheet'
          ? 0
          : cardDrag.type === 'settling'
            ? RETURN_DRAG_SNAP_DURATION_MS
            : panelTransitionDurationMs}
        onMeasure={(height) => (drawerNaturalHeight = height)}
      >
        <div data-agent-hit-region class="pointer-events-auto flex shrink-0 items-center px-2 py-1">
          <button
            type="button"
            data-agent-hit-region
            class="flex h-10 min-w-0 flex-1 touch-none items-center gap-2 rounded-control px-2 text-left text-sm text-text-secondary outline-none focus-visible:ring-2 focus-visible:ring-accent/40"
            aria-expanded={panel === 'currentTurn'}
            onclick={togglePanel}
            aria-label={panel === 'currentTurn'
              ? m.agent_viewport_current_turn_collapse()
              : m.agent_viewport_current_turn_expand()}
            use:drag={cardDragOptions}
          >
            <span class="truncate">{session.sessionItem.title}</span>
          </button>
        </div>

        {#if currentTurn && hasTurnContent}
          <div
            data-agent-hit-region
            class="agent-viewport-turn-window pointer-events-auto h-[min(40vh,520px)] w-full shrink-0"
          >
            <AgentViewportTurnBody
              {threadId}
              {session}
              {sessions}
              onOpenThread={handleOpenThread}
            />
          </div>
        {/if}
      </AgentViewportDrawer>

      <div class="w-full shrink-0">
        {#if allowsDirectInput(session.sessionItem)}
          <AgentViewportComposer {threadId} {session} value={draft} onValueChange={onDraftChange} />
        {:else}
          <ConversationReadOnlyNotice />
        {/if}
      </div>
    </AppSurface>
    <!-- 这个抓手只控制底部聊天卡片，不改变副屏的窗口形态。 -->
    <button
      type="button"
      data-agent-hit-region
      data-dragging={cardDrag.type === 'dragging' || cardDrag.type === 'sheet' ? '' : undefined}
      bind:this={gripElement}
      class="agent-viewport-card-grip group/handle pointer-events-auto absolute top-0 left-1/2 z-10 flex h-3 w-20 -translate-x-1/2 touch-none items-center justify-center rounded-control outline-none focus-visible:ring-2 focus-visible:ring-accent/40 pointer-coarse:h-6"
      class:cursor-grab={cardDrag.type !== 'dragging' && cardDrag.type !== 'sheet'}
      class:cursor-grabbing={cardDrag.type === 'dragging' || cardDrag.type === 'sheet'}
      aria-haspopup="menu"
      aria-expanded={cardMenuOpen}
      aria-label={m.agent_viewport_card_menu()}
      onclick={() => {
        if (cardDrag.type === 'idle') cardMenuOpen = !cardMenuOpen;
      }}
      use:drag={cardDragOptions}
    >
      <Ellipsis
        size={14}
        strokeWidth={2.5}
        class="text-text-primary/30 transition-colors duration-150 group-hover/handle:text-text-primary/80"
      />
    </button>
  </div>
  <ActionMenu
    open={cardMenuOpen}
    items={cardMenuItems}
    side="top"
    align="center"
    triggerElement={gripElement}
    exclude={[gripElement]}
    portalTarget={sectionElement}
    dismissOnBack={false}
    data-agent-hit-region
    class="pointer-events-auto w-48"
    onClose={() => (cardMenuOpen = false)}
  />
</section>
