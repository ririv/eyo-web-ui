import type { MarkdownBlock } from '@ririv/agent-ui/markdown/stream';

export type FloatingReplyStyle = 'bold' | 'italic' | 'code';
export type FloatingReplyRun = { text: string; styles: readonly FloatingReplyStyle[] };
type CaptionSegment = { phase: 'streaming' | 'complete'; runs: FloatingReplyRun[] };

type CaptionNode = MarkdownBlock['node'];

const MAX_CAPTION_CHARS = 512;
// Incremark 将尚未识别为内联节点的标记留在文本里；等它闭合，避免提前播出原始标记。
const uncertainInline = /!\[|!$|[*_`[<|]|~~/u;
const styleOrder: readonly FloatingReplyStyle[] = ['bold', 'italic', 'code'];

export function captionRuns(blocks: readonly MarkdownBlock[]): CaptionSegment[] {
  const result: CaptionSegment[] = [];
  let runs: FloatingReplyRun[] = [];
  let length = 0;

  function flush(phase: CaptionSegment['phase'] = 'complete') {
    while (runs.length > 0) {
      const last = runs[runs.length - 1];
      last.text = last.text.trimEnd();
      if (last.text) break;
      runs.pop();
    }
    if (runs.length > 0) result.push({ phase, runs });
    runs = [];
    length = 0;
  }

  function append(text: string, styles: readonly FloatingReplyStyle[]) {
    for (const char of text.replaceAll('\n', ' ')) {
      if (length === 0 && char.trim() === '') continue;
      const last = runs[runs.length - 1];
      if (
        last &&
        last.styles.length === styles.length &&
        last.styles.every((s, i) => s === styles[i])
      )
        last.text += char;
      else runs.push({ text: char, styles });
      length += 1;
      if (length === MAX_CAPTION_CHARS || runs.length === 120) flush();
    }
  }

  function addStyle(styles: readonly FloatingReplyStyle[], style: FloatingReplyStyle) {
    return styleOrder.filter((entry) => entry === style || styles.includes(entry));
  }

  function inline(
    node: CaptionNode,
    styles: readonly FloatingReplyStyle[],
    pending: boolean,
  ): boolean {
    switch (node.type) {
      case 'text': {
        const value = node.value;
        const end = pending ? value.search(uncertainInline) : -1;
        append(end < 0 ? value : value.slice(0, end), styles);
        return end < 0;
      }
      case 'inlineCode':
        append(node.value, addStyle(styles, 'code'));
        return true;
      case 'break':
        append('\n', styles);
        return true;
      case 'strong':
      case 'emphasis': {
        const nested = addStyle(styles, node.type === 'strong' ? 'bold' : 'italic');
        // 节点已被解析器识别，内部的字面符号不是待闭合的外层语法。
        for (const child of node.children) inline(child, nested, false);
        return true;
      }
      case 'link':
      case 'linkReference':
      case 'delete':
        for (const child of node.children) inline(child, styles, false);
        return true;
      default:
        // 字幕不挂载 HTML、图片、公式或可点击元素。
        return true;
    }
  }

  function block(node: CaptionNode, pending: boolean) {
    switch (node.type) {
      case 'paragraph':
      case 'heading':
        for (const child of node.children) {
          if (!inline(child, [], pending)) break;
        }
        if (!pending) flush();
        break;
      case 'blockquote':
      case 'list':
      case 'listItem': {
        const children = node.children;
        children.forEach((child, index) => block(child, pending && index === children.length - 1));
        break;
      }
    }
  }

  // 解析器可能同时保留多个 pending 块，只有末块可以继续向当前字幕追加。
  for (const [index, parsed] of blocks.entries()) {
    block(parsed.node, parsed.status === 'pending');
    if (index < blocks.length - 1) flush();
  }
  flush('streaming');
  return result;
}
