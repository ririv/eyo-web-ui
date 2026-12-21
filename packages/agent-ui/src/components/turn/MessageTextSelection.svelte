<script module lang="ts">
  const activeSelections = new WeakMap<Document, () => void>();
</script>

<script lang="ts">
  import { Copy } from '@lucide/svelte';
  import { safeErrorKind, writeClipboardText } from '@ririv/shared-kit';
  import { IconButton, useDismissLayer } from '@ririv/shared-kit-svelte';
  import { useAgentUiHost } from '../../host.js';
  import * as m from '../../paraglide/messages.js';
  import { atomicMessageRange, caretBox, messageCopyText, messageQuoteText, moveRangeEdge, rangeEdge, stepTextPoint, textPointAt } from './messageTextRange.js';
  import type { SelectionEdge } from './messageTextRange.js';
  import SystemMessageSelectionToolbar from './SystemMessageSelectionToolbar.svelte';

  let { bubble, initialRange, openedBy = 'action', onQuote, onClose }: {
    bubble: HTMLElement;
    initialRange: Range;
    openedBy?: 'action' | 'long-press';
    onQuote?: (text: string) => void;
    onClose: () => void;
  } = $props();

  const host = useAgentUiHost();
  const systemToolbar = $derived(host.systemTextSelectionToolbar);
  const canLookUp = $derived(host.lookupSelectedText !== undefined);

  type Drag =
    | { type: 'idle' }
    | { type: 'dragging'; edge: SelectionEdge; pointer: number; deltaX: number; deltaY: number };
  let drag = $state<Drag>({ type: 'idle' });
  let adjustedRange = $state.raw<Range>();
  const range = $derived(adjustedRange ?? atomicMessageRange(initialRange));
  let layoutVersion = $state(0);
  let controls = $state<HTMLElement>();
  const highlightName = 'message-selection';
  const usesHighlightRegistry = $derived(systemToolbar?.selectionPaint !== 'range-rects' &&
    typeof Highlight === 'function' && CSS.highlights !== undefined);
  const edges = ['start', 'end'] as const;
  useDismissLayer(() => true, () => onClose());

  function measure(current: Range, _layoutVersion: number) {
    const host = bubble.getBoundingClientRect();
    const start = caretBox(current, 'start');
    const end = caretBox(current, 'end');
    return {
      start: { x: start.x - host.left, y: start.bottom - host.top },
      end: { x: end.x - host.left, y: end.bottom - host.top },
      toolbarTop: start.top - host.top,
    };
  }
  const positions = $derived(measure(range, layoutVersion));
  function measureSelectionRects(current: Range, _layoutVersion: number) {
    if (usesHighlightRegistry) return [];
    // WKWebView 不在禁止原生选择的正文上绘制 CSS Highlight，仍使用相同的 DOM Range 描绘选区。
    const host = bubble.getBoundingClientRect();
    return Array.from(current.getClientRects(), (rect) =>
      new DOMRect(rect.left - host.left, rect.top - host.top, rect.width, rect.height));
  }
  const selectionRects = $derived(measureSelectionRects(range, layoutVersion));

  $effect(() => {
    if (!usesHighlightRegistry) return;
    const highlight = new Highlight(range);
    CSS.highlights.set(highlightName, highlight);
    return () => {
      if (CSS.highlights.get(highlightName) === highlight) CSS.highlights.delete(highlightName);
    };
  });

  $effect(() => {
    const doc = bubble.ownerDocument;
    const close = () => onClose();
    activeSelections.get(doc)?.();
    activeSelections.set(doc, close);
    let finishingLongPress = openedBy === 'long-press';
    let finishingHandlePress = false;
    function beginNewPress(event: PointerEvent) {
      finishingLongPress = false;
      finishingHandlePress = event.target instanceof Element && controls?.contains(event.target) === true &&
        event.target.closest('[data-message-selection-edge]') !== null;
    }
    function dismissOutside(event: MouseEvent) {
      if (!(event.target instanceof Node) || controls?.contains(event.target)) return;
      // 手柄已移动，WKWebView 可能把抬手后补发的 click 投到手柄原来所在的正文上。
      if (event.detail > 0 && (finishingHandlePress || (finishingLongPress && bubble.contains(event.target)))) {
        finishingLongPress = false;
        finishingHandlePress = false;
        event.preventDefault();
        event.stopPropagation();
        return;
      }
      onClose();
    }
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        event.preventDefault();
        onClose();
      }
    }
    function onVisibilityChange() {
      if (doc.hidden) onClose();
    }
    const observer = new ResizeObserver(() => { layoutVersion += 1; });
    observer.observe(bubble);
    // 只在点按时取消，滑动阅读长消息时保留选区。
    doc.addEventListener('pointerdown', beginNewPress, true);
    doc.addEventListener('click', dismissOutside, true);
    doc.addEventListener('keydown', onKeyDown);
    doc.addEventListener('visibilitychange', onVisibilityChange);
    return () => {
      if (activeSelections.get(doc) === close) activeSelections.delete(doc);
      observer.disconnect();
      doc.removeEventListener('pointerdown', beginNewPress, true);
      doc.removeEventListener('click', dismissOutside, true);
      doc.removeEventListener('keydown', onKeyDown);
      doc.removeEventListener('visibilitychange', onVisibilityChange);
    };
  });

  function startDrag(event: PointerEvent & { currentTarget: HTMLButtonElement }, edge: SelectionEdge) {
    if (drag.type !== 'idle' || event.button !== 0) return;
    event.preventDefault();
    const caret = caretBox(range, edge);
    event.currentTarget.setPointerCapture(event.pointerId);
    drag = {
      type: 'dragging', edge, pointer: event.pointerId,
      deltaX: event.clientX - caret.x, deltaY: event.clientY - (caret.top + caret.height / 2),
    };
  }

  function moveDrag(event: PointerEvent) {
    if (drag.type !== 'dragging' || drag.pointer !== event.pointerId) return;
    const point = textPointAt(bubble, event.clientX - drag.deltaX, event.clientY - drag.deltaY);
    if (point) adjustedRange = moveRangeEdge(range, drag.edge, point);
  }

  function finishDrag(event: PointerEvent) {
    if (drag.type === 'dragging' && drag.pointer === event.pointerId) drag = { type: 'idle' };
  }

  function moveWithKeyboard(event: KeyboardEvent, edge: SelectionEdge) {
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
    event.preventDefault();
    const point = stepTextPoint(bubble, rangeEdge(range, edge), event.key === 'ArrowLeft' ? -1 : 1);
    if (point) adjustedRange = moveRangeEdge(range, edge, point);
  }

  async function copySelection() {
    try {
      await writeClipboardText(messageCopyText(range));
      onClose();
    } catch (error) {
      console.error('Copy failed:', safeErrorKind(error));
    }
  }

  function quoteSelection() {
    if (!onQuote) return;
    const text = messageQuoteText(range);
    onClose();
    onQuote(text);
  }

  function lookUpSelection() {
    const text = range.toString().trim();
    const lookup = host.lookupSelectedText;
    if (!text || !lookup) return;
    const anchor = range.cloneRange();
    onClose();
    lookup({ type: 'selection', term: text, anchor });
  }
