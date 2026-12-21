import type { PluginSearchResult } from '@ririv/codex-api/generated/v2/PluginSearchResult';
import { marketplacePluginRef, type MarketplacePluginRef } from './pluginMarketplace';

export type PluginSearchState =
  | { type: 'idle' }
  | { type: 'ready'; term: string; results: readonly PluginSearchResult[] }
  | { type: 'failed'; term: string; message: string };

export type PluginSearchView =
  | { type: 'browse' }
  | { type: 'loading' }
  | { type: 'ready'; results: readonly PluginSearchResult[] }
  | { type: 'failed'; message: string };

export function searchResultRef({ marketplaceName, marketplacePath, plugin }: PluginSearchResult): MarketplacePluginRef {
  return marketplacePluginRef({ name: marketplaceName, path: marketplacePath }, plugin.name);
}

/** 后端 plugin/search 的最新结果；过期请求的响应会被丢弃。 */
export function pluginSearch(search: (term: string) => Promise<readonly PluginSearchResult[]>) {
  let state = $state.raw<PluginSearchState>({ type: 'idle' });
  let generation = 0;

  return {
    async run(term: string) {
      const request = ++generation;
      if (!term) {
        state = { type: 'idle' };
        return;
      }
      try {
        const results = await search(term);
        if (request === generation) state = { type: 'ready', term, results };
      } catch (error) {
        if (request === generation) {
          state = { type: 'failed', term, message: error instanceof Error ? error.message : String(error) };
        }
      }
    },
    /** 搜索词与最近一次结果不一致时视为加载中，避免去抖期间显示旧结果。 */
    view(term: string): PluginSearchView {
      if (!term) return { type: 'browse' };
      if (state.type === 'idle' || state.term !== term) return { type: 'loading' };
      return state.type === 'ready' ? { type: 'ready', results: state.results } : { type: 'failed', message: state.message };
    },
  };
}
