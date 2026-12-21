<script lang="ts">
  interface Props {
    checked?: boolean;
    disabled?: boolean;
    indeterminate?: boolean;
    /** 复选框宽高，单位为 CSS 像素。 */
    size?: number;
    animatedCheckmark?: { color: string };
    onchange?: (checked: boolean) => void;
    class?: string;
  }

  let {
    checked = $bindable(false),
    disabled = false,
    indeterminate = false,
    size,
    animatedCheckmark,
    onchange,
    class: className = '',
  }: Props = $props();

  function handleChange(e: Event) {
    const target = e.target as HTMLInputElement;
    checked = target.checked;
    onchange?.(checked);
  }

  /* 使用 $effect 处理 indeterminate 状态，因为它只能通过 JS 设置 */
  $effect(() => {
    if (inputRef) {
      inputRef.indeterminate = indeterminate;
    }
  });

  let inputRef: HTMLInputElement | undefined = $state();
</script>

<span class={animatedCheckmark ? 'relative inline-grid shrink-0' : 'contents'}>
  <input
    bind:this={inputRef}
    type="checkbox"
    {checked}
    {disabled}
    class="
      {size === undefined ? 'h-5 w-5' : ''} shrink-0 cursor-pointer appearance-none rounded border border-border-strong bg-surface-base
      disabled:cursor-not-allowed disabled:opacity-50
      {animatedCheckmark ? 'animated-check-input' : 'static-check-input focus:outline-none transition-colors duration-200'}
      {className}
    "
    style:width={size === undefined ? undefined : `${size}px`}
    style:height={size === undefined ? undefined : `${size}px`}
    onchange={handleChange}
  />
  {#if animatedCheckmark}
    <svg
      class="checkmark pointer-events-none absolute top-1/2 left-1/2 size-[80%] -translate-1/2"
      viewBox="0 0 24 24"
      fill="none"
      stroke={animatedCheckmark.color}
      stroke-width="3"
      stroke-linecap="round"
      stroke-linejoin="round"
      aria-hidden="true"
    >
      <path class="check-stroke" d="m5 12 4 4 10-10" pathLength="1" />
      <path class="mixed-stroke" d="M5 12h14" />
    </svg>
  {/if}
</span>

<style>
  .static-check-input:checked {
    background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='white' stroke-width='3' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpolyline points='20 6 9 17 4 12'/%3E%3C/svg%3E");
    background-repeat: no-repeat;
    background-position: center;
    background-size: 70%;
  }

  .static-check-input:indeterminate {
    background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='white' stroke-width='3' stroke-linecap='round'%3E%3Cline x1='5' y1='12' x2='19' y2='12'/%3E%3C/svg%3E");
  }

  input:checked,
  input:indeterminate {
    background-color: var(--accent, #7c3aed);
    border-color: var(--accent, #7c3aed);
  }

  .animated-check-input:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 2px;
  }

  .check-stroke {
    stroke-dasharray: 1.1;
    stroke-dashoffset: 1.1;
  }

  .mixed-stroke {
    visibility: hidden;
  }

  input:checked:not(:indeterminate) + .checkmark .check-stroke {
    stroke-dashoffset: 0;
  }

  input:indeterminate + .checkmark .mixed-stroke {
    visibility: visible;
  }

  input:disabled + .checkmark {
    opacity: 0.5;
  }

  @media (prefers-reduced-motion: no-preference) {
    .animated-check-input {
      /* 取消时先收勾线，再淡出底色，避免勾线立即消失在浅色框内。 */
      transition:
        background-color 50ms ease-in-out 70ms,
        border-color 50ms ease-in-out 70ms;
    }

    .animated-check-input:is(:checked, :indeterminate) {
      transition-duration: 100ms;
      transition-delay: 0ms;
    }

    .check-stroke {
      transition: stroke-dashoffset 120ms ease-out;
    }

    input:checked:not(:indeterminate) + .checkmark .check-stroke {
      transition: stroke-dashoffset 220ms ease-in-out;
    }
  }

  @media (forced-colors: active) {
    .animated-check-input {
      appearance: auto;
    }

    .checkmark {
      display: none;
    }
  }
</style>
