import {
  NESTED_SCROLL_SELECTOR,
  hasNestedScroll,
  scrollNestedBy,
  type PreserveElementPosition,
} from '@ririv/agent-ui';
import { tick, untrack } from 'svelte';
import { safeErrorKind } from '@ririv/shared-kit';
import type { BridgeClient } from '$lib/appServer';
import type { InitialHistoryStatus } from '$lib/appServer/api/thread';
import type { SessionStatePayload } from '$lib/types';
import { sharedMessageStore } from '$lib/stores/sharedMessageStore.svelte';
import * as m from '$lib/paraglide/messages.js';
import {
  historyWindowStart,
  pinHistoryWindow,
  revealEarlierHistory,
  type ConversationHistoryWindow,
} from './conversationHistoryWindow';
import {
  captureReadingPosition,
  readReadingPosition,
  resolveReadingScrollTop,
  writeReadingPosition,
} from './readingPosition';
import { createToolDetailTouchScroll } from './toolDetailTouchScroll';

type ConversationScrollDependencies = {
  bridge: BridgeClient;
  getActiveSessionId: () => string | null;
  getSession: () => SessionStatePayload | null;
  getInitialHistoryStatus: (threadId: string) => InitialHistoryStatus;
  getContainer: () => HTMLDivElement | undefined;
  getContent: () => HTMLDivElement | undefined;
  getBottomOverlayHeight: () => number;
};

type ProgrammaticScroll =
  | { type: 'idle' }
  | {
      type: 'scrolling';
      animationFrame: number;
    };

type ScrollDestination = { type: 'bottom' } | { type: 'history-edit'; top: number };

type ScrollIntent =
  | { type: 'following' }
  | { type: 'reading' }
  | {
      type: 'anchored';
      container: HTMLElement;
      element: HTMLElement;
      viewportTop: number;
      returnToLatest: 'never' | 'on-close' | 'at-bottom';
    };

const PROGRAMMATIC_SCROLL_DURATION_MS = 180;
const READING_CHECKPOINT_IDLE_MS = 200;
const BOTTOM_TOLERANCE_PX = 1;
/** 每帧走完剩余滚轮位移的比例，约 120ms 走完一格。 */
const WHEEL_EASING = 0.3;
/** 小于这个位移的滚轮事件视为触控板的连续细分，直接跟手。 */
const WHEEL_TICK_MIN = 40;

function hasConversationHistory(session: SessionStatePayload) {
  return session.turns.some((turn) => turn.items.length > 0);
}

function isPlaceholderNewSession(session: SessionStatePayload) {
  return session.sessionItem.title === m.chat_new_chat() && !hasConversationHistory(session);
}

