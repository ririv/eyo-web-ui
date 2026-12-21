import appLink from '../../../app-link.json';
import type { SessionSnapshot } from '$lib/types';

const prefix = `${appLink.scheme}://threads/`;

export function formatConversationDeepLink(threadId: string): string {
  return `${prefix}${encodeURIComponent(threadId)}`;
}

export function isAppDeepLink(link: string): boolean {
  return link.trimStart().toLowerCase().startsWith(`${appLink.scheme}:`);
}

export function parseConversationDeepLink(link: string): string | null {
  if (!link.startsWith(prefix)) return null;
  const segment = link.slice(prefix.length);
  try {
    const threadId = decodeURIComponent(segment);
    return threadId && encodeURIComponent(threadId) === segment ? threadId : null;
  } catch {
    return null;
  }
}

export function conversationLinkTitle(sessions: SessionSnapshot | null, threadId: string): string | undefined {
  if (sessions && Object.hasOwn(sessions, threadId)) return sessions[threadId].sessionItem.title.trim() || undefined;
}

/** Find complete bare links without consuming adjacent prose or accepting URL suffixes. */
export function findConversationDeepLinks(text: string) {
  const links: Array<{ start: number; href: string; threadId: string }> = [];
  if (!text.includes(prefix)) return links;
  for (const token of text.matchAll(/[^\s\u0080-\uffff()[\]{}<>"',;\x60]+/g)) {
    const href = token[0].replace(/\.+$/, '');
    const threadId = parseConversationDeepLink(href);
    if (threadId !== null) links.push({ start: token.index, href, threadId });
  }
  return links;
}
