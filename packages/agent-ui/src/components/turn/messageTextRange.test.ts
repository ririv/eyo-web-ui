// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';
import { messageCopyText, messageQuoteText, messageWordRangeAt, rangeEdge, stepTextPoint, textPointAt } from './messageTextRange.js';

afterEach(() => {
  vi.restoreAllMocks();
  document.body.replaceChildren();
});

it('选区碰到行内公式时复制和引用完整 LaTeX，不读取 KaTeX 的排版字符', () => {
  const paragraph = document.createElement('p');
  paragraph.innerHTML = '前 <span data-message-formula="$x^2$"><span>x</span><sup>2</sup></span> 后';
  document.body.append(paragraph);
  const math = paragraph.querySelector('span')!;
  const range = document.createRange();
  range.setStart(math.querySelector('sup')!.firstChild!, 0);
  range.setEnd(paragraph.lastChild!, 2);
  expect(messageQuoteText(range)).toBe('$x^2$ 后');
  expect(messageCopyText(range)).toBe('$x^2$ 后');
});

it('整行公式长按整块选中，拖动和键盘不会进入公式内部', () => {
  const message = document.createElement('div');
  message.innerHTML = '<p>前文</p><div data-message-formula-block><span>简化结果</span></div><p>后文</p>';
  document.body.append(message);
  const formula = message.children[1];
  formula.setAttribute('data-message-formula', '$$\n\\frac{a}{b}\n$$');
  const box = new DOMRect(25, 30, 100, 25);
  vi.spyOn(formula, 'getClientRects').mockReturnValue([box] as unknown as DOMRectList);
  vi.spyOn(formula, 'getBoundingClientRect').mockReturnValue(box);
  const range = messageWordRangeAt(message, 50, 42)!;
  expect(rangeEdge(range, 'start')).toEqual({ node: message, offset: 1 });
  expect(rangeEdge(range, 'end')).toEqual({ node: message, offset: 2 });
  expect(textPointAt(message, 50, 42)).toEqual(rangeEdge(range, 'start'));
  expect(textPointAt(message, 110, 42)).toEqual(rangeEdge(range, 'end'));
  expect(stepTextPoint(message, rangeEdge(range, 'start'), 1)).toEqual(rangeEdge(range, 'end'));
  expect(stepTextPoint(message, rangeEdge(range, 'end'), -1)).toEqual(rangeEdge(range, 'start'));
  const all = document.createRange();
  all.selectNodeContents(message);
  expect(messageQuoteText(all)).toBe('前文\n\n$$\n\\frac{a}{b}\n$$\n\n后文');
});

it('WebKit 不提供 caretPositionFromPoint 时，仍能命中禁止原生选区的正文', () => {
  const paragraph = document.createElement('p');
  paragraph.style.userSelect = 'none';
  const node = paragraph.appendChild(document.createTextNode('hello world'));
  document.body.append(paragraph);
  const layoutRect = (range: Range) => new DOMRect(range.startOffset * 10, 20, (range.endOffset - range.startOffset) * 10, 16);
  // jsdom 不排版，用实测坐标的等价几何描述文本行。
  vi.spyOn(paragraph, 'getClientRects').mockReturnValue([new DOMRect(0, 20, 110, 16)] as unknown as DOMRectList);
  Object.defineProperty(Range.prototype, 'getClientRects', { configurable: true, value: function (this: Range) { return [layoutRect(this)]; } });
  Object.defineProperty(Range.prototype, 'getBoundingClientRect', { configurable: true, value: function (this: Range) { return layoutRect(this); } });
  try {
    expect(textPointAt(paragraph, 76, 28)).toEqual({ node, offset: 8 });
    expect(messageWordRangeAt(paragraph, 76, 28)?.toString()).toBe('world');
    expect(messageWordRangeAt(paragraph, 76, 50)).toBeNull();
  } finally {
    Reflect.deleteProperty(Range.prototype, 'getClientRects');
    Reflect.deleteProperty(Range.prototype, 'getBoundingClientRect');
  }
});
