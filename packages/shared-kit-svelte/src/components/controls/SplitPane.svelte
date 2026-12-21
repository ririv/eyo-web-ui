<script lang="ts">
  import { onDestroy, type Snippet } from 'svelte';

  type ResizeState =
    | { kind: 'idle' }
    | { kind: 'dragging'; pointerId: number; target: HTMLDivElement };

  interface Props {
    type?: 'horizontal' | 'vertical';
    sizeUnit?: 'percent' | 'px';
    initialSplit?: number;
    pane1: Snippet;
    pane2: Snippet;
    minSize?: number;
    maxSize?: number;
    disabled?: boolean;
    dividerColor?: string;
  }

  let {
    type = 'horizontal',
    sizeUnit = 'percent',
    initialSplit = $bindable(50),
    pane1,
    pane2,
    minSize = 10,
    maxSize = 90,
    disabled = false,
    dividerColor = 'var(--color-border-primary, #e5e5e5)',
  }: Props = $props();

  let container = $state<HTMLDivElement>();
  let resizeState = $state<ResizeState>({ kind: 'idle' });

  function startResize(e: PointerEvent) {
    if (disabled || !e.isPrimary || (e.pointerType === 'mouse' && e.button !== 0)) return;
    e.preventDefault();
    const target = e.currentTarget as HTMLDivElement;
    target.setPointerCapture(e.pointerId);
    resizeState = { kind: 'dragging', pointerId: e.pointerId, target };
    document.body.classList.add('is-resizing');
    document.body.style.cursor = type === 'horizontal' ? 'col-resize' : 'row-resize';
  }

  function handlePointerMove(e: PointerEvent) {
    if (resizeState.kind !== 'dragging' || resizeState.pointerId !== e.pointerId || !container)
      return;
    e.preventDefault();
    const rect = container.getBoundingClientRect();

    const rawSize = type === 'horizontal' ? e.clientX - rect.left : e.clientY - rect.top;
    const containerSize = type === 'horizontal' ? rect.width : rect.height;
    const nextSize = sizeUnit === 'percent' ? (rawSize / containerSize) * 100 : rawSize;

    initialSplit = Math.max(minSize, Math.min(maxSize, nextSize));
  }

  function stopResize(pointerId?: number) {
    if (resizeState.kind !== 'dragging') return;
    if (pointerId !== undefined && resizeState.pointerId !== pointerId) return;

    const activeResize = resizeState;
    resizeState = { kind: 'idle' };
    if (activeResize.target.hasPointerCapture(activeResize.pointerId)) {
      activeResize.target.releasePointerCapture(activeResize.pointerId);
    }
    document.body.classList.remove('is-resizing');
    document.body.style.cursor = '';
  }

  onDestroy(() => stopResize());

  function pane1Style() {
    if (type === 'horizontal') {
      return sizeUnit === 'percent'
        ? `width: ${initialSplit}%`
        : `width: ${initialSplit}px; flex: 0 0 ${initialSplit}px`;
    }
    return sizeUnit === 'percent'
      ? `height: ${initialSplit}%`
      : `height: ${initialSplit}px; flex: 0 0 ${initialSplit}px`;
  }

  function pane2Style() {
    if (sizeUnit === 'percent') {
      return type === 'horizontal'
        ? `width: ${100 - initialSplit}%`
        : `height: ${100 - initialSplit}%`;
    }
    return type === 'horizontal' ? 'flex: 1 1 0; min-width: 0' : 'flex: 1 1 0; min-height: 0';
  }
</script>

<div
  class="split-container {type}"
  class:resizing={resizeState.kind === 'dragging'}
  class:disabled
  style:--split-pane-divider-color={dividerColor}
  bind:this={container}
>
  <div class="pane pane-1" style={pane1Style()}>
    {@render pane1()}
  </div>

  <!-- 拖拽条通过 Pointer Events 统一处理鼠标、触摸与手写笔，并由透明伪元素提供命中区域。 -->
  <!-- svelte-ignore a11y_no_static_element_interactions -->
  <div
    class="resizer"
    onpointerdown={startResize}
    onpointermove={handlePointerMove}
    onpointerup={(e) => stopResize(e.pointerId)}
    onpointercancel={(e) => stopResize(e.pointerId)}
    onlostpointercapture={(e) => stopResize(e.pointerId)}
  ></div>

  <div class="pane pane-2" style={pane2Style()}>
    {@render pane2()}
  </div>
</div>

<style>
  .split-container {
    display: flex;
    width: 100%;
    height: 100%;
    overflow: hidden;
    position: relative;
  }

  .split-container.horizontal {
    flex-direction: row;
  }
  .split-container.vertical {
    flex-direction: column;
  }

  .pane {
    overflow: hidden;
  }
  .horizontal > .pane {
    height: 100%;
  }
  .vertical > .pane {
    width: 100%;
  }

  .resizer {
    position: relative;
    z-index: 50;
    flex-shrink: 0;
    touch-action: none;
    user-select: none;
    background-color: transparent;
  }

  /* Horizontal Resizer */
  .horizontal > .resizer {
    width: 0;
    cursor: col-resize;
  }
  .horizontal > .resizer::after {
    content: '';
    position: absolute;
    top: 0;
    bottom: 0;
    left: -4px;
    width: 8px;
    background: transparent;
  }
  .vertical > .resizer {
    height: 0;
    cursor: row-resize;
  }
  .vertical > .resizer::after {
    content: '';
    position: absolute;
    top: -4px;
    right: 0;
    left: 0;
    height: 8px;
    background: transparent;
  }
  /* Shared Resizer Inner Line Styling */
  .resizer::before {
    content: '';
    position: absolute;
    background-color: var(--split-pane-divider-color);
    transition: all 0.15s ease-in-out;
    --size: 1px;
    --offset: -0.5px;
  }

  .horizontal > .resizer::before {
    top: 0;
    bottom: 0;
    left: var(--offset);
    width: var(--size);
  }

  .vertical > .resizer::before {
    left: 0;
    right: 0;
    top: var(--offset);
    height: var(--size);
  }

  /* 拖拽状态由 Pointer Events 控制，松手后立即恢复。 */
  .resizing .resizer::before {
    background-color: var(--accent);
    --size: 3px;
    --offset: -1.5px;
  }

  /* 触摸浏览器可能保留粘滞 hover，只允许精确悬浮指针触发悬浮高亮。 */
  @media (hover: hover) and (pointer: fine) {
    .resizer:hover::before {
      background-color: var(--accent);
      --size: 3px;
      --offset: -1.5px;
    }
  }

  /* --- Global Protection --- */
  :global(body.is-resizing *) {
    user-select: none !important;
  }

  @media (pointer: coarse) {
    .horizontal > .resizer::after {
      left: -12px;
      width: 24px;
    }

    .vertical > .resizer::after {
      top: -12px;
      height: 24px;
    }
  }

  .disabled .resizer {
    cursor: default !important;
  }

  .disabled .resizer::before,
  .disabled .resizer::after {
    display: none !important;
  }
</style>
