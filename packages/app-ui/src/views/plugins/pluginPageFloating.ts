import { getContext, setContext, type Snippet } from 'svelte';

const KEY = Symbol('plugin-page-floating');

/** 插件页滚动区提供的右下角悬浮层；同一时刻只显示最后挂上的一项。 */
export type PluginPageFloating = {
  readonly scroller: HTMLElement | undefined;
  show(content: Snippet): () => void;
};

export function providePluginPageFloating(floating: PluginPageFloating) {
  setContext(KEY, floating);
}

export function usePluginPageFloating() {
  return getContext<PluginPageFloating | undefined>(KEY);
}
