<script lang="ts">
  import { type Snippet } from 'svelte';
  import { buttonTones } from './buttonTones';

  /* Props 定义 */
  interface Props {
    variant?: 'primary' | 'secondary' | 'subtle' | 'solid';
    size?: 'sm' | 'md';
    disabled?: boolean;
    type?: 'button' | 'submit' | 'reset';
    title?: string;
    class?: string;
    children?: Snippet /* Svelte 5 插槽替代方案 */;
    onclick?: (e: MouseEvent) => void /* 直接接收事件处理函数 */;
  }

  let {
    variant = 'primary',
    size = 'md',
    disabled = false,
    type = 'button',
    title = '',
    class: className = '',
    children,
    onclick,
  }: Props = $props();

  /* 基础类 */
  const baseClasses =
    'inline-flex items-center justify-center gap-2 font-semibold transition-colors duration-[var(--motion-fast)] disabled:opacity-50 disabled:pointer-events-none cursor-pointer';

  /* 尺寸类 */
  const sizes = {
    sm: 'px-3 py-1.5 text-xs rounded-control',
    md: 'px-4 py-2 text-sm rounded-control',
  };

  const computedSize = $derived(size);
</script>

<button
  {type}
  {disabled}
  {title}
  class="{baseClasses} {buttonTones[variant]} {sizes[computedSize]} {className}"
  {onclick}
>
  {@render children?.()}
</button>

<style>
  button {
    border: none;
    outline: none;
  }
</style>
