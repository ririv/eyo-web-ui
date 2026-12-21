import { Stage } from 'konva/lib/Stage';
import { Layer } from 'konva/lib/Layer';
import { Group } from 'konva/lib/Group';
import { Rect } from 'konva/lib/shapes/Rect';
import { Line } from 'konva/lib/shapes/Line';
import { randomId } from '@ririv/shared-kit';
import {
  canCommitShape,
  inkOutline,
  moveSketchMark,
  type Ink,
  type Mark,
  type Point,
  type Sheet,
  type SketchTool,
  type StrokeMark,
  type TextMark,
} from './sketchDocument';
import { sketchMarkNode } from './sketchMarkNode';
import { createSketchInkReveal } from './sketchInkReveal';
import { visitSketchEraserHits, type EraserPoint } from './sketchEraserSweep';
import {
  isSketchTextDoubleTap,
  isSketchTextTap,
  passedSketchDragThreshold,
  sketchPointerSample,
  type SketchPointerSample,
  type SketchTextTap,
} from './sketchTap';
import { SKETCH_TEXT_INSET } from './sketchTextFrame';
import {
  fitSketchViewport,
  pointOnViewport,
  sketchPoint,
  type SketchViewport,
} from './sketchViewport';

type Erasing = {
  type: 'erasing';
  pointer: number;
  ids: Set<string>;
  byColor: Map<number, string>;
  last: EraserPoint;
};

type Gesture =
  | { type: 'idle' }
  | { type: 'drawing'; pointer: number; mark: StrokeMark }
  | Erasing
  | ({
      press: SketchPointerSample;
      pointer: number;
      id: string;
      from: Point;
      x: number;
      y: number;
    } & ({ type: 'holding' } | { type: 'moving' }));