</script>

<div bind:this={controls} class="pointer-events-none absolute inset-0 z-20" data-message-selection>
  {#each selectionRects as rect}
    <span aria-hidden="true" class="selection-rect absolute"
      style:left={`${rect.left}px`} style:top={`${rect.top}px`}
      style:width={`${rect.width}px`} style:height={`${rect.height}px`}></span>
  {/each}
  {#each edges as edge (edge)}
    <button
      type="button"
      class="selection-handle"
      class:dragging={drag.type === 'dragging'}
      data-message-selection-edge={edge}
      aria-label={edge === 'start' ? m.chat_selection_start() : m.chat_selection_end()}
      style:left={`${positions[edge].x}px`}
      style:top={`${positions[edge].y}px`}
      onpointerdown={(event) => startDrag(event, edge)}
      onpointermove={moveDrag}
      onpointerup={finishDrag}
      onpointercancel={finishDrag}
      onlostpointercapture={finishDrag}
      onkeydown={(event) => moveWithKeyboard(event, edge)}
    ></button>
  {/each}
  {#if drag.type === 'idle'}
    {#if systemToolbar}
      <SystemMessageSelectionToolbar
        toolbar={systemToolbar} {range} {bubble} {controls} {onClose}
        quote={onQuote ? { label: m.chat_selection_quote(), run: quoteSelection } : null}
        lookup={canLookUp ? { label: m.chat_selection_lookup(), run: lookUpSelection } : null}
      />
    {:else}
      <div
        class="pointer-events-auto absolute right-1 flex items-center rounded-control bg-surface-translucent shadow"
        class:bottom-full={openedBy === 'action'}
        class:mb-1={openedBy === 'action'}
        class:selection-toolbar-above-text={openedBy === 'long-press'}
        style:top={openedBy === 'long-press' ? `${positions.toolbarTop}px` : undefined}
        data-message-selection-copy
      >
        <IconButton ariaLabel={m.chat_selection_copy()} size="xl" onclick={copySelection}>
          <Copy size={16} />
        </IconButton>
        {#if onQuote}
          <button type="button" class="cursor-pointer px-3 py-2 text-sm hover:text-accent" onclick={quoteSelection}>
            {m.chat_selection_quote()}
          </button>
        {/if}
        {#if canLookUp}
          <button type="button" class="cursor-pointer px-3 py-2 text-sm hover:text-accent" onclick={lookUpSelection}>
            {m.chat_selection_lookup()}
          </button>
        {/if}
      </div>
    {/if}
  {/if}
</div>

<style>
  :global(::highlight(message-selection)) {
    background-color: Highlight;
    color: HighlightText;
  }

  .selection-rect {
    background: color-mix(in srgb, Highlight 28%, transparent);
  }

  .selection-toolbar-above-text {
    transform: translateY(calc(-100% - 4px));
  }

  .selection-handle {
    --handle-anchor: 50%;
    position: absolute;
    pointer-events: auto;
    touch-action: none;
    width: 44px;
    height: 44px;
    transform: translate(calc(-1 * var(--handle-anchor)), -12px);
    border-radius: 50%;
    cursor: ew-resize;
    color: Highlight;
  }

  .selection-handle[data-message-selection-edge='start'] { --handle-anchor: 85%; }
  .selection-handle[data-message-selection-edge='end'] { --handle-anchor: 15%; }

  .selection-handle.dragging {
    pointer-events: none;
  }

  .selection-handle::before {
    content: '';
    position: absolute;
    top: 8px;
    left: var(--handle-anchor);
    height: 8px;
    border-inline-start: 2px solid currentColor;
    transform: translateX(-50%);
  }

  .selection-handle::after {
    content: '';
    position: absolute;
    top: 14px;
    left: var(--handle-anchor);
    width: 12px;
    height: 12px;
    border-radius: 50%;
    background-color: currentColor;
    transform: translateX(-50%);
  }
</style>
