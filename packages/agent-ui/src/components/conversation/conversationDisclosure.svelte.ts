import { getContext, setContext } from 'svelte';
import { SvelteSet } from 'svelte/reactivity';

const key = Symbol('conversation-disclosures');

/** 状态只存活于聊天视图，不写入持久化会话或后端协议。 */
export function provideConversationDisclosure() {
  const expanded = new SvelteSet<string>();
  setContext(key, expanded);
}

export function conversationDisclosure() {
  const expanded = getContext<SvelteSet<string> | undefined>(key);
  if (!expanded) throw new Error('聊天视图未提供展开状态');
  return expanded;
}
