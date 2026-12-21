import type { BridgeClient } from '$lib/appServer';
import { pluginMarketplace } from '$lib/plugins/pluginMarketplace';
import { dialogStore } from '$lib/stores/dialogStore.svelte';
import * as m from '$lib/paraglide/messages.js';
import { curatedSync } from './curatedSync.svelte';

type Pending = 'adding' | 'changing';
export type MarketStatus = { type: 'idle' | 'picking' | Pending } | { type: 'failed'; message: string };

function marketplaceSources(bridge: BridgeClient) {
  const api = pluginMarketplace(bridge);
  let status = $state.raw<MarketStatus>({ type: 'idle' });
  let revision = $state(0);
  const busy = () => status.type !== 'idle' && status.type !== 'failed';

  async function run(type: Pending, action: () => Promise<unknown>) {
    if (busy()) return;
    status = { type };
    try {
      await action();
      status = { type: 'idle' };
      revision++;
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      status = {
        type: 'failed',
        message: message === 'marketplace `openai-curated` is reserved and cannot be added from this source'
          ? m.plugins_market_reserved_curated() : message,
      };
    }
  }

  function addRepository() {
    dialogStore.prompt({
      title: m.plugins_market_add_repository(),
      message: m.plugins_market_add_hint(),
      placeholder: 'owner/repository',
      confirmText: m.common_confirm(),
      onConfirm: (value) => {
        const source = value?.trim();
        if (source) void run('adding', () => api.add(source));
      },
    });
  }

  async function addDirectory() {
    if (busy()) return;
    status = { type: 'picking' };
    try {
      const directory = await bridge.pickDirectory();
      status = { type: 'idle' };
      if (directory) await run('adding', () => api.add(directory));
    } catch (error) {
      status = { type: 'failed', message: error instanceof Error ? error.message : String(error) };
    }
  }

  return {
    sync: curatedSync(api, () => { revision++; }),
    get status() { return status; },
    get busy() { return busy(); },
    get revision() { return revision; },
    addRepository,
    addDirectory,
    change: (action: () => Promise<unknown>) => run('changing', action),
  };
}

// 发现页和市场页共享同一宿主的请求，页面切换不打断进度，也不重复提交。
const byBridge = new WeakMap<BridgeClient, ReturnType<typeof marketplaceSources>>();

export function marketplaceSourcesFor(bridge: BridgeClient) {
  let sources = byBridge.get(bridge);
  if (!sources) {
    sources = marketplaceSources(bridge);
    byBridge.set(bridge, sources);
  }
  return sources;
}
