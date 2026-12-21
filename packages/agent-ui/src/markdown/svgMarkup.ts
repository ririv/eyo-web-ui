const SVG_NS = 'http://www.w3.org/2000/svg';

const ALLOWED_ELEMENTS = new Set([
  'svg', 'g', 'defs', 'symbol', 'use', 'title', 'desc', 'style',
  'path', 'rect', 'circle', 'ellipse', 'line', 'polyline', 'polygon',
  'text', 'tspan', 'textPath',
  'linearGradient', 'radialGradient', 'stop', 'pattern', 'clipPath', 'mask', 'marker',
  'animate', 'animateTransform', 'animateMotion', 'mpath',
  'filter', 'feBlend', 'feColorMatrix', 'feComponentTransfer', 'feComposite', 'feConvolveMatrix',
  'feDiffuseLighting', 'feDisplacementMap', 'feDistantLight', 'feDropShadow', 'feFlood',
  'feFuncA', 'feFuncB', 'feFuncG', 'feFuncR', 'feGaussianBlur', 'feMerge', 'feMergeNode',
  'feMorphology', 'feOffset', 'fePointLight', 'feSpecularLighting', 'feSpotLight', 'feTile',
  'feTurbulence',
]);

// 只允许引用同一张图里的定义，避免正文图形发起外部请求或执行脚本。
const UNSAFE_VALUE = /javascript:|data:|@import|url\(\s*['"]?\s*(?!#)/i;

function isSafeAttribute(attr: Attr): boolean {
  const name = attr.name.toLowerCase();
  if (name.startsWith('on')) return false;
  if (name === 'href' || name === 'xlink:href') return attr.value.trim().startsWith('#');
  // 动画不能改写链接目标。
  if (name === 'attributename' && /href$/i.test(attr.value.trim())) return false;
  return !UNSAFE_VALUE.test(attr.value);
}

function sanitize(element: Element) {
  for (const child of [...element.children]) {
    if (child.namespaceURI !== SVG_NS || !ALLOWED_ELEMENTS.has(child.localName)) {
      child.remove();
      continue;
    }
    if (child.localName === 'style' && UNSAFE_VALUE.test(child.textContent ?? '')) {
      child.remove();
      continue;
    }
    sanitize(child);
  }
  for (const attr of [...element.attributes]) {
    if (!isSafeAttribute(attr)) element.removeAttribute(attr.name);
  }
}

/**
 * 把正文中的 SVG 源码转换为可插入的安全节点。
 * 流式输入只取到最后一个完整标签，由 HTML 解析器自动闭合尚未结束的元素。
 */
export function parseSvgMarkup(source: string, streaming: boolean): SVGSVGElement | null {
  const start = source.search(/<svg[\s>]/i);
  if (start < 0) return null;
  let markup = source.slice(start);
  if (streaming) {
    const end = markup.lastIndexOf('>');
    if (end < 0) return null;
    markup = markup.slice(0, end + 1);
  }
  // template 内容是惰性的：解析时不会执行脚本或加载资源。
  const template = document.createElement('template');
  template.innerHTML = markup;
  const svg = template.content.firstElementChild;
  if (!svg || svg.namespaceURI !== SVG_NS || svg.localName !== 'svg') return null;
  sanitize(svg);
  return svg as SVGSVGElement;
}

const DRAWABLE_ELEMENTS = new Set([
  'g', 'use', 'path', 'rect', 'circle', 'ellipse', 'line', 'polyline', 'polygon', 'text',
]);
// 这些容器里的元素只是定义，不直接出现在画面上。
const DEFINITION_ELEMENTS = new Set([
  'defs', 'symbol', 'linearGradient', 'radialGradient', 'pattern', 'clipPath', 'mask', 'marker', 'filter',
]);

function collectDrawable(node: Node, inserted: Element[]) {
  if (!(node instanceof Element) || DEFINITION_ELEMENTS.has(node.localName)) return;
  if (DRAWABLE_ELEMENTS.has(node.localName)) {
    inserted.push(node);
    return;
  }
  for (const child of node.children) collectDrawable(child, inserted);
}

function syncNode(current: Node, next: Node, inserted: Element[]) {
  if (current instanceof Element && next instanceof Element) {
    for (const attr of [...current.attributes]) {
      if (!next.hasAttribute(attr.name)) current.removeAttribute(attr.name);
    }
    for (const attr of next.attributes) {
      if (current.getAttribute(attr.name) !== attr.value) current.setAttribute(attr.name, attr.value);
    }
  } else if (current.nodeValue !== next.nodeValue) {
    current.nodeValue = next.nodeValue;
  }
  const nextChildren = [...next.childNodes];
  nextChildren.forEach((nextChild, index) => {
    const currentChild = current.childNodes[index];
    if (currentChild && currentChild.nodeName === nextChild.nodeName) {
      syncNode(currentChild, nextChild, inserted);
      return;
    }
    if (currentChild) current.replaceChild(nextChild, currentChild);
    else current.appendChild(nextChild);
    if (!(current instanceof Element && DEFINITION_ELEMENTS.has(current.localName))) {
      collectDrawable(nextChild, inserted);
    }
  });
  while (current.childNodes.length > nextChildren.length) current.lastChild?.remove();
}

/**
 * 流式内容只会在末尾增长：把新一帧合并进已挂载的图形，已画出的元素保持原节点。
 * 返回新出现的可见图元，供调用方做入场过渡。
 */
export function mergeSvgFrame(current: SVGSVGElement, next: SVGSVGElement): Element[] {
  const inserted: Element[] = [];
  syncNode(current, next, inserted);
  return inserted;
}

export type HtmlElementNode = {
  type: 'htmlElement';
  tagName: string;
  attrs: Record<string, string>;
  children: unknown[];
  data?: { rawHtml?: string };
};

export function isSvgElementNode(node: unknown): node is HtmlElementNode {
  const candidate = node as Partial<HtmlElementNode> | null;
  return candidate?.type === 'htmlElement' && candidate.tagName?.toLowerCase() === 'svg';
}

/**
 * 段落内的 SVG 只有解析后的节点树；文本保持源码转义，由 parseSvgMarkup 统一净化。
 */
export function serializeSvgNode(node: unknown): string {
  const value = node as { type?: string; value?: unknown; tagName?: string; attrs?: Record<string, string>; children?: unknown[] };
  if (value.type === 'text') return typeof value.value === 'string' ? value.value : '';
  if (value.type !== 'htmlElement' || !value.tagName) return '';
  const attrs = Object.entries(value.attrs ?? {})
    .map(([name, attr]) => ` ${name}="${attr.replaceAll('"', '&quot;')}"`)
    .join('');
  const children = (value.children ?? []).map(serializeSvgNode).join('');
  return `<${value.tagName}${attrs}>${children}</${value.tagName}>`;
}
