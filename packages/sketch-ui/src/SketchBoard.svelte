<script lang="ts">
  import { onMount, tick, untrack } from 'svelte';
  import { prefersReducedMotion } from 'svelte/motion';
  import {
    Check,
    Eraser,
    Maximize2,
    Minimize2,
    MousePointer2,
    Redo2,
    Trash2,
    Type,
    Undo2,
    X,
  } from '@lucide/svelte';
  import { SvgIcon, sketchPenIconUrl } from '@ririv/icons';
  import { AppSurface, IconButton, Popover, useDismissLayer } from '@ririv/shared-kit-svelte';
  import { randomId } from '@ririv/shared-kit';
  import type { SketchBoardProps } from './sketchBoardContract';
  import {
    INK,
    STANDARD_INK_WIDTH,
    createSketchHistory,
    type Ink,
    type Mark,
    type Point,
    type Sheet,
    type SketchTool,
    type TextMark,
  } from './sketchDocument';
  import { mountSketchSurface } from './sketchSurface';
  import { SKETCH_PAPER } from './sketchAppearance';
  import { SHAPE_OPTIONS } from './sketchToolOptions';
  import SketchPalette from './SketchPalette.svelte';
  import SketchToolGlyph from './SketchToolGlyph.svelte';
  import SketchWidthSlider from './SketchWidthSlider.svelte';
  import SketchTextBox from './SketchTextBox.svelte';
  import SketchFoldedPaper from './SketchFoldedPaper.svelte';
  import { sketchTextFrame, sketchTextSize } from './sketchTextFrame';
  import { createSketchPagePeel, type PaperTear } from './sketchPagePeel.svelte';
  import { makeSketchPaperFold } from './sketchPaperFold';
  import type { SketchViewport } from './sketchViewport';

  let {
    initial,
    scheme,
    initialInk,
    labels,
    safeArea,
    windowAction,
    onChange,
    onInkChange,
    onExport,
    onClose,
  }: SketchBoardProps = $props();
  const paperAppearance = $derived(SKETCH_PAPER[scheme]);

  const modes = [
    { id: 'select', icon: MousePointer2 },
    { id: 'pen' },
    { id: 'text', icon: Type },
  ] as const;

  let tool = $state<SketchTool>('pen');
  let color = $state<Ink>(untrack(() => initialInk ?? INK[paperAppearance.defaultInk]));
  let width = $state(10);
  let eraserDiameter = $state(20);
  let textSize = $state<number | null>(null);
  let shapesOpen = $state(false);
  let shapeTrigger = $state<HTMLButtonElement>();
  let shapePanel = $state<HTMLDivElement>();
  let textDraft = $state.raw<{
    existing: TextMark | null;
    at: Point;
    fontSize: number;
    color: Ink;
  } | null>(null);
  let viewport = $state.raw<SketchViewport | null>(null);
  let text = $state('');
  const textFrame = $derived(
    textDraft && viewport
      ? sketchTextFrame(
          viewport,
          textDraft.at,
          textDraft.fontSize,
          sketchTextSize(text, textDraft.fontSize),
        )
      : null,
  );
  let selected = $state.raw<Mark | null>(null);
  let selectionPreview = $state.raw<Mark | null>(null);
  const selectedShape = $derived(SHAPE_OPTIONS.find(({ id }) => id === tool));
  const adjustingText = $derived(tool === 'text' || selected?.type === 'text');
  const defaultTextSize = $derived(
    textSize ?? Math.max(24, Math.round(16 / (viewport?.scale ?? 1))),
  );
  const adjusted = $derived(selectionPreview ?? selected);
  const sliderValue = $derived(
    tool === 'eraser'
      ? eraserDiameter
      : adjustingText
        ? (textDraft?.fontSize ?? (adjusted?.type === 'text' ? adjusted.fontSize : defaultTextSize))
        : adjusted && adjusted.type !== 'text'
          ? (adjusted.width ?? STANDARD_INK_WIDTH)
          : width,
  );
  const brushDiameter = $derived(
    tool === 'eraser' ? eraserDiameter : Math.max(2, width * (viewport?.scale ?? 1)),
  );
  let canUndo = $state(false);
  let canRedo = $state(false);
  let hasMarks = $state(false);
  const hasContent = $derived(hasMarks || (textDraft !== null && text.trim().length > 0));
  let failure = $state<'mount' | 'export' | null>(null);
  const canPeel = $derived(hasContent && failure !== 'mount');
  // 画笔和橡皮擦自行绘制圆形；十字只留给图形定位。
  const brushCursor = $derived(
    (tool === 'pen' || tool === 'eraser') && !shapesOpen && failure !== 'mount',
  );
  let paper = $state<HTMLDivElement>();
  let paperCornerFace = $state<HTMLDivElement>();
  let cursor = $state<HTMLDivElement>();
  let undoTrigger = $state<HTMLButtonElement>();
  let surface = $state.raw<ReturnType<typeof mountSketchSurface>>();
  let history: ReturnType<typeof createSketchHistory>;
  const peel = createSketchPagePeel(clearCanvas);
  const showReleaseCue = $derived(
    peel.state.type === 'dragging' && peel.state.releaseIntent === 'turn',
  );
  const paperFold = $derived.by(() => {
    const phase = peel.state;
    return phase.type === 'idle'
      ? null
      : makeSketchPaperFold(
          phase.page,
          phase.lift,
          phase.type === 'turning' || phase.type === 'restoring' ? phase.progress : 0,
        );
  });

  onMount(() => {
    history = createSketchHistory(initial);
    hasMarks = initial.length > 0;
    try {
      if (!paper) throw new Error('缺少绘图区');
      surface = mountSketchSurface(paper, {
        initial,
        paperColor: paperAppearance.background,
        tool: () => tool,
        color: () => color,
        width: () => width,
        eraserDiameter: () => eraserDiameter,
        canDraw: () => !shapesOpen && !textDraft && peel.state.type === 'idle',
        onCommit: (marks) => show(history.commit(marks)),
        onSelection: (value) => {
          selected = value;
          if (selectionPreview?.id !== value?.id) selectionPreview = null;
        },
        onText: openText,
        onViewport: (view) => {
          if (viewport && (viewport.width !== view.width || viewport.height !== view.height)) {
            peel.reset();
          }
          viewport = view;
        },
      });
    } catch {
      failure = 'mount';
    }
    return () => surface?.destroy();
  });
  // 翻页的纸背会读取这张画布，先更新纸色再绘制折页。
  $effect.pre(() => {
    surface?.setPaperColor(paperAppearance.background);
  });
  useDismissLayer(
    () => textDraft !== null,
    () => commitText(),
  );

  export function dismissActiveTool() {
    if (peel.cancel()) return true;
    if (shapesOpen) {
      if (shapePanel?.contains(document.activeElement))
        shapeTrigger?.focus({ preventScroll: true });
      shapesOpen = false;
      return true;
    }
    if (textDraft) {
      textDraft = null;
      surface?.cancelText();
      return true;
    }
    return false;
  }

  async function toggleShapes() {
    if (shapesOpen) {
      dismissActiveTool();
      return;
    }
    commitText();
    hideCursor();
    shapesOpen = true;
    await tick();
    if (!shapesOpen) return;
    (
      shapePanel?.querySelector<HTMLButtonElement>('button[aria-pressed="true"]') ??
      shapePanel?.querySelector<HTMLButtonElement>('button')
    )?.focus({ preventScroll: true });
  }

  function chooseTool(next: SketchTool) {
    commitText();
    dismissActiveTool();
    tool = next;
    if (tool !== 'select') surface?.clearSelection();
    hideCursor();
  }

  function chooseColor(next: Ink) {
    color = next;
    onInkChange(next);
    if (textDraft) textDraft = { ...textDraft, color: next };
    if (tool === 'eraser' || tool === 'select') chooseTool('pen');
  }

  function openText(at: Point, existing: TextMark | null) {
    if (!viewport) return;
    text = existing?.text ?? '';
    textDraft = {
      existing,
      at: existing?.at ?? at,
      fontSize: existing?.fontSize ?? defaultTextSize,
      color: existing?.color ?? color,
    };
  }

  function commitText() {
    const draft = textDraft;
    const frame = textFrame;
    const view = viewport;
    if (!draft || !frame || !view) return;
    textDraft = null;
    const old = draft.existing;
    if (old && text === old.text && draft.color === old.color && draft.fontSize === old.fontSize) {
      surface?.cancelText();
      return;
    }
    surface?.saveText({
      type: 'text',
      id: old?.id ?? randomId(),
      at: [view.x + frame.x / view.scale, view.y + frame.y / view.scale, 0],
      text,
      color: draft.color,
      fontSize: draft.fontSize,
    });
  }

  function closeBoard() {
    commitText();
    commitSelectionPreview();
    onClose();
  }

  function previewSize(value: number) {
    if (tool === 'eraser') {
      eraserDiameter = value;
    } else if (textDraft) {
      textDraft = { ...textDraft, fontSize: value };
      textSize = value;
    } else if (selected) {
      const previousSize =
        selected.type === 'text' ? selected.fontSize : (selected.width ?? STANDARD_INK_WIDTH);
      if (previousSize === value) {
        cancelSelectionPreview();
        return;
      }
      const next: Mark =
        selected.type === 'text' ? { ...selected, fontSize: value } : { ...selected, width: value };
      selectionPreview = next;
      surface?.previewSelection(next);
    } else if (adjustingText) textSize = value;
    else width = value;
  }

  function commitSelectionPreview() {
    const next = selectionPreview;
    if (!next) return;
    selectionPreview = null;
    if (next.type === 'text') textSize = next.fontSize;
    else if (next.width !== undefined) width = next.width;
    surface?.commitSelection(next);
  }

  function cancelSelectionPreview() {
    if (!selectionPreview) return;
    selectionPreview = null;
    surface?.cancelSelectionPreview();
  }

  function pointerDownOnPaper(event: PointerEvent) {
    if (textDraft) {
      // 点空白先结束当前文字框，不把同一次按压当作新建。
      event.stopImmediatePropagation();
      commitText();
      return;
    }
    showCursor(event);
  }

  function show(marks: Sheet, appearance: 'immediate' | 'reveal-restored' = 'immediate') {
    surface?.replace(marks, appearance);
    hasMarks = marks.length > 0;
    canUndo = history.canUndo;
    canRedo = history.canRedo;
    failure = null;
    onChange(marks, color);
  }

  function readFoldPage() {
    if (!paper || !paperCornerFace) return null;
    const bounds = paper.getBoundingClientRect();
    const corner = paperCornerFace.getBoundingClientRect();
    return {
      width: bounds.width,
      height: bounds.height,
      corner: { x: corner.left - bounds.left, y: corner.bottom - bounds.top },
    };
  }

  function moveHistory(direction: 'undo' | 'redo') {
    if (peel.state.type !== 'idle' && peel.state.type !== 'restoring') return;
    const step = history[direction]();
    if (!step) return;
    if (peel.state.type === 'restoring') peel.reset();
    if (direction === 'undo' && step.action.type === 'page-turn') {
      const page = readFoldPage();
      if (page) peel.restore(page, step.action.pose);
      show(step.sheet);
    } else {
      show(step.sheet, prefersReducedMotion.current ? 'immediate' : 'reveal-restored');
    }
  }

  async function clearCanvas(tear: PaperTear, wasFocused: boolean) {
    if (!surface || !hasContent) return;
    commitText();
    commitSelectionPreview();
    dismissActiveTool();
    surface.discardGesture();
    hideCursor();
    if (hasMarks) {
      const action =
        tear.type === 'gesture' ? ({ type: 'page-turn', pose: tear.pose } as const) : undefined;
      show(history.commit([], action));
    }
    if (wasFocused) {
      await tick();
      undoTrigger?.focus({ preventScroll: true });
    }
  }

  function exportSketch() {
    commitText();
    commitSelectionPreview();
    if (!surface || !hasMarks) return;
    try {
      const url = surface.png();
      if (!url.startsWith('data:image/png;base64,')) throw new Error('画板未生成 PNG');
      onExport(url);
    } catch {
      failure = 'export';
    }
  }

  function hideCursor() {
    if (cursor) cursor.hidden = true;
  }

  function showCursor(event: PointerEvent) {
    const isHoverPointer = event.pointerType === 'mouse' || event.pointerType === 'pen';
    const isTouchErasing =
      tool === 'eraser' && event.pointerType === 'touch' && (event.buttons & 1) !== 0;
    if (!cursor || !paper || (!isHoverPointer && !isTouchErasing) || !brushCursor) {
      hideCursor();
      return;
    }
    const rect = paper.getBoundingClientRect();
    // 指针捕获期间，拖到画布外也会收到 move；圆形不能跟着跑出去。
    if (
      event.clientX < rect.left ||
      event.clientX >= rect.right ||
      event.clientY < rect.top ||
      event.clientY >= rect.bottom
    ) {
      hideCursor();
      return;
    }
    cursor.style.left = event.clientX - rect.left + 'px';
    cursor.style.top = event.clientY - rect.top + 'px';
    cursor.hidden = false;
  }

  function handleKey(event: KeyboardEvent) {
    if (
      tool !== 'select' ||
      !selected ||
      event.isComposing ||
      event.target instanceof HTMLInputElement
    )
      return;
    if (event.key === 'Delete' || event.key === 'Backspace') {
      event.preventDefault();
      surface?.deleteSelection();
    }
  }
