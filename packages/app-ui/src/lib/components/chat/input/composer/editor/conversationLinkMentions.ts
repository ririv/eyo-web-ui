import * as Lexical from 'lexical';
import { createMentionNode, type ConversationMentionData } from '$lib/editor/lexicalConfig';
import { findConversationDeepLinks } from '$lib/navigation/conversationDeepLink';

type ConversationTitle = (threadId: string) => string | undefined;

function findKnownLinks(text: string, titleFor: ConversationTitle) {
  const matches = new Map<number, ConversationMentionData>();
  for (const { start, href, threadId } of findConversationDeepLinks(text)) {
    const displayName = titleFor(threadId)?.trim();
    if (displayName) matches.set(start, { mentionType: 'conversation', displayName, href });
  }
  return matches;
}

/** Reuses inline mention behavior without replacing the text submitted to the model. */
export function installConversationLinkMentions(
  editor: Lexical.LexicalEditor,
  titleFor: ConversationTitle,
) {
  return editor.registerNodeTransform(Lexical.TextNode, (node) => {
    if (!node.isSimpleText() || node.isComposing()) return;
    const text = node.getTextContent();
    const links = findKnownLinks(text, titleFor);
    if (!links.size) return;

    const cuts = [...links].flatMap(([start, { href }]) => [start, start + href.length]);
    const offsets = [...new Set(cuts)].filter((offset) => offset > 0 && offset < text.length);
    const chunks = offsets.length ? node.splitText(...offsets) : [node];
    const starts = [0, ...offsets];
    for (const [index, chunk] of chunks.entries()) {
      const link = links.get(starts[index]);
      if (!link) continue;
      const selection = Lexical.$getSelection();
      const parent = chunk.getParentOrThrow();
      const caret = Lexical.$isRangeSelection(selection) && selection.isCollapsed()
        && selection.anchor.key === chunk.getKey()
        ? chunk.getIndexWithinParent() + Number(selection.anchor.offset > 0)
        : null;
      chunk.replace(createMentionNode(link));
      if (caret !== null) parent.select(caret, caret);
    }
  });
}