/** Keeps committed marks separate from the active gesture and exports in paper coordinates. */
export function mountSketchSurface(
  host: HTMLDivElement,
  options: {
    initial: Sheet;
    paperColor: Ink;
    tool: () => SketchTool;
    color: () => Ink;
    width: () => number;
    eraserDiameter: () => number;
    canDraw: () => boolean;
    onText: (at: Point, existing: TextMark | null) => void;
    onViewport: (view: SketchViewport) => void;
    onSelection: (selected: Mark | null) => void;
    onCommit: (marks: Sheet) => void;
  },
) {
  const size = () => ({
    width: Math.max(1, host.clientWidth),
    height: Math.max(1, host.clientHeight),
  });
  const stage = new Stage({ container: host, ...size() });
  const committed = new Layer();
  const active = new Layer({ listening: false });
  // 两个场景层共用设备比例；高密屏最多使用 2×，避免大窗口同时分配两张过大的画布。
  const pixelRatio = Math.min(2, window.devicePixelRatio);
  committed.getCanvas().setPixelRatio(pixelRatio);
  active.getCanvas().setPixelRatio(pixelRatio);
  stage.add(committed, active);
  stage.content.style.pointerEvents = 'none';
  const background = new Rect({ fill: options.paperColor, listening: false });
  const marks = new Group();
  const preview = new Group();
  committed.add(background);
  committed.add(marks);
  active.add(preview);
  const outline = new Rect({
    visible: false,
    stroke: '#3B82F6',
    strokeWidth: 1.5,
    strokeScaleEnabled: false,
    dash: [5, 4],
    listening: false,
  });
  preview.add(outline);
  type MarkNode = ReturnType<typeof sketchMarkNode>;
  const nodes = new Map<string, { mark: Mark; node: MarkNode }>();
  const inkReveal = createSketchInkReveal(() => committed.drawScene());
  let sheet: Sheet = [];
  let selectedId: string | null = null;
  let lastTextTap: SketchTextTap | null = null;
  let editingTextId: string | null = null;
  let view = fitSketchViewport(size(), options.initial);
  let gesture: Gesture = { type: 'idle' };
  let previewFrame = 0;
  let previewShape: MarkNode | undefined;

  function drawSelection() {
    const selected = selectedId === null ? undefined : nodes.get(selectedId);
    if (!selected) outline.hide();
    else {
      const { x, y, width, height } = selected.node.getClientRect({ relativeTo: marks });
      const gap = (selected.mark.type === 'text' ? SKETCH_TEXT_INSET : 5) / view.scale;
      outline.setAttrs({
        x: x - gap,
        y: y - gap,
        width: width + gap * 2,
        height: height + gap * 2,
      });
      outline.show();
    }
    active.batchDraw();
  }

  function select(id: string | null) {
    if (id !== selectedId) lastTextTap = null;
    selectedId = id;
    drawSelection();
    options.onSelection(id === null ? null : (nodes.get(id)?.mark ?? null));
  }

  function replace(next: Sheet, appearance: 'immediate' | 'reveal-restored' = 'immediate') {
    inkReveal.finish();
    const keep = new Set(next.map(({ id }) => id));
    const restored: MarkNode[] = [];
    for (const [id, { node }] of nodes) {
      if (!keep.has(id)) {
        node.destroy();
        nodes.delete(id);
      } else node.visible(id !== editingTextId);
    }
    for (const mark of next) {
      let entry = nodes.get(mark.id);
      if (entry?.mark !== mark) {
        entry?.node.destroy();
        entry = { mark, node: sketchMarkNode(mark, true) };
        nodes.set(mark.id, entry);
        marks.add(entry.node);
      }
      entry.node.visible(mark.id !== editingTextId);
      entry.node.moveToTop();
    }
    if (appearance === 'reveal-restored') {
      const previousIds = new Set(sheet.map(({ id }) => id));
      for (const [id, { node }] of nodes) {
        if (!previousIds.has(id) && node.visible()) restored.push(node);
      }
      inkReveal.start(restored.map((node) => (opacity) => node.opacity(opacity)));
    }
    sheet = next;
    // 命中画布也要同时刷新，否则下一次擦除会读到上一版笔画。
    committed.draw();
    select(selectedId !== null && nodes.has(selectedId) ? selectedId : null);
  }

  function schedulePreview() {
    if (previewFrame) return;
    previewFrame = requestAnimationFrame(() => {
      previewFrame = 0;
      if (gesture.type !== 'drawing') return;
      const mark = gesture.mark;
      if (mark.type === 'pen' && previewShape instanceof Line)
        previewShape.points(inkOutline(mark, false));
      else {
        previewShape?.destroy();
        previewShape = sketchMarkNode(mark, false);
        preview.add(previewShape);
      }
      active.draw();
    });
  }

  function eraseThrough(point: EraserPoint, erasing: Erasing) {
    const canvas = committed.getHitCanvas();
    visitSketchEraserHits(
      canvas,
      canvas.getContext(),
      erasing.last,
      point,
      options.eraserDiameter(),
      (key) => {
        const id = erasing.byColor.get(key);
        if (id === undefined || erasing.ids.has(id)) return;
        const entry = nodes.get(id);
        if (entry?.node.visible()) {
          erasing.ids.add(id);
          entry.node.hide();
        }
      },
    );
    erasing.last = point;
  }

  function beginTextEdit(point: Point, text: TextMark | null) {
    lastTextTap = null;
    editingTextId = text?.id ?? null;
    select(null);
    if (text) {
      nodes.get(text.id)?.node.hide();
      committed.draw();
    }
    options.onText(point, text);
  }

  function down(event: PointerEvent) {
    if (gesture.type !== 'idle' || !options.canDraw() || !event.isPrimary || event.button !== 0)
      return;
    const point = sketchPoint(view, host.getBoundingClientRect(), event);
    const tool = options.tool();
    if (tool === 'text') {
      const hit = committed.getIntersection(pointOnViewport(view, point));
      const mark = hit ? nodes.get(hit.id())?.mark : undefined;
      beginTextEdit(point, mark?.type === 'text' ? mark : null);
      return;
    }
    if (tool === 'select') {
      const hit = committed.getIntersection(pointOnViewport(view, point));
      select(hit?.id() ?? null);
      if (!hit) return;
      host.setPointerCapture(event.pointerId);
      gesture = {
        type: 'holding',
        press: sketchPointerSample(event),
        pointer: event.pointerId,
        id: hit.id(),
        from: point,
        ...hit.position(),
      };
      return;
    }
    host.setPointerCapture(event.pointerId);
    select(null);
    if (tool === 'eraser') {
      const at = pointOnViewport(view, point);
      const byColor = new Map<number, string>();
      for (const [id, { node }] of nodes)
        byColor.set(Number.parseInt(node.colorKey.slice(1), 16), id);
      gesture = { type: 'erasing', pointer: event.pointerId, ids: new Set(), byColor, last: at };
      eraseThrough(at, gesture);
      if (gesture.ids.size > 0) committed.draw();
      return;
    }
    const base = { id: randomId(), color: options.color(), width: options.width() };
    const mark: StrokeMark =
      tool === 'pen'
        ? {
            ...base,
            type: 'pen',
            points: [point],
            pressure: event.pointerType === 'pen' ? 'real' : 'simulated',
          }
        : { ...base, type: tool, from: point, to: point };
    gesture = { type: 'drawing', pointer: event.pointerId, mark };
    schedulePreview();
  }

  function move(event: PointerEvent) {
    if (gesture.type === 'idle' || gesture.pointer !== event.pointerId) return;
    const bounds = host.getBoundingClientRect();
    if (gesture.type === 'holding') {
      if (!passedSketchDragThreshold(gesture.press, event)) return;
      // 一旦越过拖动阈值，回到原处也不是点击。
      gesture = { ...gesture, type: 'moving' };
      lastTextTap = null;
    }
    if (gesture.type === 'moving') {
      const at = sketchPoint(view, bounds, event);
      nodes.get(gesture.id)?.node.position({
        x: gesture.x + at[0] - gesture.from[0],
        y: gesture.y + at[1] - gesture.from[1],
      });
      drawSelection();
      committed.batchDraw();
      return;
    }
    const samples = event.getCoalescedEvents?.();
    if (gesture.type === 'erasing') {
      const sizeBefore = gesture.ids.size;
      for (const sample of samples?.length ? samples : [event]) {
        eraseThrough(pointOnViewport(view, sketchPoint(view, bounds, sample)), gesture);
      }
      if (gesture.ids.size !== sizeBefore) committed.draw();
      return;
    }
    for (const sample of samples?.length ? samples : [event]) {
      const point = sketchPoint(view, bounds, sample);
      if (gesture.mark.type === 'pen') gesture.mark.points.push(point);
      else gesture.mark.to = point;
    }
    schedulePreview();
  }

  function resetGesture() {
    gesture = { type: 'idle' };
    cancelAnimationFrame(previewFrame);
    previewFrame = 0;
    previewShape?.destroy();
    previewShape = undefined;
    active.draw();
  }

  function finish(event: PointerEvent, commit: boolean) {
    const current = gesture;
    if (current.type === 'idle' || current.pointer !== event.pointerId) return;
    resetGesture();
    if (current.type === 'holding' || current.type === 'moving') {
      const entry = nodes.get(current.id);
      if (!entry) {
        lastTextTap = null;
        return;
      }
      const end = sketchPoint(view, host.getBoundingClientRect(), event);
      const dx = end[0] - current.from[0];
      const dy = end[1] - current.from[1];
      const dragged = current.type === 'moving' || passedSketchDragThreshold(current.press, event);
      entry.node.position({ x: current.x, y: current.y });
      if (commit && dragged && (dx || dy)) {
        lastTextTap = null;
        options.onCommit(
          sheet.map((mark) => (mark.id === current.id ? moveSketchMark(mark, dx, dy) : mark)),
        );
      } else {
        drawSelection();
        committed.draw();
        if (
          commit &&
          options.tool() === 'select' &&
          selectedId === current.id &&
          entry.mark.type === 'text' &&
          !dragged &&
          isSketchTextTap(current.press, event)
        ) {
          const tap = { id: current.id, end: sketchPointerSample(event) };
          if (isSketchTextDoubleTap(lastTextTap, tap)) beginTextEdit(end, entry.mark);
          else lastTextTap = tap;
        } else lastTextTap = null;
      }
      return;
    }
    if (!commit) {
      if (current.type === 'erasing') replace(sheet);
      return;
    }
    if (current.type === 'erasing') {
      const end = sketchPoint(view, host.getBoundingClientRect(), event);
      eraseThrough(pointOnViewport(view, end), current);
      if (current.ids.size > 0) options.onCommit(sheet.filter(({ id }) => !current.ids.has(id)));
      return;
    }
    const mark = current.mark;
    const end = sketchPoint(view, host.getBoundingClientRect(), event);
    if (mark.type === 'pen') {
      const last = mark.points[mark.points.length - 1];
      // pointerup 的压感通常是 0；保留真实的收笔位置，不把抬笔当成一次取样。
      if (last[0] !== end[0] || last[1] !== end[1]) mark.points.push([end[0], end[1], last[2]]);
    } else {
      if (!canCommitShape(mark.type, mark.from, end)) return;
      mark.to = end;
    }
    options.onCommit([...sheet, mark]);
    // 新形状先选中，调节器立即作用于它；画笔仍然可以连续落笔。
    if (mark.type !== 'pen') select(mark.id);
  }

  const listeners = new AbortController();
  const signal = { signal: listeners.signal };
  host.addEventListener('pointerdown', down, signal);
  host.addEventListener('pointermove', move, signal);
  host.addEventListener('pointerup', (event) => finish(event, true), signal);
  host.addEventListener('pointercancel', (event) => finish(event, false), signal);
  host.addEventListener('lostpointercapture', (event) => finish(event, false), signal);
  host.addEventListener('contextmenu', (event) => event.preventDefault(), signal);
  function resize() {
    view = fitSketchViewport(size(), sheet);
    options.onViewport(view);
    const transform = {
      x: -view.x * view.scale,
      y: -view.y * view.scale,
      scaleX: view.scale,
      scaleY: view.scale,
    };
    marks.setAttrs(transform);
    preview.setAttrs(transform);
    const { width, height } = view;
    background.size({ width, height });
    stage.size({ width, height });
    committed.draw();
    drawSelection();
    active.draw();
  }

  function fitCommittedText(mark: TextMark) {
    const entry = nodes.get(mark.id);
    if (!entry) return;
    const { x, y, width, height } = entry.node.getClientRect({ relativeTo: marks });
    const { x: left, y: top } = pointOnViewport(view, [x, y, 0]);
    if (
      left < 0 ||
      top < 0 ||
      left + width * view.scale > view.width ||
      top + height * view.scale > view.height
    )
      resize();
  }
  const observer = new ResizeObserver(resize);
  replace(options.initial);
  observer.observe(host);
  resize();

  return {
    replace,
    setPaperColor(color: Ink) {
      if (background.fill() === color) return;
      background.fill(color);
      committed.drawScene();
    },
    paperCanvas: committed.getCanvas()._canvas,
    get hasActiveGesture() {
      return gesture.type !== 'idle';
    },
    discardGesture() {
      if (gesture.type === 'idle') return;
      const { pointer } = gesture;
      resetGesture();
      lastTextTap = null;
      if (host.hasPointerCapture(pointer)) host.releasePointerCapture(pointer);
    },
    clearSelection() {
      select(null);
    },
    previewSelection(mark: Mark) {
      if (selectedId !== mark.id) return;
      const previous = nodes.get(mark.id);
      if (!previous) return;
      const zIndex = previous.node.zIndex();
      const node = sketchMarkNode(mark, true);
      previous.node.destroy();
      marks.add(node);
      node.zIndex(zIndex);
      nodes.set(mark.id, { mark, node });
      committed.draw();
      drawSelection();
    },
    commitSelection(mark: Mark) {
      if (selectedId !== mark.id) return;
      options.onCommit(sheet.map((item) => (item.id === mark.id ? mark : item)));
      if (mark.type === 'text') fitCommittedText(mark);
    },
    cancelSelectionPreview() {
      replace(sheet);
    },
    deleteSelection() {
      if (selectedId !== null) options.onCommit(sheet.filter(({ id }) => id !== selectedId));
    },
    cancelText() {
      const id = editingTextId;
      editingTextId = null;
      replace(sheet);
      if (id !== null) select(id);
    },
    saveText(text: TextMark) {
      const id = editingTextId;
      editingTextId = null;
      if (!text.text.trim()) {
        if (id !== null) options.onCommit(sheet.filter((mark) => mark.id !== id));
        return;
      }
      options.onCommit(
        id === null ? [...sheet, text] : sheet.map((mark) => (mark.id === id ? text : mark)),
      );
      fitCommittedText(text);
      select(text.id);
    },
    png() {
      // 只导出已确认的笔画；进行中的描画和擦除留在预览。
      replace(sheet);
      return committed.toDataURL({
        width: view.width,
        height: view.height,
        pixelRatio,
        mimeType: 'image/png',
      });
    },
    destroy() {
      listeners.abort();
      observer.disconnect();
      inkReveal.finish();
      cancelAnimationFrame(previewFrame);
      stage.destroy();
    },
  };
}
