import { parseFragment, type DefaultTreeAdapterTypes } from 'parse5';

export type ArticlePart = { type: 'text'; text: string } | { type: 'entry'; term: string; label: string };
type Child = DefaultTreeAdapterTypes.ChildNode;
const ignored = new Set(['script', 'style', 'iframe', 'object', 'template', 'svg', 'math']);
const breaks = new Set(['br', 'dd', 'div', 'dt', 'h1', 'h2', 'h3', 'li', 'p', 'section', 'td', 'tr']);

function termFromLink(href: string | undefined): string | null {
  if (!href?.startsWith('entry://')) return null;
  try {
    return decodeURIComponent(href.slice('entry://'.length)).trim() || null;
  } catch {
    return null;
  }
}

/** 把词典标记转成文字和词条意图，不创建真实 HTML 元素。 */
export function articleParts(markup: string): ArticlePart[] {
  const parts: ArticlePart[] = [];
  function append(text: string) {
    const last = parts.at(-1);
    if (last?.type === 'text') last.text += text;
    else parts.push({ type: 'text', text });
  }
  function visit(nodes: readonly Child[]) {
    for (const node of nodes) {
      if ('value' in node) append(node.value);
      if (!('tagName' in node) || ignored.has(node.tagName)) continue;
      const { tagName, attrs, childNodes } = node;
      if (tagName === 'a') {
        const term = termFromLink(attrs.find(({ name }) => name === 'href')?.value);
        if (term) {
          const label = childNodes
            .flatMap((child) => 'value' in child ? [child.value] : [])
            .join('').trim();
          parts.push({ type: 'entry', term, label: label || term });
          continue;
        }
      }
      visit(childNodes);
      if (breaks.has(tagName)) append('\n');
    }
  }
  visit(parseFragment(markup).childNodes);
  return parts;
}
