import type { EditorContent } from '$lib/bridge/nativeEditor.svelte';

type Delimiter = { kind: 'inline' | 'display'; start: number };
type MathSpan = Delimiter & { end: number; state: 'open' | 'closed' };

// end 是分隔符之后的位置；行内未闭合公式只延伸到当前行末。
function* mathSpans(text: string): Generator<MathSpan> {
  let open: Delimiter | null = null;
  const tokens = /\\[^\n]|`+|\$+|\n/g;
  let match;
  while ((match = tokens.exec(text))) {
    const token = match[0];
    if (token.startsWith('\\')) continue;
    if (token === '\n') {
      if (open?.kind === 'inline') {
        yield { ...open, end: match.index, state: 'open' };
        open = null;
      }
      continue;
    }
    if (token.startsWith('`')) {
      const end = text.indexOf(token, tokens.lastIndex);
      if (end < 0) return;
      tokens.lastIndex = end + token.length;
      continue;
    }
    if (open) {
      if (open.kind === 'display' && token !== '$$') continue;
      if (open.kind === 'inline') tokens.lastIndex = match.index + 1;
      yield { ...open, end: tokens.lastIndex, state: 'closed' };
      open = null;
    } else if (token === '$' || token === '$$') {
      open = { kind: token === '$' ? 'inline' : 'display', start: match.index };
    }
  }
  if (open) yield { ...open, end: text.length, state: 'open' };
}

export function skillQuery(text: string, start: number, caret: number) {
  if (start > 0 && !/\s/.test(text[start - 1])) return null;
  const query = text.slice(start + 1, caret);
  if (query && !/^\p{L}[\p{L}\p{N}-]*$/u.test(query)) return null;
  for (const span of mathSpans(text)) {
    if (span.start > start) break;
    if (span.start === start && span.kind === 'inline' && span.state === 'open') return { query };
  }
  return null;
}

/** Returns only the Markdown formula being edited, never the surrounding draft. */
export function editingFormula(text: string, caret: number): string | null {
  for (const span of mathSpans(text)) {
    if (caret < span.start + (span.kind === 'inline' ? 1 : 2)) break;
    if (caret > span.end || (caret === span.end && span.state === 'closed')) continue;
    const source = text.slice(span.start, span.end);
    if (span.state === 'closed') return source;
    if (span.kind === 'display') {
      // 正在输入结束标记的第一个 $ 时，保持公式排版。
      const body = source.slice(2);
      if (!body.trim()) return null;
      if (/(?<!\\)\$$/.test(body)) return source + '$';
      return source.trimEnd() + '\n$$';
    }
    const body = source.slice(1);
    if (!body || /^\s|^\d+(?:[.,]\d*)?$/.test(body)) return null;
    return source + '$';
  }
  return null;
}

export function nativeMathText({ text, mentions }: EditorContent) {
  // 胶囊不是 Markdown。保留 UTF-16 偏移，避免影响原生光标位置。
  for (const { start, end } of mentions) {
    text = text.slice(0, start) + '\uFFFC'.repeat(end - start) + text.slice(end);
  }
  return text;
}
