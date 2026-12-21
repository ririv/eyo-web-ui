import { getContext, setContext } from 'svelte';

/** 用 Symbol.for 取全局注册的 symbol，避免组件包被打包两次时契约对不上。 */
const DISMISS_LAYER_KEY = Symbol.for('shared-kit-svelte.dismiss-layer');

/**
 * 「可关闭层」的登记契约。
 *
 * 浮层只声明两件事：我现在是打开的，以及怎么关掉我自己。这一层要不要占
 * 返回栈、响不响应物理返回键，由宿主决定——组件包本身不引入任何导航语义。
 * 宿主没有提供实现时登记是空操作，组件行为不变。
 */
export type DismissLayerRegistry = {
  /** 登记一个已经打开的层，返回注销函数。 */
  register(layer: { dismiss: () => void }): () => void;
};

export function provideDismissLayerRegistry(registry: DismissLayerRegistry): void {
  setContext(DISMISS_LAYER_KEY, registry);
}

/**
 * 在组件初始化时调用一次。
 *
 * `dismiss` 请传箭头函数（例如 `() => onClose?.()`），这样每次关闭都读到
 * 最新的回调，而登记本身只跟随 `isOpen` 变化，不会重复占层。
 */
export function useDismissLayer(isOpen: () => boolean, dismiss: () => void): void {
  const registry = getContext<DismissLayerRegistry | undefined>(DISMISS_LAYER_KEY);
  if (!registry) return;

  $effect(() => {
    if (!isOpen()) return;
    return registry.register({ dismiss });
  });
}
