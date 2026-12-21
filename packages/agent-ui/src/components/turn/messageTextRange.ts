export type SelectionEdge = 'start' | 'end';
export type TextPoint = Readonly<{ node: Node; offset: number }>;
const FORMULA = '[data-message-formula]';
const NON_CONTENT = 'button, copy-button, input, textarea, [role="button"]';

const graphemes = new Intl.Segmenter(undefined, { granularity: 'grapheme' });
const words = new Intl.Segmenter(undefined, { granularity: 'word' });

function contentUnits(container: HTMLElement) {
  const walker = container.ownerDocument.createTreeWalker(container, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT, {
    acceptNode(node) {
      if (node instanceof Element) {
        if (node.matches(NON_CONTENT)) return NodeFilter.FILTER_REJECT;
        if (node.matches(FORMULA) && !node.parentElement?.closest(FORMULA) && node.getClientRects().length) {
          return NodeFilter.FILTER_ACCEPT;
        }
        return NodeFilter.FILTER_SKIP;
      }
      if (!(node instanceof Text) || !node.length || node.parentElement?.closest(FORMULA) ||
        !node.parentElement?.getClientRects().length) return NodeFilter.FILTER_REJECT;
      return NodeFilter.FILTER_ACCEPT;
    },
  });
  const nodes: (Text | Element)[] = [];
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    if (node instanceof Text || node instanceof Element) nodes.push(node);
  }
  return nodes;
}

function unitEdge(unit: Text | Element, edge: SelectionEdge, trim = false): TextPoint {
  if (unit instanceof Text) {
    if (!trim) return { node: unit, offset: edge === 'start' ? 0 : unit.length };
    return { node: unit, offset: edge === 'start' ? unit.length - unit.data.trimStart().length : unit.data.trimEnd().length };
  }
  const range = unit.ownerDocument.createRange();
  range.selectNode(unit);
  return rangeEdge(range, edge);
}

export function fullMessageTextRange(container: HTMLElement): Range | null {
  const nodes = contentUnits(container);
  const hasText = (node: Text | Element) => node instanceof Element || node.data.trim();
  const start = nodes.find(hasText);
  const end = nodes.findLast(hasText);
  if (!start || !end) return null;
  const range = container.ownerDocument.createRange();
  const first = unitEdge(start, 'start', true);
  const last = unitEdge(end, 'end', true);
  range.setStart(first.node, first.offset);
  range.setEnd(last.node, last.offset);
  return range;
}

export function rangeEdge(range: Range, edge: SelectionEdge): TextPoint {
  return edge === 'start'
    ? { node: range.startContainer, offset: range.startOffset }
    : { node: range.endContainer, offset: range.endOffset };
}

function enclosingFormula(node: Node) {
  return (node instanceof Element ? node : node.parentElement)?.closest(FORMULA);
}

/** Adjusts a partial DOM selection of a rendered formula to include the whole formula. */
export function atomicMessageRange(range: Range): Range {
  if (range.collapsed) return range;
  const start = enclosingFormula(range.startContainer);
  const end = enclosingFormula(range.endContainer);
  if (!start && !end) return range;
  const widened = range.cloneRange();
  if (start) widened.setStartBefore(start);
  if (end) widened.setEndAfter(end);
  return widened;
}

export function moveRangeEdge(range: Range, edge: SelectionEdge, point: TextPoint): Range {
  const candidate = range.cloneRange();
  if (edge === 'start') candidate.setStart(point.node, point.offset);
  else candidate.setEnd(point.node, point.offset);
  return candidate.collapsed || !candidate.toString().trim() ? range : atomicMessageRange(candidate);
}

function formulaAt(container: HTMLElement, x: number, y: number) {
  const hit = container.ownerDocument.elementFromPoint?.(x, y)?.closest(FORMULA);
  if (hit && container.contains(hit)) return hit;
  return Array.from(container.querySelectorAll(FORMULA)).find((candidate) =>
    Array.from(candidate.getClientRects()).some((rect) => containsPoint(rect, x, y)));
}

function formulaEdgeAt(formula: Element, x: number) {
  const box = formula.getBoundingClientRect();
  return unitEdge(formula, x < box.left + box.width / 2 ? 'start' : 'end');
}

export function textPointAt(container: HTMLElement, x: number, y: number): TextPoint | null {
  const formula = formulaAt(container, x, y);
  if (formula) return formulaEdgeAt(formula, x);
  const doc = container.ownerDocument;
  if (typeof doc.caretPositionFromPoint !== 'function') {
    // 早期 WebKit 的 caretRangeFromPoint 无法命中 user-select: none 的正文。
    // 直接用排版后的字形区域定位，不临时恢复系统选区，也不改变正文结构。
    const range = doc.createRange();
    for (const node of contentUnits(container)) {
      if (!(node instanceof Text)) continue;
      range.selectNodeContents(node);
      if (![...range.getClientRects()].some((rect) => containsPoint(rect, x, y))) continue;
      for (const { index, segment } of graphemes.segment(node.data)) {
        const end = index + segment.length;
        range.setStart(node, index);
        range.setEnd(node, end);
        if (![...range.getClientRects()].some((rect) => containsPoint(rect, x, y))) continue;
        range.collapse(true);
        const from = Math.abs(x - range.getBoundingClientRect().x);
        range.setStart(node, end);
        const to = Math.abs(x - range.getBoundingClientRect().x);
        return { node, offset: from <= to ? index : end };
      }
    }
    return null;
  }
  const caret = doc.caretPositionFromPoint(x, y);
  if (!caret || caret.offsetNode.nodeType !== Node.TEXT_NODE || !container.contains(caret.offsetNode)) {
    return null;
  }
  const math = enclosingFormula(caret.offsetNode);
  return math ? formulaEdgeAt(math, x) : { node: caret.offsetNode, offset: caret.offset };
}

