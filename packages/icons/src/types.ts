import type { HTMLAttributes } from 'svelte/elements';

/** mask 继承界面文字色；image 保留 SVG 资源本身的颜色。 */
export type IconAsset = { type: 'mask' | 'image'; src: string };

export type IconProps = Omit<
  HTMLAttributes<HTMLSpanElement>,
  'aria-hidden' | 'aria-label' | 'role'
> & {
  /** 图标的正方形边长，默认使用 SVG 的原生设计尺寸。 */
  size?: number;
  /** 图标拥有独立语义时传入；装饰性图标保持为空。 */
  label?: string;
};
