import { writable } from 'svelte/store';
import type { agentPluginPackages } from './agentPluginPackages';

export const AGENT_PLUGIN_BACKGROUND_CONTEXT = Symbol('agent-plugin-background');

type Background = { type: 'none' } | { type: 'image'; id: string; url: string };
type PackageApi = ReturnType<typeof agentPluginPackages>;
type PackageReader = Pick<PackageApi, 'list'> & {
  inspect(
    ...args: Parameters<PackageApi['inspect']>
  ): Promise<Pick<Awaited<ReturnType<PackageApi['inspect']>>, 'background'>>;
};

async function decode(url: string) {
  const image = new Image();
  image.src = url;
  await image.decode();
}

export function createAgentPluginBackground(
  packages: PackageReader,
  storage: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>,
  scope: () => string,
  decodeImage = decode,
) {
  const state = writable<Background>({ type: 'none' });
  let request = 0;
  const storageKey = () => `infinity.agent-plugin-background:${scope()}`;

  async function load(id: string, key: string, revision: number) {
    const { background } = await packages.inspect(id, true);
    if (
      !background ||
      !/^(image\/(png|jpeg|webp))$/.test(background.mimeType) ||
      !/^[A-Za-z0-9+/]+={0,2}$/.test(background.base64)
    ) {
      throw new Error('插件没有可显示的应用背景');
    }
    const url = `data:${background.mimeType};base64,${background.base64}`;
    await decodeImage(url);
    if (revision !== request) return;
    storage.setItem(key, id);
    state.set({ type: 'image', id, url });
  }

  return {
    subscribe: state.subscribe,
    select(id: string) {
      return load(id, storageKey(), ++request);
    },
    clear() {
      ++request;
      storage.removeItem(storageKey());
      state.set({ type: 'none' });
    },
    async refresh() {
      const revision = ++request;
      const key = storageKey();
      const id = storage.getItem(key);
      if (id === null) {
        state.set({ type: 'none' });
        return;
      }
      const installed = await packages.list();
      if (revision !== request) return;
      if (!installed.some((plugin) => plugin.id === id && plugin.enabled)) {
        storage.removeItem(key);
        state.set({ type: 'none' });
        return;
      }
      await load(id, key, revision);
    },
    dispose() {
      ++request;
      state.set({ type: 'none' });
    },
  };
}

export type AgentPluginBackground = ReturnType<typeof createAgentPluginBackground>;
