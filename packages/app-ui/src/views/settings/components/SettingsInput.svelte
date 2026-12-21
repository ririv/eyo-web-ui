<script lang="ts">
  import { systemTextInput } from '$lib/actions/systemTextInput';
  let {
    id,
    value,
    type = 'text',
    placeholder = '',
    mono = false,
    multiline = false,
    rows = 12,
    disabled = false,
    editor = 'system',
    class: className = '',
    onInput,
    onCommit,
    onConfirm,
  }: {
    id: string;
    value: string;
    type?: 'text' | 'password';
    placeholder?: string;
    mono?: boolean;
    multiline?: boolean;
    rows?: number;
    disabled?: boolean;
    editor?: 'system' | 'inline';
    class?: string;
    onInput: (value: string) => void;
    /** 文本改完并提交输入后触发，例如输入框失焦。 */
    onCommit?: () => void;
    /** 仅单行输入可以用 Enter 提交；不打断输入法选字。 */
    onConfirm?: () => void;
  } = $props();

  /** 常态边框标识可编辑区域，聚焦环只负责强化当前焦点。 */
  const BASE_CLASS =
    'w-full rounded-control border border-border-subtle bg-surface-input px-3 py-2.5 text-sm text-input-text outline-none transition-[background-color,border-color,box-shadow,color,opacity] duration-[var(--motion-fast)] placeholder:text-input-placeholder hover:border-border-strong focus-visible:border-border-strong focus-visible:ring-1 focus-visible:ring-accent/50 disabled:cursor-not-allowed disabled:bg-surface-muted disabled:text-text-muted disabled:opacity-75 disabled:hover:border-border-subtle';

  function bindEditor(field: HTMLInputElement | HTMLTextAreaElement) {
    if (editor === 'system') return systemTextInput(field);
  }

  function handleInput(event: Event) {
    onInput((event.currentTarget as HTMLInputElement | HTMLTextAreaElement).value);
  }

  function handleKeydown(event: KeyboardEvent) {
    if (!onConfirm || event.key !== 'Enter' || event.isComposing) return;
    event.preventDefault();
    onConfirm();
  }
</script>

{#if multiline}
  <textarea
    use:bindEditor
    {id}
    {rows}
    {placeholder}
    {value}
    {disabled}
    oninput={handleInput}
    onchange={onCommit}
    class="{BASE_CLASS} resize-none leading-relaxed {mono ? 'font-mono' : ''} {className}"
  ></textarea>
{:else}
  <input
    use:bindEditor
    {id}
    {type}
    {placeholder}
    {value}
    {disabled}
    oninput={handleInput}
    onchange={onCommit}
    onkeydown={onConfirm ? handleKeydown : undefined}
    class="{BASE_CLASS} {mono ? 'font-mono' : ''} {className}"
  />
{/if}
