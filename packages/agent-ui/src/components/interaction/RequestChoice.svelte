<script lang="ts">
  import { Check } from '@lucide/svelte';

  /** 请求卡片里的单选或多选项：整行可点，选中只靠背景色阶和勾号表达。 */
  let {
    type,
    name,
    label,
    description,
    checked,
    onchange,
  }: {
    type: 'radio' | 'checkbox';
    name: string;
    label: string;
    description?: string;
    checked: boolean;
    onchange: (checked: boolean) => void;
  } = $props();
</script>

<label
  class="flex cursor-pointer items-start gap-2.5 rounded-xl px-3 py-2.5 transition-colors has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-accent {checked
    ? 'bg-surface-selected'
    : 'bg-surface-inset hover:bg-surface-hover'}"
>
  <input
    {type}
    {name}
    class="sr-only"
    {checked}
    onchange={(event) => onchange(event.currentTarget.checked)}
    onclick={(event) => {
      // 单选再次点击已选项时取消选择，让用户可以只写补充说明。
      if (type === 'radio' && checked) {
        event.currentTarget.checked = false;
        onchange(false);
      }
    }}
  />
  <span class="min-w-0 flex-1">
    <span class="block text-[13px] text-text-primary">{label}</span>
    {#if description}
      <span class="mt-0.5 block text-[12px] leading-relaxed text-text-secondary">{description}</span
      >
    {/if}
  </span>
  <Check
    size={16}
    class="mt-0.5 shrink-0 text-text-primary transition-opacity {checked
      ? 'opacity-100'
      : 'opacity-0'}"
    aria-hidden="true"
  />
</label>
