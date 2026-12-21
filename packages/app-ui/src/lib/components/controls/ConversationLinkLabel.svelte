<script lang="ts">
  import { getContext } from 'svelte';
  import { BRIDGE_CONTEXT_KEY, type BridgeClient } from '$lib/appServer';
  import { conversationLinkTitle, isAppDeepLink, parseConversationDeepLink } from '$lib/navigation/conversationDeepLink';
  import * as m from '$lib/paraglide/messages.js';
  import Tag, { INLINE_TAG_CLASS, INLINE_CONVERSATION_LABEL_CLASS } from './Tag.svelte';

  let { href, linkLabel }: { href: string; linkLabel?: string } = $props();
  const bridge = getContext<BridgeClient>(BRIDGE_CONTEXT_KEY);
  const label = $derived.by(() => {
    const threadId = parseConversationDeepLink(href);
    if (threadId === null) throw new Error('会话胶囊需要有效的深度链接');
    const title = conversationLinkTitle(bridge.getSessionSnapshot(), threadId);
    if (title) return title;
    const supplied = linkLabel?.trim();
    return supplied && !isAppDeepLink(supplied) ? supplied : m.session_link_label();
  });
</script>

<Tag {label} variant="conversation" class={INLINE_TAG_CLASS} labelClass={INLINE_CONVERSATION_LABEL_CLASS} />
