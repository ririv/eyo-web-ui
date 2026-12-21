import * as Lexical from 'lexical';
import { createMentionNode } from '$lib/editor/lexicalConfig';
import { formatConversationDeepLink } from '$lib/navigation/conversationDeepLink';
import type { ConversationReference } from '$lib/navigation/conversationReferenceDrag.svelte';

/** Appends a reference without stealing focus or changing the current draft target. */
export function insertConversationReference(
  editor: Lexical.LexicalEditor,
  { threadId, title }: ConversationReference,
) {
  editor.update(
    () => {
      const element = editor.getRootElement();
      if (element?.ownerDocument.activeElement !== element) {
        Lexical.$addUpdateTag(Lexical.SKIP_DOM_SELECTION_TAG);
      }
      const root = Lexical.$getRoot();
      const last = root.getLastChild();
      const paragraph = Lexical.$isParagraphNode(last) ? last : Lexical.$createParagraphNode();
      if (paragraph !== last) root.append(paragraph);
      const previous = paragraph.getTextContent();
      if (previous && !/\s$/.test(previous)) paragraph.append(Lexical.$createTextNode(' '));
      paragraph.append(
        createMentionNode({
          mentionType: 'conversation',
          displayName: title,
          href: formatConversationDeepLink(threadId),
        }),
        Lexical.$createTextNode(' '),
      );
      paragraph.selectEnd();
    },
    { discrete: true },
  );
}
