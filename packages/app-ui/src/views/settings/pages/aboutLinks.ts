import { getContext } from 'svelte';
import { BRIDGE_CONTEXT_KEY, type BridgeClient } from '$lib/appServer';
import * as m from '$lib/paraglide/messages.js';
import { sharedMessageStore } from '$lib/stores/sharedMessageStore.svelte';

export function useAboutLink() {
  const bridge = getContext<BridgeClient>(BRIDGE_CONTEXT_KEY);
  return async (url: string) => {
    try {
      await bridge.openExternalUrl(url);
    } catch {
      sharedMessageStore.error(m.about_link_failed());
    }
  };
}
