<script lang="ts">
  import { type Snippet } from 'svelte';
  import { buttonTones } from './buttonTones';

  interface Props {
    size?: 'sm' | 'md' | 'lg' | 'xl'; // sm: 24px, md: 32px, lg: 36px, xl: 40px
    variant?: 'subtle' | 'primary' | 'danger' | 'solid';
    disabled?: boolean;
    title?: string;
    ariaLabel?: string;
    ariaExpanded?: boolean;
    ariaPressed?: boolean;
    initialFocus?: boolean;
    class?: string;
    children?: Snippet;
    element?: HTMLButtonElement;
    onclick?: (e: MouseEvent) => void;
    onpointerdown?: (e: PointerEvent) => void;
    onpointermove?: (e: PointerEvent) => void;
    onpointerup?: (e: PointerEvent) => void;
    onpointercancel?: (e: PointerEvent) => void;
    onkeydown?: (e: KeyboardEvent) => void;
  }

  let {
    size = 'md',
    variant = 'subtle',
    disabled = false,
    title = '',
    ariaLabel,
    ariaExpanded,
    ariaPressed,
    initialFocus = false,
    class: className = '',
    children,
    element = $bindable(),
    onclick,
    onpointerdown,
    onpointermove,
    onpointerup,
    onpointercancel,
    onkeydown,
  }: Props = $props();

  const baseClasses = 'disabled:opacity-50 disabled:pointer-events-none cursor-pointer p-0';

  const sizes = {
    sm: 'w-6 h-6',
    md: 'w-8 h-8',
    lg: 'w-9 h-9',
    xl: 'w-10 h-10',
  };
</script>

<button
  bind:this={element}
  type="button"
  {disabled}
  {title}
  aria-label={ariaLabel || title || undefined}
  aria-expanded={ariaExpanded}
  aria-pressed={ariaPressed}
  data-initial-focus={initialFocus ? '' : undefined}
  class="{baseClasses} {sizes[size]} {buttonTones[variant]} {variant === 'subtle'
    ? 'rounded-control transition-colors duration-[var(--motion-fast)]'
    : ''} {className}"
  {onclick}
  {onpointerdown}
  {onpointermove}
  {onpointerup}
  {onpointercancel}
  {onkeydown}
>
  {@render children?.()}
</button>

<style>
  /* Base button styling using standard CSS variables */
  button {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    border: none;
    outline: none;
    box-sizing: border-box;
    flex-shrink: 0;
  }
</style>