</script>

<svelte:window onkeydown={handleKey} />

<div
  class="sketch relative size-full overflow-hidden"
  data-sketch-board
  data-paper={scheme}
  style:color-scheme={scheme}
  style:--sketch-paper-color={paperAppearance.background}
  style:--sketch-safe-top={safeArea.top}
  style:--sketch-safe-right={safeArea.right}
  style:--sketch-safe-bottom={safeArea.bottom}
  style:--sketch-safe-left={safeArea.left}
>
  <div class="absolute inset-0" data-sketch-peel={peel.state.type}>
    <div class="paper-face absolute inset-0" style:clip-path={paperFold?.frontClip}>
      <div
        role="img"
        aria-label={labels.paper}
        bind:this={paper}
        data-sketch-paper
        onpointerenter={showCursor}
        onpointermove={showCursor}
        onpointerleave={hideCursor}
        onpointercancel={hideCursor}
        onpointerup={showCursor}
        onpointerdowncapture={pointerDownOnPaper}
        class="absolute inset-0 touch-none overflow-hidden {brushCursor
          ? 'cursor-none'
          : selectedShape && !shapesOpen && failure !== 'mount'
            ? 'cursor-crosshair'
            : tool === 'text'
              ? 'cursor-text'
              : 'cursor-default'}"
      ></div>
      {#if textDraft && viewport && textFrame}
        <SketchTextBox
          frame={textFrame}
          visibleFontSize={textDraft.fontSize * viewport.scale}
          color={textDraft.color}
          label={labels.text}
          bind:text
          onCommit={commitText}
        />
      {/if}
    </div>
    {#if paperFold && surface}
      <SketchFoldedPaper
        frame={paperFold}
        source={surface.paperCanvas}
        paper={scheme}
        {showReleaseCue}
      />
    {/if}
  </div>
  <div
    bind:this={cursor}
    data-sketch-brush-cursor
    aria-hidden="true"
    hidden
    class="pointer-events-none absolute z-1 -translate-x-1/2 -translate-y-1/2 rounded-full outline outline-black"
    class:eraser-cursor={tool === 'eraser'}
    style:width={brushDiameter + 'px'}
    style:height={brushDiameter + 'px'}
    style:background-color={tool === 'eraser' ? 'transparent' : color}
  ></div>

  <div class="top-tools pointer-events-none absolute z-10 grid items-center gap-1">
    <div class="pointer-events-auto flex items-center gap-1 justify-self-start">
      <IconButton
        title={labels.close}
        size="md"
        class="toolbar-button edge-button rounded-full!"
        onclick={closeBoard}
      >
        <X size={15} aria-hidden="true" />
      </IconButton>
      {#if windowAction}
        <IconButton
          title={windowAction.label}
          size="md"
          class="toolbar-button edge-button rounded-full!"
          onclick={windowAction.activate}
        >
          {#if windowAction.type === 'maximize'}
            <Maximize2 size={15} aria-hidden="true" />
          {:else}
            <Minimize2 size={15} aria-hidden="true" />
          {/if}
        </IconButton>
      {/if}
    </div>
    <div class="relative min-w-0">
      <AppSurface
        tone="base"
        radius="full"
        border={false}
        class="mode-pill pointer-events-auto flex items-center"
      >
        <div role="group" aria-label={labels.tools} class="flex min-w-0 items-center">
          {#each modes as entry (entry.id)}
            <IconButton
              title={labels[entry.id]}
              size="md"
              disabled={failure === 'mount'}
              class="toolbar-button mode-button rounded-full!"
              ariaPressed={tool === entry.id}
              onclick={() => chooseTool(entry.id)}
            >
              {#if entry.id === 'pen'}
                <SvgIcon src={sketchPenIconUrl} size={15} data-sketch-glyph="pen" />
              {:else}
                <entry.icon size={15} aria-hidden="true" />
              {/if}
            </IconButton>
          {/each}
          <IconButton
            bind:element={shapeTrigger}
            title={selectedShape
              ? labels.shapeSelected(labels.shapeNames[selectedShape.id])
              : labels.shapes}
            size="md"
            disabled={failure === 'mount'}
            ariaExpanded={shapesOpen}
            class="toolbar-button mode-button rounded-full! {selectedShape || shapesOpen
              ? 'mode-active'
              : ''}"
            onclick={toggleShapes}
          >
            <SketchToolGlyph />
          </IconButton>
          <IconButton
            title={labels.eraser}
            size="md"
            disabled={failure === 'mount'}
            class="toolbar-button mode-button rounded-full!"
            ariaPressed={tool === 'eraser'}
            onclick={() => chooseTool('eraser')}
          >
            <Eraser size={15} aria-hidden="true" />
          </IconButton>
        </div>
      </AppSurface>

      <Popover
        isOpen={shapesOpen}
        side="bottom"
        align="center"
        radius="menu"
        exclude={[shapeTrigger]}
        onClose={() => {
          if (shapesOpen) dismissActiveTool();
        }}
        class="shape-panel pointer-events-auto w-32 rounded-[0.85rem]! p-0.5"
      >
        <div
          bind:this={shapePanel}
          role="group"
          aria-label={labels.shapes}
          class="grid grid-cols-4"
        >
          {#each SHAPE_OPTIONS as entry (entry.id)}
            <IconButton
              title={labels.shapeNames[entry.id]}
              size="md"
              ariaPressed={tool === entry.id}
              class="mode-button h-7.5! w-full! min-w-0"
              onclick={() => chooseTool(entry.id)}
            >
              <entry.icon size={15} aria-hidden="true" />
            </IconButton>
          {/each}
        </div>
      </Popover>
    </div>
    <div class="flex items-center gap-1">
      {#if selected && tool === 'select'}
        <IconButton
          title={labels.deleteSelection}
          size="md"
          class="toolbar-button selection-delete pointer-events-auto rounded-full!"
          onclick={() => surface?.deleteSelection()}
        >
          <Trash2 size={15} aria-hidden="true" />
        </IconButton>
      {/if}
      <div class="pointer-events-auto ml-auto flex" role="group" aria-label={labels.history}>
        <IconButton
          bind:element={undoTrigger}
          title={labels.undo}
          size="md"
          disabled={!canUndo}
          class="toolbar-button edge-button rounded-full!"
          onclick={() => moveHistory('undo')}
        >
          <Undo2 size={15} aria-hidden="true" />
        </IconButton>
        <IconButton
          title={labels.redo}
          size="md"
          disabled={!canRedo}
          class="toolbar-button edge-button rounded-full!"
          onclick={() => moveHistory('redo')}
        >
          <Redo2 size={15} aria-hidden="true" />
        </IconButton>
      </div>
    </div>
  </div>

  {#if tool === 'pen' || tool === 'eraser' || tool === 'text' || selectedShape || selected}
    <SketchWidthSlider
      value={sliderValue}
      disabled={failure === 'mount'}
      label={tool === 'eraser'
        ? labels.eraserSize
        : adjustingText
          ? labels.fontSize
          : labels.strokeWidth}
      min={tool === 'eraser' ? 4 : adjustingText ? 16 : 2}
      max={tool === 'eraser'
        ? 60
        : adjustingText
          ? Math.max(144, defaultTextSize, selected?.type === 'text' ? selected.fontSize : 0)
          : 44}
      onPreview={previewSize}
      onCommit={commitSelectionPreview}
      onCancel={cancelSelectionPreview}
    />
  {/if}

  {#if failure}
    <div class="pointer-events-none absolute inset-10 grid place-items-center">
      <p role="alert" class="sketch-error rounded-control px-3 py-2 text-sm">
        {failure === 'mount' ? labels.openFailed : labels.exportFailed}
      </p>
    </div>
  {/if}

  {#if canPeel}
    <button
      type="button"
      title={labels.peelCornerHint}
      aria-label={labels.clearCanvas}
      class="paper-corner absolute z-10 touch-none rounded-control"
      data-sketch-paper-corner
      onclick={peel.activate}
      onpointerdown={(event) => {
        if (!viewport || surface?.hasActiveGesture) return;
        const page = readFoldPage();
        if (page && peel.start(event, page)) {
          // 和点击画布其它区域一致，离开文字编辑后再翻绘图层。
          commitText();
          commitSelectionPreview();
          surface?.clearSelection();
          hideCursor();
        }
      }}
      onpointermove={peel.move}
      onpointerup={peel.release}
      onpointercancel={(event) => peel.cancel(event.pointerId)}
      onlostpointercapture={(event) => peel.cancel(event.pointerId)}
    ></button>
  {/if}
  <div
    bind:this={paperCornerFace}
    class="paper-corner-face pointer-events-none absolute z-10"
    class:shown={canPeel}
    class:lifted={peel.state.type !== 'idle' &&
      (peel.state.type !== 'dragging' || Math.hypot(peel.state.lift.x, peel.state.lift.y) > 6)}
    aria-hidden="true"
  ></div>
  <div class="bottom-tools pointer-events-none absolute z-10 grid items-center gap-1">
    <div class="pointer-events-auto col-start-2 max-w-full min-w-0 justify-self-center">
      <SketchPalette
        {color}
        {labels}
        neutralInk={paperAppearance.defaultInk}
        disabled={failure === 'mount'}
        onChange={chooseColor}
      />
    </div>
    <IconButton
      title={labels.export}
      size="md"
      disabled={!hasContent || failure === 'mount'}
      onclick={exportSketch}
      class="confirm-button pointer-events-auto col-start-3 justify-self-end rounded-full"
    >
      <Check size={16} aria-hidden="true" />
    </IconButton>
  </div>
</div>

<style>
  .sketch {
    /* 给覆盖画布的工具保留同样的透底效果。 */
    --sketch-toolbar-fill: rgb(47 47 47 / 96%);
    --sketch-toolbar-border: rgb(255 255 255 / 9%);
    --sketch-panel-fill: #303030;
    --sketch-panel-border: #444;
    --sketch-toolbar-ink: #b5b5b5;
    --sketch-toolbar-strong: #f5f5f5;
    --sketch-panel-ink: #e2e2e2;
    --sketch-selected-fill: #3a3a3a;
    --sketch-hover-fill: #3c3c3c;
    --sketch-pressed-overlay: rgb(255 255 255 / 5%);
    --sketch-hover-overlay: rgb(255 255 255 / 7%);
    --sketch-confirm-fill: #f2f2f2;
    --sketch-confirm-ink: #222;
    --sketch-confirm-disabled: #9b9b9b;
    --sketch-focus-ring: #4388ff;
    --sketch-swatch-line: rgb(255 255 255 / 25%);
    --sketch-slider-track: #5c5c5c;
    --sketch-slider-thumb: #fcfcfc;
    --sketch-slider-border: #c8c8c8;
    --sketch-corner-fill: linear-gradient(45deg, #252525 45%, #555 65%, #737373 100%);
    --sketch-controls-inline-gap: 0.55rem;
    --sketch-controls-bottom-gap: 0.75rem;
    --sketch-corner-hit-size: 2.75rem;
    --sketch-corner-left: var(--sketch-controls-inline-gap);
    --sketch-corner-bottom: calc(var(--sketch-safe-bottom) + var(--sketch-controls-bottom-gap));
    background: var(--sketch-paper-color);
  }

  .sketch[data-paper='light'] {
    --sketch-toolbar-fill: rgb(255 255 255 / 92%);
    --sketch-toolbar-border: rgb(27 32 40 / 12%);
    --sketch-panel-fill: #fbfbfc;
    --sketch-panel-border: #dedfe2;
    --sketch-toolbar-ink: #505763;
    --sketch-toolbar-strong: #1d222b;
    --sketch-panel-ink: #303640;
    --sketch-selected-fill: #e9eaed;
    --sketch-hover-fill: #e5e6e9;
    --sketch-pressed-overlay: rgb(27 32 40 / 7%);
    --sketch-hover-overlay: rgb(27 32 40 / 9%);
    --sketch-confirm-fill: #272c34;
    --sketch-confirm-ink: #fff;
    --sketch-confirm-disabled: #aeb2b9;
    --sketch-focus-ring: #2865f5;
    --sketch-swatch-line: rgb(27 32 40 / 24%);
    --sketch-slider-track: #a8aab0;
    --sketch-slider-thumb: #515660;
    --sketch-slider-border: #fff;
    --sketch-corner-fill: linear-gradient(45deg, #e0e1e4 45%, #afb2b8 66%, #83878f 100%);
  }

  .paper-face {
    background: var(--sketch-paper-color);
  }

  .eraser-cursor {
    box-shadow: inset 0 0 0 1px #fff;
  }

  .paper-corner-face {
    position: absolute;
    clip-path: polygon(0 0, 100% 0, 100% 100%);
    background: var(--sketch-corner-fill);
  }

  .paper-corner,
  .paper-corner-face {
    left: var(--sketch-corner-left);
    bottom: var(--sketch-corner-bottom);
  }

  .paper-corner {
    width: var(--sketch-corner-hit-size);
    height: var(--sketch-corner-hit-size);
    cursor: grab;
  }

  .paper-corner-face {
    width: 1.25rem;
    height: 1.25rem;
    opacity: 0;
    transform: scale(0.55);
    transform-origin: left bottom;
    transition:
      opacity 170ms ease-out,
      transform 170ms ease-out;
  }

  .paper-corner-face.shown:not(.lifted) {
    opacity: 0.9;
    transform: scale(1);
  }

  .paper-corner:active {
    cursor: grabbing;
  }
  .paper-corner-face.lifted {
    transition: none;
  }
  @media (hover: hover) {
    .paper-corner:hover + .paper-corner-face.shown:not(.lifted) {
      filter: brightness(1.15);
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .paper-corner-face {
      transition: none;
    }
  }

  .top-tools {
    left: calc(var(--sketch-safe-left) + var(--sketch-controls-inline-gap));
    right: calc(var(--sketch-safe-right) + var(--sketch-controls-inline-gap));
    top: calc(var(--sketch-safe-top) + 0.25rem);
    /* 右栏始终给删除和撤销/重做留位，选中对象时工具胶囊不会跳动。 */
    grid-template-columns: minmax(2rem, 1fr) minmax(0, max-content) minmax(6.25rem, 1fr);
  }

  .sketch :global(.mode-pill) {
    padding: 2px 3px;
  }

  .sketch :global(.mode-pill .mode-button) {
    flex-shrink: 1;
  }

  .sketch :global(.toolbar-button) {
    position: relative;
    width: 2rem;
    height: 2rem;
    isolation: isolate;
    background: transparent !important;
  }

  .sketch :global(.toolbar-button::before) {
    content: '';
    position: absolute;
    z-index: -1;
    inset: 3px;
    border-radius: 50%;
    background: transparent;
    transition: background-color var(--motion-fast);
  }

  .sketch :global(.toolbar-button[aria-pressed='true']::before),
  .sketch :global(.toolbar-button[aria-expanded='true']::before),
  .sketch :global(.toolbar-button.mode-active::before) {
    background: var(--sketch-pressed-overlay);
  }

  .sketch :global(.mode-button),
  .sketch :global(.edge-button) {
    color: var(--sketch-toolbar-ink);
  }

  .sketch :global(.mode-button[aria-pressed='true']),
  .sketch :global(.mode-active) {
    background: var(--sketch-selected-fill);
    color: var(--sketch-toolbar-strong);
  }

  .sketch :global(.mode-pill),
  .sketch :global(.selection-delete::before) {
    background: var(--sketch-toolbar-fill);
    border: 1px solid var(--sketch-toolbar-border);
  }

  .sketch :global(.shape-panel) {
    background: var(--sketch-panel-fill);
    border: 1px solid var(--sketch-panel-border);
  }

  .sketch :global(.shape-panel),
  .sketch :global(.selection-delete) {
    color: var(--sketch-panel-ink);
  }

  .sketch-error {
    background: var(--sketch-panel-fill);
    color: var(--sketch-panel-ink);
  }

  .sketch :global(.shape-panel) {
    margin-top: 0;
    margin-left: 2rem;
  }

  @media (hover: hover) {
    .sketch :global(.mode-button:hover),
    .sketch :global(.edge-button:hover),
    .sketch :global(.selection-delete:hover) {
      background: var(--sketch-hover-fill);
      color: var(--sketch-toolbar-strong);
    }

    .sketch :global(.toolbar-button:hover::before) {
      background: var(--sketch-hover-overlay);
    }

    .sketch :global(.toolbar-button.selection-delete:hover::before) {
      background: var(--sketch-hover-fill);
    }
  }

  .paper-corner:focus-visible,
  .sketch :global(.toolbar-button:focus-visible),
  .sketch :global(.shape-panel button:focus-visible),
  .sketch :global(.confirm-button:focus-visible) {
    outline: 2px solid var(--sketch-focus-ring);
    outline-offset: 2px;
  }

  .bottom-tools {
    left: calc(var(--sketch-safe-left) + var(--sketch-controls-inline-gap));
    right: calc(var(--sketch-safe-right) + var(--sketch-controls-inline-gap));
    bottom: var(--sketch-corner-bottom);
    grid-template-columns: var(--sketch-corner-hit-size) minmax(0, 1fr) var(
        --sketch-corner-hit-size
      );
  }

  .sketch :global(.confirm-button) {
    background: var(--sketch-confirm-fill);
    color: var(--sketch-confirm-ink);
  }

  .sketch :global(.confirm-button:disabled) {
    background: var(--sketch-confirm-disabled);
    opacity: 1;
  }
</style>
