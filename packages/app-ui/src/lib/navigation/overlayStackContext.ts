import { provideDismissLayerRegistry } from '@ririv/shared-kit-svelte';
import type { OverlayStack } from './overlayStack';

/**
 * 把浮层返回栈接到 shared-kit-svelte 的「可关闭层」契约上。
 *
 * 组件包只知道自己是一层、怎么关掉自己；「这一层要占一条历史记录」这个
 * 导航语义由宿主在这里注入。
 */
export function provideOverlayStack(stack: OverlayStack): void {
  provideDismissLayerRegistry(stack);
}
