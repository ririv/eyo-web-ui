import type { PluginMarketCard, PluginMarketCursor, PluginMarketPage } from './pluginMarketplace';

type More =
  | { type: 'idle' }
  | { type: 'loading' }
  | { type: 'failed'; message: string };

type BrowseState =
  | { type: 'idle' }
  | { type: 'loading'; sourceId: string }
  | { type: 'failed'; sourceId: string; message: string }
  | { type: 'ready'; sourceId: string; items: PluginMarketCard[]; nextCursor: PluginMarketCursor | null; more: More };

const errorMessage = (error: unknown) => error instanceof Error ? error.message : String(error);

/** 同一时刻只接收当前市场的首屏和续页；切源后旧请求不能写入视图。 */
export function pluginMarketBrowse(load: (sourceId: string, cursor: PluginMarketCursor | null) => Promise<PluginMarketPage>) {
  let state = $state.raw<BrowseState>({ type: 'idle' });
  let generation = 0;
  return {
    get state() { return state; },
    async open(sourceId: string) {
      const request = ++generation;
      state = { type: 'loading', sourceId };
      try {
        const page = await load(sourceId, null);
        if (request === generation) state = { type: 'ready', sourceId, ...page, more: { type: 'idle' } };
      } catch (error) {
        if (request === generation) state = { type: 'failed', sourceId, message: errorMessage(error) };
      }
    },
    async loadMore() {
      if (state.type !== 'ready' || !state.nextCursor || state.more.type === 'loading') return;
      const before = state;
      const request = generation;
      state = { ...before, more: { type: 'loading' } };
      try {
        const page = await load(before.sourceId, before.nextCursor);
        if (request !== generation) return;
        const items = new Map(before.items.map((item) => [item.id, item]));
        for (const item of page.items) items.set(item.id, item);
        state = { ...before, items: [...items.values()], nextCursor: page.nextCursor, more: { type: 'idle' } };
      } catch (error) {
        if (request === generation) state = { ...before, more: { type: 'failed', message: errorMessage(error) } };
      }
    },
    cancel() {
      generation++;
      state = { type: 'idle' };
    },
  };
}
