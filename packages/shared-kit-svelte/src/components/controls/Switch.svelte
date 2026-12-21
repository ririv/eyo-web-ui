<script lang="ts">
  import Tooltip from './Tooltip.svelte';

  let {
    checked = $bindable(false),
    disabled = false,
    disabledReason,
    controlled = false,
    onChange,
    label,
    class: className = '',
  } = $props<{
    checked?: boolean;
    disabled?: boolean;
    /** 禁用原因需要能通过触摸或键盘查看，不能用原生 disabled 吞掉事件。 */
    disabledReason?: string;
    /** 由调用方确认或保存成功后再更新选中状态。 */
    controlled?: boolean;
    onChange?: (checked: boolean) => void;
    /** 开关没有可见文字，必须由调用方提供可访问名称。 */
    label: string;
    class?: string;
  }>();

  const tooltipId = $props.id();
  let button = $state<HTMLButtonElement>();
  let hint = $state<'hover' | 'focus' | 'press' | null>(null);
  const locked = $derived(Boolean(disabledReason));
  const hintVisible = $derived(locked && hint !== null);

  $effect(() => {
    if (!locked) hint = null;
  });

  function dismissHint() {
    hint = null;
  }

  function handleClick(e: MouseEvent) {
    e.stopPropagation();
    if (locked) {
      if ('pointerType' in e && e.pointerType === 'mouse' && hint === 'hover') return;
      hint = hint === 'press' ? null : 'press';
      return;
    }
    if (disabled) return;
    const next = !checked;
    if (!controlled) checked = next;
    onChange?.(next);
  }
</script>

<button
  bind:this={button}
  type="button"
  role="switch"
  aria-checked={checked}
  aria-label={label}
  disabled={disabled && !locked}
  aria-disabled={locked ? true : undefined}
  aria-describedby={locked ? tooltipId : undefined}
  class="
    relative inline-flex h-5 w-9 shrink-0 cursor-pointer items-center justify-center rounded-full transition-colors duration-200 ease-in-out focus:outline-none focus-visible:ring-2 focus-visible:ring-text-primary focus-visible:ring-offset-2
    focus-visible:ring-offset-bg-primary
    {checked ? 'bg-accent' : 'bg-switch-track'}
    {locked ? 'cursor-help opacity-50' : disabled ? 'cursor-not-allowed opacity-50' : ''}
    {className}
  "
  onclick={handleClick}
  onpointerenter={(event) => {
    if (locked && event.pointerType === 'mouse' && hint === null) hint = 'hover';
  }}
  onpointerleave={() => { if (hint === 'hover') dismissHint(); }}
  onfocus={(event) => {
    if (locked && hint === null && event.currentTarget.matches(':focus-visible')) hint = 'focus';
  }}
  onblur={() => { if (hint === 'focus') dismissHint(); }}
>
  <span
    aria-hidden="true"
    class="
      pointer-events-none inline-block h-4 w-4 transform rounded-full bg-switch-thumb shadow ring-0 transition duration-200
      ease-in-out
      {checked ? 'translate-x-2' : '-translate-x-2'}
    "
  ></span>
</button>

{#if hintVisible && button}
  <Tooltip content={disabledReason} anchored={{ anchor: button, id: tooltipId, onDismiss: dismissHint }} />
{:else if locked}
  <span id={tooltipId} hidden>{disabledReason}</span>
{/if}