function containsPoint(rect: DOMRectReadOnly, x: number, y: number): boolean {
  return rect.width > 0 && x >= rect.left && x <= rect.right && y >= rect.top && y <= rect.bottom;
}

export function messageWordRangeAt(container: HTMLElement, x: number, y: number): Range | null {
  const formula = formulaAt(container, x, y);
  if (formula) {
    const range = container.ownerDocument.createRange();
    range.selectNode(formula);
    return range;
  }
  const point = textPointAt(container, x, y);
  if (!point || !(point.node instanceof Text)) return null;
  const { node, offset } = point;
  const segments = words.segment(node.data);
  const range = container.ownerDocument.createRange();
  // 命中的是最近的字符边界，实际按住的字可能在该边界的任一侧。
  for (const index of [offset, offset - 1]) {
    const segment = segments.containing(index);
    if (!segment?.segment.trim()) continue;
    range.setStart(node, segment.index);
    range.setEnd(node, segment.index + segment.segment.length);
    if (Array.from(range.getClientRects()).some((rect) => containsPoint(rect, x, y))) return range;
  }
  return null;
}

export function messageQuoteText(range: Range): string {
  const blocks = new Set(['P', 'DIV', 'LI', 'BLOCKQUOTE', 'PRE', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'TR']);
  let text = '';
  function breakLine() {
    if (text && !text.endsWith('\n')) text += '\n';
  }
  function append(node: Node) {
    if (node instanceof Text) {
      text += node.data;
      return;
    }
    if (node instanceof Element) {
      if (node.matches(NON_CONTENT)) return;
      const math = node.getAttribute('data-message-formula');
      if (math !== null) {
        if (node.hasAttribute('data-message-formula-block')) {
          text = text.trimEnd() + (text.trimEnd() ? '\n\n' : '') + math + '\n\n';
        } else {
          text += math;
        }
        return;
      }
      if (node.tagName === 'BR') {
        text += '\n';
        return;
      }
      if (blocks.has(node.tagName)) breakLine();
    }
    node.childNodes.forEach(append);
    if (node instanceof Element && blocks.has(node.tagName)) breakLine();
  }
  append(atomicMessageRange(range).cloneContents());
  return text.trim();
}

export function stepTextPoint(
  container: HTMLElement,
  point: TextPoint,
  step: -1 | 1,
): TextPoint | null {
  if (point.node instanceof Text && !enclosingFormula(point.node)) {
    const offsets = [...graphemes.segment(point.node.data)].map(({ index }) => index);
    offsets.push(point.node.length);
    const offset = step === -1
      ? offsets.findLast((offset) => offset < point.offset)
      : offsets.find((offset) => offset > point.offset);
    if (offset !== undefined) return { node: point.node, offset };
  }
  const document = container.ownerDocument;
  const boundary = document.createRange();
  boundary.setStart(point.node, point.offset);
  boundary.collapse(true);
  const nodes = contentUnits(container);
  if (step === -1) nodes.reverse();
  for (const node of nodes) {
    const edges = step === -1 ? ['end', 'start'] as const : ['start', 'end'] as const;
    for (const edge of edges) {
      const next = unitEdge(node, edge);
      if (boundary.comparePoint(next.node, next.offset) === step) return next;
    }
  }
  return null;
}

export function caretBox(range: Range, edge: SelectionEdge) {
  const point = rangeEdge(range, edge);
  const neighbor = point.node.childNodes[point.offset - (edge === 'end' ? 1 : 0)];
  if (neighbor instanceof Element && neighbor.matches(FORMULA)) {
    const bounds = neighbor.getBoundingClientRect();
    return new DOMRect(edge === 'start' ? bounds.left : bounds.right, bounds.top, 0, bounds.height);
  }
  const caret = range.cloneRange();
  caret.collapse(edge === 'start');
  return caret.getBoundingClientRect();
}

export function messageCopyText(range: Range): string {
  const current = atomicMessageRange(range);
  return current.cloneContents().querySelector(FORMULA) ? messageQuoteText(current) : range.toString();
}

export function selectionToolbarBounds(range: Range, win: Window): DOMRect | null {
  const rect = range.getBoundingClientRect();
  const left = Math.max(0, rect.left);
  const top = Math.max(0, rect.top);
  const right = Math.min(win.innerWidth, rect.right);
  const bottom = Math.min(win.visualViewport?.height ?? win.innerHeight, rect.bottom);
  if (left >= right || top >= bottom) return null;
  return new DOMRect(left, top, right - left, bottom - top);
}