export function createConversationScroll({
  bridge,
  getActiveSessionId,
  getSession,
  getInitialHistoryStatus,
  getContainer,
  getContent,
  getBottomOverlayHeight,
}: ConversationScrollDependencies) {
  let scrollIntent = $state.raw<ScrollIntent>({ type: 'following' });
  const shouldScroll = $derived(scrollIntent.type === 'following');
  /** 列表当前是否还能继续向下滚动；由实际几何决定，不由阅读意图推断。 */
  let canScrollDown = $state(false);
  let observedScrollTop = 0;
  let observedScrollFloor: number | null = null;
  type HistoryRequest = {
    threadId: string;
    anchor: { scrollHeight: number; scrollTop: number } | null;
  };
  let historyRequest = $state.raw<HistoryRequest | null>(null);
  const isLoadingHistory = $derived(historyRequest !== null);
  let paginationFailed = $state(false);
  const initialHistoryStatus = $derived.by(() => {
    const id = getActiveSessionId();
    return id === null ? 'idle' : getInitialHistoryStatus(id);
  });
  let historyWindow = $state.raw<ConversationHistoryWindow>({ type: 'latest' });
  const visibleTurnStart = $derived(historyWindowStart(getSession()?.turns ?? [], historyWindow));
  const readingPositions = new Map<string, {
    scrollTop: number; following: boolean; historyWindow: ConversationHistoryWindow;
  }>();
  let sessionEpoch = 0;
  let lastSessionId: string | null = null;
  let pendingInitialScroll = $state(false);
  const isLoadingInitialHistory = $derived(initialHistoryStatus === 'loading' &&
    !getSession()?.turns.some((turn) => turn.items.length > 0));
  let programmaticScroll: ProgrammaticScroll = { type: 'idle' };
  let restoringEpoch: number | null = null;
  let checkpointTimer: ReturnType<typeof setTimeout> | undefined;
  const toolDetailTouch = createToolDetailTouchScroll({
    onBodyHandoff() {
      pauseFollowing();
    },
    onBodyRelease() {
      const container = getContainer();
      if (!container) return;
      measureScrollDown(container);
      setFollowing(!canScrollDown);
      scheduleCheckpoint();
    },
  });
  // 存在长思考时滚轮由脚本分配。鼠标滚轮的整格位移在这里缓动，
  // 不能交给浏览器平滑滚动：它的动画会越过标题贴顶的位置，框内还没看完正文就滚走了。
  let wheelPending = 0;
  let wheelFrame = 0;

  function stopWheelMotion() {
    if (wheelFrame) cancelAnimationFrame(wheelFrame);
    wheelFrame = 0;
    wheelPending = 0;
  }

  function stopScrollMotion() {
    toolDetailTouch.stop();
    stopWheelMotion();
  }

  function stepWheel() {
    wheelFrame = 0;
    const container = getContainer();
    if (!container) {
      wheelPending = 0;
      return;
    }
    const step = Math.abs(wheelPending) <= 1 ? wheelPending : wheelPending * WHEEL_EASING;
    wheelPending -= step;
    scrollNestedBy(container, NESTED_SCROLL_SELECTOR, step);
    if (Math.abs(wheelPending) > 0.5) wheelFrame = requestAnimationFrame(stepWheel);
    else wheelPending = 0;
  }

  function queueNestedWheel(container: HTMLElement, delta: number) {
    // 触控板本身连续细分，直接跟手；方向反转时丢弃上一格未走完的位移。
    if (Math.sign(delta) !== Math.sign(wheelPending)) stopWheelMotion();
    if (!wheelFrame && Math.abs(delta) < WHEEL_TICK_MIN) {
      scrollNestedBy(container, NESTED_SCROLL_SELECTOR, delta);
      return;
    }
    wheelPending += delta;
    if (!wheelFrame) wheelFrame = requestAnimationFrame(stepWheel);
  }
  function cancelCheckpoint() {
    if (checkpointTimer !== undefined) clearTimeout(checkpointTimer);
    checkpointTimer = undefined;
  }

  function checkpoint() {
    cancelCheckpoint();
    const container = getContainer();
    if (!lastSessionId || !container || pendingInitialScroll) return;
    const position = captureReadingPosition(container, shouldScroll);
    if (position) writeReadingPosition(localStorage, lastSessionId, position);
  }

  function scheduleCheckpoint() {
    cancelCheckpoint();
    // 滚动途中只延后计时，停滑后再查询 DOM 和写入阅读位置。
    if (lastSessionId && !pendingInitialScroll)
      checkpointTimer = setTimeout(checkpoint, READING_CHECKPOINT_IDLE_MS);
  }

  function cancelProgrammaticScroll() {
    if (programmaticScroll.type === 'scrolling') {
      cancelAnimationFrame(programmaticScroll.animationFrame);
    }
    programmaticScroll = { type: 'idle' };
  }

  function setScrollIntent(next: ScrollIntent) {
    const previous = untrack(() => scrollIntent);
    if (previous.type === 'anchored') previous.container.style.removeProperty('overflow-anchor');
    // 手动锚定期间由同一控制器补偿位置，避免浏览器另选一个正文锚点。
    if (next.type === 'anchored') next.container.style.setProperty('overflow-anchor', 'none');
    scrollIntent = next;
  }

  function setFollowing(following: boolean) {
    setScrollIntent({ type: following ? 'following' : 'reading' });
  }

  /** 下方剩余不足 1px 视为已到底，吸收高倍屏的亚像素误差。 */
  function measureScrollDown(container: HTMLElement) {
    observedScrollFloor = Math.max(0, container.scrollHeight - container.clientHeight);
    canScrollDown = observedScrollFloor - container.scrollTop > BOTTOM_TOLERANCE_PX;
  }

  function writeScrollTop(container: HTMLElement, scrollTop: number) {
    cancelProgrammaticScroll();
    container.scrollTop = scrollTop;
    observedScrollTop = container.scrollTop;
    measureScrollDown(container);
    scheduleCheckpoint();
  }

  function syncLayout(container: HTMLElement) {
    if (scrollIntent.type === 'anchored') {
      const { element, viewportTop, returnToLatest } = scrollIntent;
      if (container === scrollIntent.container && element.isConnected) {
        const currentTop =
          element.getBoundingClientRect().top - container.getBoundingClientRect().top;
        const offset = currentTop - viewportTop;
        if (Math.abs(offset) > 0.5) writeScrollTop(container, container.scrollTop + offset);
        else {
          observedScrollTop = container.scrollTop;
          measureScrollDown(container);
        }
        if (returnToLatest === 'at-bottom' && !canScrollDown) {
          setFollowing(true);
          scheduleCheckpoint();
        }
        return;
      }
      setFollowing(false);
    }
    if (shouldScroll && !pendingInitialScroll) writeScrollTop(container, container.scrollHeight);
    else measureScrollDown(container);
  }

  /**
   * 停止原生惯性滚动。点按位于列表外的按钮时，iOS 不会停下列表的惯性，
   * 惯性会与定位动画争夺 scrollTop，并在动画结束后把列表带离目标。
   * 短暂关闭溢出滚动并强制一次布局即可终止惯性，且不改变当前位置。
   */
  function stopMomentumScroll(container: HTMLElement) {
    const overflowY = container.style.overflowY;
    container.style.overflowY = 'hidden';
    void container.offsetHeight;
    container.style.overflowY = overflowY;
  }

  function smoothScrollTop(container: HTMLElement, destination: ScrollDestination) {
    stopScrollMotion();
    function readDestination() {
      const floor = Math.max(0, container.scrollHeight - container.clientHeight);
      // 回底的目标是当前视口的底部，而不是点击那一刻的偏移。键盘开合以及消息增长会改变它。
      return destination.type === 'bottom' ? floor : Math.min(Math.max(0, destination.top), floor);
    }
    setFollowing(false);
    stopMomentumScroll(container);

    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      writeScrollTop(container, readDestination());
      setFollowing(destination.type === 'bottom');
      scheduleCheckpoint();
      return;
    }

    cancelProgrammaticScroll();
    const startedAt = performance.now();
    const initialScrollTop = container.scrollTop;
    const scrolling: Extract<ProgrammaticScroll, { type: 'scrolling' }> = {
      type: 'scrolling',
      animationFrame: 0,
    };
    programmaticScroll = scrolling;

    const animate = (now: number) => {
      if (programmaticScroll !== scrolling) return;
      const progress = Math.min(1, (now - startedAt) / PROGRAMMATIC_SCROLL_DURATION_MS);
      const easedProgress = 1 - Math.pow(1 - progress, 3);
      container.scrollTop =
        initialScrollTop + (readDestination() - initialScrollTop) * easedProgress;
      observedScrollTop = container.scrollTop;
      measureScrollDown(container);

      if (progress < 1) {
        scrolling.animationFrame = requestAnimationFrame(animate);
        return;
      }

      programmaticScroll = { type: 'idle' };
      setFollowing(destination.type === 'bottom');
      scheduleCheckpoint();
    };
    scrolling.animationFrame = requestAnimationFrame(animate);
  }

  function followLatest() {
    setFollowing(true);
  }

  function pauseFollowing() {
    cancelProgrammaticScroll();
    if (pendingInitialScroll && restoringEpoch !== null) {
      // 用户已经开始阅读，迟到的恢复请求不得再抢回滚动位置。
      sessionEpoch += 1;
      restoringEpoch = null;
      pendingInitialScroll = false;
    }
    setFollowing(false);
  }

  /** 内容不足一屏时没有历史可看，向上的手势不代表离开底部。 */
  function canScroll() {
    const container = getContainer();
    return Boolean(container && container.scrollHeight - container.clientHeight > 1);
  }

  function wheelDelta(event: WheelEvent, container: HTMLElement) {
    if (event.deltaMode === WheelEvent.DOM_DELTA_LINE) return event.deltaY * 16;
    if (event.deltaMode === WheelEvent.DOM_DELTA_PAGE) return event.deltaY * container.clientHeight;
    return event.deltaY;
  }

  function handleWheel(event: WheelEvent) {
    toolDetailTouch.stop();
    if (toolDetailCanScroll(event.target, event.deltaY)) return stopWheelMotion();
    const container = getContainer();
    if (!container || event.ctrlKey || !event.deltaY) return stopWheelMotion();
    // 外层即使不足一屏，内层也可能有独立的可读距离。
    if (hasNestedScroll(container, NESTED_SCROLL_SELECTOR)) {
      event.preventDefault();
      queueNestedWheel(container, wheelDelta(event, container));
    } else {
      stopWheelMotion();
      if (!canScroll()) return;
    }
    if (
      event.deltaY < 0 ||
      (event.deltaY !== 0 &&
        (programmaticScroll.type === 'scrolling' || scrollIntent.type === 'anchored'))
    )
      pauseFollowing();
  }

  function handlePointerDown() {
    stopScrollMotion();
    if (programmaticScroll.type === 'scrolling' || restoringEpoch !== null) pauseFollowing();
  }

  let scrollbarDragging = false;

  function handleScrollbarDragStart() {
    stopScrollMotion();
    scrollbarDragging = true;
    // 自动跟随和定位动画也会写 scrollTop，按住滑块后把滚动控制权交给拖动。
    pauseFollowing();
    // 正在返回的历史页可以入列，但不能再用拖动前的锚点移动正文。
    if (historyRequest) historyRequest.anchor = null;
  }

  function handleScrollbarDragEnd() {
    scrollbarDragging = false;
    const container = getContainer();
    if (!container || pendingInitialScroll) return;
    observedScrollTop = container.scrollTop;
    measureScrollDown(container);
    setFollowing(!canScrollDown);
    scheduleCheckpoint();
    maybeLoadHistory(container.scrollTop);
  }

  function handleKeyDown(event: KeyboardEvent) {
    stopScrollMotion();
    if (event.target !== event.currentTarget || !canScroll()) return;
    if (['ArrowUp', 'ArrowDown', 'PageUp', 'PageDown', 'Home', 'End', ' '].includes(event.key))
      pauseFollowing();
  }

  let lastTouchY: number | null = null;

  function handleTouchStart(event: TouchEvent) {
    handlePointerDown();
    const mode = window.codexBridge?.platform === 'ios' ? 'isolated' : 'normal';
    toolDetailTouch.start(event, getContainer(), mode, NESTED_SCROLL_SELECTOR);
    lastTouchY = event.touches[0]?.clientY ?? null;
  }

  function handleTouchMove(event: TouchEvent) {
    if (toolDetailTouch.drag(event)) return;
    const touchY = event.touches[0]?.clientY;
    if (touchY === undefined) return;
    if (
      !toolDetailCanScroll(event.target, (lastTouchY ?? touchY) - touchY) &&
      lastTouchY !== null &&
      (touchY > lastTouchY || (touchY !== lastTouchY && scrollIntent.type === 'anchored')) &&
      canScroll()
    )
      pauseFollowing();
    lastTouchY = touchY;
  }

  function toolDetailCanScroll(target: EventTarget | null, delta: number) {
    if (!(target instanceof Element)) return false;
    const detail = target.closest('[data-tool-detail-scroll]');
    if (!detail || detail.scrollHeight - detail.clientHeight <= 1 || delta === 0) return false;
    return delta < 0 ? detail.scrollTop > BOTTOM_TOLERANCE_PX
      : detail.scrollHeight - detail.clientHeight - detail.scrollTop > BOTTOM_TOLERANCE_PX;
  }

  function handleTouchEnd(event: TouchEvent) {
    toolDetailTouch.end(event, window.matchMedia('(prefers-reduced-motion: reduce)').matches);
    if (event.type === 'touchcancel' || event.touches.length === 0) lastTouchY = null;
  }

  async function scrollToBottomWhileFollowing() {
    const epoch = sessionEpoch;
    await tick();
    if (epoch !== sessionEpoch || !shouldScroll || pendingInitialScroll) return;
    const container = getContainer();
    if (!container) return;
    writeScrollTop(container, container.scrollHeight);
  }

  async function scrollToBottom() {
    stopScrollMotion();
    const epoch = sessionEpoch;
    await tick();
    if (epoch !== sessionEpoch) return;
    const container = getContainer();
    if (!container) return;
    writeScrollTop(container, container.scrollHeight);
    setFollowing(true);
  }

  async function smoothScrollToBottom() {
    const epoch = sessionEpoch;
    await tick();
    if (epoch !== sessionEpoch) return;
    const container = getContainer();
    if (!container) return;
    smoothScrollTop(container, { type: 'bottom' });
  }

  async function centerElement(element: HTMLElement | null) {
    const epoch = sessionEpoch;
    await tick();
    if (epoch !== sessionEpoch) return;
    const container = getContainer();
    if (!container || !element?.isConnected) return;

    const containerRect = container.getBoundingClientRect();
    const elementRect = element.getBoundingClientRect();
    const elementTop = container.scrollTop + elementRect.top - containerRect.top;
    const centeredScrollTop = elementTop - (container.clientHeight - elementRect.height) / 2;
    smoothScrollTop(container, { type: 'history-edit', top: centeredScrollTop });
  }

  const preserveElementPosition: PreserveElementPosition = (element, update, change) => {
    const container = getContainer();
    if (!container || !element) {
      update();
      return;
    }

    const wasFollowing =
      shouldScroll ||
      (scrollIntent.type === 'anchored' &&
        scrollIntent.element === element &&
        scrollIntent.returnToLatest !== 'never');
    const anchor: Extract<ScrollIntent, { type: 'anchored' }> = {
      type: 'anchored',
      container,
      element,
      viewportTop: element.getBoundingClientRect().top - container.getBoundingClientRect().top,
      returnToLatest:
        !wasFollowing || change === 'local-update'
          ? 'never'
          : change === 'disclosure-open' || change === 'history-edit-open'
            ? 'on-close'
            : 'at-bottom',
    };
    cancelProgrammaticScroll();
    setScrollIntent(anchor);
    update();

    void tick().then(() => {
      if (scrollIntent === anchor && getContainer() === container) syncLayout(container);
    });
  };

  async function restoreHistoryScrollPosition(request: HistoryRequest) {
    const anchor = request.anchor;
    if (!anchor) return;
    await tick();
    if (historyRequest !== request || request.anchor !== anchor || getActiveSessionId() !== request.threadId) return;
    const container = getContainer();
    if (!container) return;
    writeScrollTop(container, container.scrollHeight - anchor.scrollHeight + anchor.scrollTop);
  }

  function handleScroll() {
    const container = getContainer();
    if (!container) return;
    const { scrollTop, scrollHeight, clientHeight } = container;
    const scrollFloor = Math.max(0, scrollHeight - clientHeight);
    const layoutChanged =
      observedScrollFloor !== null &&
      Math.abs(scrollFloor - observedScrollFloor) > BOTTOM_TOLERANCE_PX;
    const expectedScrollTop = Math.min(observedScrollTop, scrollFloor);
    const movedByUser = Math.abs(scrollTop - expectedScrollTop) > 0.5;
    const movedTowardHistory = scrollTop < expectedScrollTop - 0.5;
    observedScrollTop = scrollTop;
    measureScrollDown(container);

    if (scrollbarDragging) return;

    if (programmaticScroll.type === 'scrolling') {
      // 惯性滚动也会产生位置偏差，不能把它当成新的用户手势取消定位。
      // 新触摸、滚轮、滚动条拖动和键盘输入在各自入口显式中断动画。
      return;
    }

    // 内容大幅增长时，浏览器可能先上报滚动锚点变化，再通知 ResizeObserver。
    // 尺寸变化本身不改变跟随意图；滚轮、触摸和键盘会提前记录主动离底。
    if (layoutChanged) {
      syncLayout(container);
      return;
    }

    // 输入法收起等尺寸变化会把 scrollTop 自动钳制到底部，不能因此改变用户的阅读意图。
    if (!movedByUser) return;

    // 恢复跟随与回底按钮共用同一个到底判定，避免提前拉走用户停下的位置。
    if (!toolDetailTouch.ownsBody) setFollowing(!movedTowardHistory && !canScrollDown);
    scheduleCheckpoint();
    maybeLoadHistory(scrollTop);
  }

  function maybeLoadHistory(scrollTop: number) {
    if (scrollTop < 96 && (visibleTurnStart > 0 || getSession()?.hasMoreHistory) && !isLoadingHistory && !paginationFailed &&
      initialHistoryStatus !== 'failed' && !pendingInitialScroll) {
      void loadHistory();
    }
  }

  async function loadHistory() {
    const activeSessionId = getActiveSessionId();
    const session = getSession();
    if (!activeSessionId || !session || isLoadingHistory) return;
    const cachedStart = visibleTurnStart;
    if (cachedStart === 0 && !session.historyCursor) return;

    const container = getContainer();
    const request: HistoryRequest = {
      threadId: activeSessionId,
      anchor: container
        ? { scrollHeight: container.scrollHeight, scrollTop: container.scrollTop }
        : null,
    };
    setFollowing(false);
    historyRequest = request;
    try {
      if (cachedStart > 0) {
        historyWindow = revealEarlierHistory(session.turns, cachedStart);
      } else if (session.historyCursor) {
        await bridge.loadHistory(activeSessionId, session.historyCursor);
      }
      if (historyRequest === request) paginationFailed = false;
      await restoreHistoryScrollPosition(request);
    } catch (error) {
      console.error('Failed to load thread history', safeErrorKind(error));
      if (historyRequest === request) paginationFailed = true;
    } finally {
      // 迟到的 A 请求不能清理 B（或重新打开的 A）的请求与滚动锚点。
      if (historyRequest === request) historyRequest = null;
    }
  }

  $effect.pre(() => {
    const activeSessionId = getActiveSessionId();
    if (activeSessionId === lastSessionId) return;
    untrack(() => {
      stopScrollMotion();
      // 必须在旧正文卸载前保存；延迟回调不能把新会话的 DOM 记到旧会话。
      if (checkpointTimer !== undefined) checkpoint();
      if (lastSessionId)
        readingPositions.set(lastSessionId, {
          scrollTop: observedScrollTop,
          following: untrack(() => shouldScroll),
          historyWindow,
        });
      cancelProgrammaticScroll();
      sessionEpoch += 1;
      observedScrollFloor = null;
      lastSessionId = activeSessionId;
      pendingInitialScroll = true;
      const saved = activeSessionId ? readingPositions.get(activeSessionId) : undefined;
      historyWindow = saved && !saved.following ? saved.historyWindow : { type: 'latest' };
      setFollowing(saved?.following ?? true);
      historyRequest = null;
      paginationFailed = false;
      restoringEpoch = null;
    });
  });

  $effect.pre(() => {
    const session = getSession();
    if (!session || session.isLoading || isLoadingInitialHistory || session.turns.length === 0) return;
    const window = historyWindow;
    if (window.type === 'all' ||
      (window.type === 'fromTurn' && session.turns.some((turn) => turn.id === window.turnId))) return;
    // 首次渲染后固定窗口首轮，流式更新和新轮次不会把已展示的消息挤出窗口。
    historyWindow = pinHistoryWindow(session.turns, historyWindowStart(session.turns, window));
  });

  $effect(() => {
    const session = getSession();
    if (!session) return;
    const turnOverlayCount = Object.values(session.turnOverlays).reduce(
      (sum, overlay) => sum + (overlay.planUpdate ? 1 : 0) + (overlay.hookRuns?.length ?? 0),
      0,
    );
    // 订阅内容变化；恢复位置与历史请求完成各自控制滚动，不借用消息数量判断。
    void (
      session.turns.reduce((sum, turn) => sum + turn.items.length, 0) +
      turnOverlayCount +
      session.runtimeRenderEvents.length
    );
    if (!session.isLoading && shouldScroll) void scrollToBottomWhileFollowing();
  });

  async function retryInitialHistory() {
    const threadId = getActiveSessionId();
    if (threadId === null || getInitialHistoryStatus(threadId) === 'loading') return;
    try {
      await bridge.loadInitialHistory(threadId);
    } catch (error) {
      console.error('读取会话历史失败', safeErrorKind(error));
    }
  }

  $effect(() => {
    const session = getSession();
    if (!session || session.isLoading || session.agentTurnRunning || initialHistoryStatus !== 'idle') return;
    if (!hasConversationHistory(session) && !isPlaceholderNewSession(session)) {
      untrack(() => void retryInitialHistory());
    }
  });

  $effect(() => {
    const activeSessionId = getActiveSessionId();
    if (!pendingInitialScroll) return;
    const container = getContainer();
    const session = getSession();
    if (!container || !session || isLoadingInitialHistory) return;
    if (initialHistoryStatus === 'failed') {
      pendingInitialScroll = false;
      return;
    }
    if (session.isLoading) return;

    const epoch = sessionEpoch;
    if (restoringEpoch === epoch) return;
    restoringEpoch = epoch;
    void (async () => {
      try {
        await tick();
        if (epoch !== sessionEpoch) return;
        const currentContainer = getContainer();
        if (!currentContainer) return;
        const saved = activeSessionId ? readingPositions.get(activeSessionId) : undefined;
        const persisted = activeSessionId
          ? readReadingPosition(localStorage, activeSessionId)
          : undefined;
        if (saved) {
          setFollowing(saved.following);
          writeScrollTop(
            currentContainer,
            saved.following ? currentContainer.scrollHeight : saved.scrollTop,
          );
        } else if (persisted?.type === 'reading') {
          setFollowing(false);
          let top = resolveReadingScrollTop(currentContainer, persisted);
          if (top === null && visibleTurnStart > 0) {
            // 锚点不在首批内容里时，先恢复已加载的旧正文，再决定是否需要向后端分页。
            historyWindow = { type: 'all' };
            await tick();
            if (epoch !== sessionEpoch) return;
            top = resolveReadingScrollTop(currentContainer, persisted);
          }
          const requestedCursors = new Set<string>();
          // 冷恢复只读历史分页。锚点还在更早的页时继续查找，不用错误的像素位置冒充恢复成功。
          while (top === null) {
            const currentSession = getSession();
            const cursor = currentSession?.historyCursor;
            if (!currentSession?.hasMoreHistory || !cursor || requestedCursors.has(cursor))
              throw new Error('保存的阅读锚点已不可用');
            requestedCursors.add(cursor);
            await bridge.loadHistory(activeSessionId!, cursor);
            await tick();
            if (epoch !== sessionEpoch) return;
            top = resolveReadingScrollTop(currentContainer, persisted);
          }
          writeScrollTop(currentContainer, top);
        } else {
          setFollowing(true);
          writeScrollTop(currentContainer, currentContainer.scrollHeight);
        }
      } catch (error) {
        if (epoch !== sessionEpoch) return;
        console.error('恢复会话阅读位置失败', safeErrorKind(error));
        setFollowing(false);
        sharedMessageStore.error(m.chat_restore_reading_failed());
      } finally {
        if (epoch !== sessionEpoch) return;
        pendingInitialScroll = false;
        restoringEpoch = null;
      }
    })();
  });

  $effect(() => {
    const onHidden = () => {
      if (document.visibilityState === 'hidden') {
        stopScrollMotion();
        checkpoint();
      }
    };
    window.addEventListener('pagehide', checkpoint);
    document.addEventListener('visibilitychange', onHidden);
    return () => {
      // DOM 可能已拆卸，不在销毁阶段读取无效几何。
      stopScrollMotion();
      cancelCheckpoint();
      window.removeEventListener('pagehide', checkpoint);
      document.removeEventListener('visibilitychange', onHidden);
    };
  });

  $effect(() => {
    void getBottomOverlayHeight();
    if (untrack(() => shouldScroll)) void scrollToBottomWhileFollowing();
  });

  $effect(() => {
    const container = getContainer();
    const content = getContent();
    if (!container || !content) return;

    // 折叠、键盘等布局变化不一定产生 scroll 事件，必须在尺寸变化时重新测量。
    const observer = new ResizeObserver(() => {
      if (getContainer() !== container || getContent() !== content) return;
      // ResizeObserver 在绘制前执行。这里只改滚动偏移、不改元素尺寸，
      // 无需再等下一帧；否则键盘每次缩小视口后都会先绘制一帧未贴底的正文。
      syncLayout(container);
    });
    observer.observe(container);
    observer.observe(content);

    return () => {
      observer.disconnect();
    };
  });

  return {
    get visibleTurnStart() {
      return visibleTurnStart;
    },
    get followingLatest() {
      return shouldScroll && !pendingInitialScroll;
    },
    get isLoadingHistory() {
      return isLoadingHistory;
    },
    get pendingInitialScroll() {
      return pendingInitialScroll;
    },
    get isLoadingInitialHistory() {
      return isLoadingInitialHistory;
    },
    get historyFailure() {
      return initialHistoryStatus === 'failed' ? 'initial' : paginationFailed ? 'pagination' : null;
    },
    retryInitialHistory,
    get showScrollToBottom() {
      const session = getSession();
      return Boolean(session && !session.isLoading && !pendingInitialScroll && canScrollDown);
    },
    followLatest,
    centerElement,
    handleScroll,
    handlePointerDown,
    handleScrollbarDragStart,
    handleScrollbarDragEnd,
    handleKeyDown,
    handleTouchEnd,
    handleTouchMove,
    handleTouchStart,
    handleWheel,
    loadHistory,
    preserveElementPosition,
    scrollToBottom,
    smoothScrollToBottom,
  };
}
