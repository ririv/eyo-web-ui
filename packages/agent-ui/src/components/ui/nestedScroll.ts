/** A single scroll range shared by the page and its pinned reading areas. */
export const NESTED_SCROLL_SELECTOR = '[data-nested-scroll]';

function limit(element: HTMLElement) {
  return Math.max(0, element.scrollHeight - element.clientHeight);
}

// 定位跳转或流式贴底可能让屏外的框停在另一端。按阅读方向从头或尾进入，
// 已经露出来的框则保留读者看到的位置。滑块和手势必须使用同一份进度。
function readingProgress(element: HTMLElement, max: number, rect: DOMRect, outer: DOMRect) {
  if (rect.top >= outer.bottom) return 0;
  if (rect.bottom <= outer.top) return max;
  return Math.min(max, Math.max(0, element.scrollTop));
}

function readAreas(container: HTMLElement, selector: string) {
  const elements = container.querySelectorAll<HTMLElement>(selector);
  if (!elements.length) return [];
  const outer = container.getBoundingClientRect();
  const padding = parseFloat(getComputedStyle(container).paddingTop) || 0;
  const page = container.scrollTop;
  const maxPage = limit(container);
  return Array.from(elements, (element) => {
    const rect = element.getBoundingClientRect();
    const margin = parseFloat(getComputedStyle(element).scrollMarginTop) || 0;
    const pin = page + rect.top - outer.top - padding - margin;
    const max = limit(element);
    return {
      element,
      pin: Math.min(maxPage, Math.max(0, pin)),
      distance: Math.max(rect.top - outer.bottom, outer.top - rect.bottom),
      progress: readingProgress(element, max, rect, outer),
      max,
    };
  }).filter((area) => area.max > 1);
}

export function readNestedScroll(container: HTMLElement, selector: string) {
  let offset = container.scrollTop;
  let size = container.scrollHeight;
  const areas = container.querySelectorAll<HTMLElement>(selector);
  if (!areas.length) return { offset, size };
  const outer = container.getBoundingClientRect();
  for (const area of areas) {
    const extra = limit(area);
    if (extra <= 1) continue;
    offset += readingProgress(area, extra, area.getBoundingClientRect(), outer);
    size += extra;
  }
  return { offset, size };
}

/** Returns the signed distance consumed across the page and all nested areas. */
export function scrollNestedBy(container: HTMLElement, selector: string, delta: number) {
  if (!delta) return 0;
  const forward = delta > 0;
  const areas = readAreas(container, selector);
  if (!forward) areas.reverse();

  // 先读布局，再按阅读顺序分配位移。框高始终不变，内层到头的同一帧就能继续滚正文。
  const start = container.scrollTop;
  const maxPage = limit(container);
  let page = start;
  let remaining = delta;
  for (const { element, pin, distance, progress, max } of areas) {
    const available = forward ? max - progress : -progress;
    if (forward ? available <= 0 : available >= 0) continue;

    const toPin = Math.abs(pin - page) <= 0.5 ? 0 : pin - page;
    // 直接定位或布局变化后可能已越过停靠点，不把页面拉回去。
    if (forward ? toPin < 0 && distance >= 0 : toPin > 0) continue;
    if (forward ? toPin >= remaining : toPin <= remaining) {
      // 尚未越过停靠点，但框可能已进入视口。只计算正文累计位移，扣除前面各框消费的部分。
      const pageTravel = Math.abs(page - start + remaining);
      if (distance >= 0 && pageTravel >= distance && element.scrollTop !== progress) {
        element.scrollTop = progress;
      }
      break;
    }
    if (forward ? toPin > 0 : toPin < 0) {
      page = pin;
      remaining -= toPin;
    }
    const step = forward ? Math.min(remaining, available) : Math.max(remaining, available);
    element.scrollTop = progress + step;
    remaining -= step;
    if (!remaining) break;
  }
  const end = Math.min(maxPage, Math.max(0, page + remaining));
  if (end !== start) container.scrollTop = end;
  return delta - remaining + (end - page);
}

/** Only overflowing reading areas carry the nested scroll marker. */
export function hasNestedScroll(container: HTMLElement, selector: string) {
  return container.querySelector(selector) !== null;
}
