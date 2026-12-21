import { SvelteMap } from 'svelte/reactivity';
import type { LayoutMode } from '$lib/viewport/layoutMode';

export const CONVERSATION_REFERENCE_DRAG_CONTEXT = Symbol('conversation-reference-drag');

export type ConversationReference = { threadId: string; title: string };
export type ReferenceGuidePoint = { x: number; y: number };
type Guide = {
  from: ReferenceGuidePoint;
  to: ReferenceGuidePoint;
  entry: 'left' | 'top';
  element: HTMLElement;
};
const GUIDE_GAP = 6;
export type ActiveConversationReferenceDrag = {
  type: 'dragging';
  reference: ConversationReference;
  point: ReferenceGuidePoint;
  target: HTMLElement | null;
  guide: Guide | null;
};
type GuidePreview = { type: 'preview'; id: number; guide: Guide };
export type ActiveConversationReferenceGuide = ActiveConversationReferenceDrag | GuidePreview;
type DragState = { type: 'idle' } | ActiveConversationReferenceGuide;
type InsertReference = (reference: ConversationReference) => void;

/** Shares one gesture between sidebar rows and the mounted chat composers. */
export function createConversationReferenceDrag() {
  const targets = new SvelteMap<HTMLElement, InsertReference>();
  let state = $state<DragState>({ type: 'idle' });
  let previewId = 0;

  function targetAt({ x, y }: ReferenceGuidePoint) {
    for (const element of targets.keys()) {
      if (!element.isConnected) continue;
      const hit = element.ownerDocument.elementFromPoint(x, y);
      if (element.contains(hit)) return element;
    }
    return null;
  }

  function guideFor(sidebar: DOMRectReadOnly, layout: LayoutMode): Guide | null {
    if (targets.size !== 1) return null;
    for (const element of targets.keys()) {
      if (!element.isConnected) return null;
      const composer = element.getBoundingClientRect();
      if (composer.width <= 0 || composer.height <= 0) return null;
      const edgeFraction = layout === 'split' ? 1 / 2 : 2 / 3;
      const startRise = layout === 'split' ? 160 : 128;
      const from = {
        x: sidebar.right + GUIDE_GAP,
        y: Math.max(sidebar.top + 12, Math.min(sidebar.bottom - 12, composer.top - startRise)),
      };
      if (composer.left - sidebar.right >= GUIDE_GAP * 2 + 10) {
        return {
          from,
          to: { x: composer.left - GUIDE_GAP, y: composer.top + composer.height * edgeFraction },
          entry: 'left',
          element,
        };
      }
      // 有重叠时从输入栏上边缘接入，只连接露出的部分。
      const x = Math.min(
        composer.right - 12,
        Math.max(composer.left + composer.width * edgeFraction, from.x + 16),
      );
      if (x <= from.x) return null;
      return {
        from,
        to: { x, y: composer.top - GUIDE_GAP },
        entry: 'top',
        element,
      };
    }
    return null;
  }

  return {
    get state() {
      return state;
    },
    get available() {
      return targets.size > 0;
    },
    register(element: HTMLElement, insert: InsertReference) {
      targets.set(element, insert);
      return () => {
        targets.delete(element);
        if (state.type === 'preview' && state.guide.element === element) state = { type: 'idle' };
        if (state.type === 'dragging' && state.guide?.element === element) state.guide = null;
      };
    },
    preview(sidebar: DOMRectReadOnly, layout: LayoutMode) {
      if (state.type === 'dragging') return;
      const guide = guideFor(sidebar, layout);
      if (guide) state = { type: 'preview', id: ++previewId, guide };
    },
    finishPreview(id: number) {
      if (state.type === 'preview' && state.id === id) state = { type: 'idle' };
    },
    cancelPreview() {
      if (state.type === 'preview') state = { type: 'idle' };
    },
    start(
      reference: ConversationReference,
      { x, y }: ReferenceGuidePoint,
      sidebar: DOMRectReadOnly,
      layout: LayoutMode,
    ) {
      if (!targets.size) return;
      const point = { x, y };
      state = {
        type: 'dragging',
        reference,
        point,
        target: targetAt(point),
        guide: guideFor(sidebar, layout),
      };
    },
    move({ x, y }: ReferenceGuidePoint) {
      if (state.type !== 'dragging') return;
      const point = { x, y };
      state.point = point;
      state.target = targetAt(point);
    },
    drop(point: ReferenceGuidePoint) {
      if (state.type !== 'dragging') return false;
      const { reference } = state;
      state = { type: 'idle' };
      const target = targetAt(point);
      const insert = target && targets.get(target);
      if (!insert) return false;
      insert(reference);
      return true;
    },
    cancel() {
      state = { type: 'idle' };
    },
  };
}

export type ConversationReferenceDrag = ReturnType<typeof createConversationReferenceDrag>;
