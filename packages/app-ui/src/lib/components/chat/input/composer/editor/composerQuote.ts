import * as Lexical from 'lexical';
import { $createQuoteNode, $isQuoteNode } from '@lexical/rich-text';

export function formatComposerQuote(text: string) {
  return text.split(/\r\n?|\n/).map((line) => line ? `> ${line}` : '>').join('\n');
}

export function appendComposerQuote(editor: Lexical.LexicalEditor, text: string) {
  if (!text.trim()) return;
  editor.update(() => {
    const root = Lexical.$getRoot();
    const last = root.getLastChild();
    const quote = $createQuoteNode();
    for (const [index, line] of text.split(/\r\n?|\n/).entries()) {
      if (index > 0) quote.append(Lexical.$createLineBreakNode());
      if (line) quote.append(Lexical.$createTextNode(line));
    }
    if (Lexical.$isParagraphNode(last) && last.isEmpty()) last.replace(quote);
    else root.append(quote);
    const next = Lexical.$createParagraphNode();
    root.append(next);
    next.selectStart();
  }, { discrete: true });
  editor.focus();
}

/** Lexical 草稿保留引用节点，只在输出纯文本时写出 Markdown 标记。 */
export function $composerText() {
  const children = Lexical.$getRoot().getChildren();
  return children.map((child, index) => {
    const content = child.getTextContent();
    const text = $isQuoteNode(child) && content.trim() ? formatComposerQuote(content) : content;
    const separator = index < children.length - 1 && Lexical.$isElementNode(child) && !child.isInline() ? '\n\n' : '';
    return text + separator;
  }).join('');
}
