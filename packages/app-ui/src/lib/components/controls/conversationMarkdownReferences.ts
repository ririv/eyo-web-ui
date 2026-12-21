import type { AgentUiHost } from '@ririv/agent-ui';
import { findConversationDeepLinks, parseConversationDeepLink } from '$lib/navigation/conversationDeepLink';
import ConversationLinkLabel from './ConversationLinkLabel.svelte';

export const conversationMarkdownReferences = {
  findInText: findConversationDeepLinks,
  matches: (href) => parseConversationDeepLink(href) !== null,
  Label: ConversationLinkLabel,
} satisfies NonNullable<AgentUiHost['markdownReferenceLinks']>;
