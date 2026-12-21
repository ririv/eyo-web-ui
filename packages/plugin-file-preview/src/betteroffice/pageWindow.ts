import type { CanvasSize } from './previewSession';
import type { ZoomPoint } from './viewportZoom';

const DOCUMENT_PADDING = 12;
const PAGE_DIVIDER = 1;
const PREFETCH = 2;

export type PageSlot = CanvasSize & { index: number; top: number; scale: number };

export function pageLayout(sizes: readonly CanvasSize[], viewportWidth: number, zoom: number) {
  let top = DOCUMENT_PADDING;
  let width = viewportWidth;
  const pages: PageSlot[] = sizes.map((size, index) => {
    const scale = Math.min(1, viewportWidth / size.width) * zoom;
    const page = { index, top, scale, width: size.width * scale, height: size.height * scale };
    top += page.height + (index < sizes.length - 1 ? PAGE_DIVIDER : 0);
    width = Math.max(width, page.width);
    return page;
  });
  return { pages, width, height: top + DOCUMENT_PADDING };
}

/** Find a page from fixed slot geometry without laying out all DOM nodes. */
export function pageAt(pages: readonly PageSlot[], y: number): number {
  let lo = 0;
  let hi = pages.length;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    const page = pages[mid]!;
    if (page.top + page.height <= y) lo = mid + 1;
    else hi = mid;
  }
  return Math.min(lo, pages.length - 1);
}

export function pageZoomScroll(
  before: ReturnType<typeof pageLayout>,
  after: ReturnType<typeof pageLayout>,
  scroll: ZoomPoint,
  from: ZoomPoint,
  to: ZoomPoint,
): ZoomPoint {
  const point = { x: scroll.x + from.x, y: scroll.y + from.y };
  const index = pageAt(before.pages, point.y);
  const oldPage = before.pages[index];
  const page = after.pages[index];
  if (!oldPage || !page || oldPage.scale === 0) return scroll;
  const factor = page.scale / oldPage.scale;
  const oldLeft = (before.width - oldPage.width) / 2;
  const left = (after.width - page.width) / 2;
  return {
    x: left + (point.x - oldLeft) * factor - to.x,
    y: page.top + (point.y - oldPage.top) * factor - to.y,
  };
}

export function pageWindow(pages: readonly PageSlot[], first: number, last: number) {
  if (first < 0 || last < first) return { slots: [], priority: [] };
  const from = Math.max(0, first - PREFETCH);
  const to = Math.min(pages.length, last + PREFETCH + 1);
  const slots = pages.slice(from, to);
  const priority = pages.slice(first, last + 1);
  // 可见页优先；相邻的下一页、上一页优先于隔一页的预绘。
  for (let distance = 1; distance <= PREFETCH; distance++) {
    const next = pages[last + distance];
    const previous = pages[first - distance];
    if (next) priority.push(next);
    if (previous) priority.push(previous);
  }
  return { slots, priority };
}
