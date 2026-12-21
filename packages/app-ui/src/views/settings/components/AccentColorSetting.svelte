<script lang="ts">
  import { systemTextInput } from '$lib/actions/systemTextInput';
  import { Pencil, Plus } from '@lucide/svelte';
  import { flushSync, onDestroy } from 'svelte';
  import { cubicOut } from 'svelte/easing';
  import { prefersReducedMotion } from 'svelte/motion';
  import { slide } from 'svelte/transition';
  import type { ThemeScheme } from '@ririv/theme-runtime';
  import * as m from '$lib/paraglide/messages.js';
  import { APP_GROUP_HEADER_ACTION_CLASS } from '$lib/styles/appControls';
  import { DEFAULT_APP_ACCENT } from '$lib/theme/appThemeTokens';
  import {
    ACCENT_COLORS,
    parseCustomAccent,
    resolveCustomAccent,
    type AccentChoice,
    type AccentPreferences,
    type AccentSelection,
    type CustomAccent,
    type CustomAccentColors,
  } from '$lib/theme/accentPreference';
  import { accentSchemeLabel, formatCustomAccent } from './customAccentPresentation';
  import CustomAccentManager from './CustomAccentManager.svelte';
  import SettingsGroup from './SettingsGroup.svelte';

  let { preferences, scheme, defaultColor, onSelect, onAdd, onReplace, onRemove }: {
    preferences: AccentPreferences;
    scheme: ThemeScheme;
    defaultColor: string;
    onSelect: (value: AccentSelection) => void;
    onAdd: (colors: CustomAccentColors) => CustomAccent | null;
    onReplace: (id: string, colors: CustomAccentColors) => boolean;
    onRemove: (custom: CustomAccent) => void;
  } = $props();

  const groupName = $props.id();
  const labels = $derived({
    theme: m.settings_accent_theme(),
    blue: m.settings_accent_blue(),
    teal: m.settings_accent_teal(),
    green: m.settings_accent_green(),
    orange: m.settings_accent_orange(),
    pink: m.settings_accent_pink(),
  } satisfies Record<AccentChoice, string>);
  const choices: readonly AccentChoice[] = ['theme', 'blue', 'teal', 'green', 'orange', 'pink'];
  const SWATCH_TRIGGER_CLASS = 'flex size-11 cursor-pointer items-center justify-center rounded-control hover:bg-surface-hover';
  const SWATCH_ACTION_CLASS = `${SWATCH_TRIGGER_CLASS} focus-visible:outline-2 focus-visible:outline-accent`;
  const SWATCH_ICON_CLASS = 'flex size-7 items-center justify-center rounded-full border border-border-subtle text-text-secondary';
  const HEADER_BUTTON_CLASS = `touch-target text-xs enabled:hover:text-text-primary focus-visible:outline-2 focus-visible:outline-accent disabled:opacity-40 ${APP_GROUP_HEADER_ACTION_CLASS}`;
  const defaultTooltip = $derived(defaultColor.toLowerCase() === DEFAULT_APP_ACCENT[scheme]
    ? m.settings_accent_violet() : defaultColor);

  type OpenEditor = { type: 'add' } | { type: 'replace'; previous: CustomAccent };
  type CustomEdit = { type: 'add' } | { type: 'added'; id: string } | { type: 'replace'; id: string };
  type Validation =
    | { type: 'idle' | 'empty' | 'duplicate' }
    | { type: 'invalid'; scheme: ThemeScheme };
  type Editing = {
    type: 'editing'; mode: CustomEdit; draft: Record<ThemeScheme, string>; validation: Validation;
  };
  type Editor = { type: 'closed' } | { type: 'managing' } | Editing;
  let editor = $state<Editor>({ type: 'closed' });
  let customButton: HTMLButtonElement | undefined = $state();
  let manageButton: HTMLButtonElement | undefined = $state();
  let palette: HTMLDivElement | undefined = $state();
  let paletteMotion: Animation | undefined;
  const selectedId = $derived(typeof preferences.selected === 'string' ? preferences.selected : preferences.selected.id);
  const editingId = $derived(editor.type === 'editing' && editor.mode.type === 'replace' ? editor.mode.id : undefined);
  const isAdding = $derived(editor.type === 'editing' && editor.mode.type !== 'replace');
  const isManaging = $derived(editor.type === 'managing' || editingId !== undefined);
  const changeHeight = $derived({ duration: prefersReducedMotion.current ? 0 : 150, easing: cubicOut });

  onDestroy(() => paletteMotion?.cancel());

  function editFormId(id: string) {
    return `${groupName}-edit-${id}`;
  }

  function focusEditor(formId: string, field: ThemeScheme) {
    document.getElementById(`${formId}-${field}`)?.focus({ preventScroll: true });
  }

  function selectChoice(choice: AccentSelection) {
    editor = isManaging ? { type: 'managing' } : { type: 'closed' };
    onSelect(choice);
  }

  function toggleManager() {
    editor = isManaging ? { type: 'closed' } : { type: 'managing' };
  }

  function removeCustom(custom: CustomAccent) {
    const isLast = preferences.custom.length === 1;
    const from = palette?.getBoundingClientRect().height ?? 0;
    paletteMotion?.cancel();
    // 色块可能正好少一整行；同一帧接住这段高度变化，避免下方管理列表瞬移。
    flushSync(() => {
      onRemove(custom);
      editor = isLast ? { type: 'closed' } : { type: 'managing' };
    });
    if (palette && changeHeight.duration > 0) {
      const to = palette.getBoundingClientRect().height;
      if (Math.abs(from - to) >= 0.5) {
        paletteMotion = palette.animate([{ height: `${from}px` }, { height: `${to}px` }], {
          duration: changeHeight.duration,
          easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
          fill: 'backwards',
        });
      }
    }
    (isLast ? customButton : manageButton)?.focus({ preventScroll: true });
  }

  function toggleCustom(mode: OpenEditor) {
    if (mode.type === 'add' ? isAdding : editingId === mode.previous.id) {
      editor = mode.type === 'replace' ? { type: 'managing' } : { type: 'closed' };
      return;
    }
    // 同一触摸事件内挂载并聚焦，避免移动 WebView 把焦点变化当成脚本唤起键盘。
    flushSync(() => {
      editor = {
        type: 'editing',
        mode: mode.type === 'replace' ? { type: 'replace', id: mode.previous.id } : { type: 'add' },
        draft: mode.type === 'replace'
          ? { light: mode.previous.light ?? '', dark: mode.previous.dark ?? '' }
          : { light: '', dark: '' },
        validation: { type: 'idle' },
      };
    });
    focusEditor(mode.type === 'replace' ? editFormId(mode.previous.id) : `${groupName}-add`, scheme);
  }

  function saveCustom(form: Editing, showInvalid: boolean) {
    if (editor !== form) return;
    const selection = parseCustomAccent(form.draft.light, form.draft.dark);
    if (selection.type !== 'custom') {
      form.validation = showInvalid ? selection : { type: 'idle' };
      return;
    }
    const { mode } = form;
    if (mode.type === 'add') {
      const added = onAdd(selection);
      form.validation = { type: added ? 'idle' : 'duplicate' };
      // 后续输入仍编辑刚新增的同一色块，不关闭或重建表单。
      if (added) form.mode = { type: 'added', id: added.id };
    } else {
      form.validation = { type: onReplace(mode.id, selection) ? 'idle' : 'duplicate' };
    }
  }

  function updateDraft(form: Editing, field: ThemeScheme, value: string, composing = false) {
    if (editor !== form) return;
    form.draft[field] = value;
    if (!composing) saveCustom(form, false);
  }
</script>

{#snippet swatch(choice: string, label: string, color: string, select: () => void, tooltip = label)}
  <label class={SWATCH_TRIGGER_CLASS} title={tooltip}>
    <input
      class="peer sr-only"
      type="radio"
      name={groupName}
      value={choice}
      checked={selectedId === choice}
      aria-label={label}
      onchange={select}
    />
    <span
      aria-hidden="true"
      class="size-7 rounded-full border border-border-subtle peer-checked:outline-2 peer-checked:outline-offset-2 peer-checked:outline-text-secondary peer-focus-visible:ring-2 peer-focus-visible:ring-accent peer-focus-visible:ring-offset-4 peer-focus-visible:ring-offset-surface-base"
      style:background-color={color}
    ></span>
  </label>
{/snippet}

<SettingsGroup title={m.settings_accent_color()}>
  {#snippet action()}
    <button
      type="button"
      class={HEADER_BUTTON_CLASS}
      disabled={preferences.selected === 'theme'}
      onclick={() => selectChoice('theme')}
    >
      {m.settings_accent_reset()}
    </button>
  {/snippet}
  <div bind:this={palette} role="group" aria-label={m.settings_accent_color()} class="flex flex-wrap content-start gap-1 px-2 py-1">
    {#each choices as choice (choice)}
      {@render swatch(choice, labels[choice], choice === 'theme' ? defaultColor : ACCENT_COLORS[choice][scheme], () => selectChoice(choice), choice === 'theme' ? defaultTooltip : labels[choice])}
    {/each}
    {#each preferences.custom as custom (custom.id)}
      {@render swatch(custom.id, m.settings_accent_custom_swatch({ color: formatCustomAccent(custom) }), resolveCustomAccent(custom)[scheme], () => selectChoice(custom))}
    {/each}
    <button
      bind:this={customButton}
      type="button"
      class={SWATCH_ACTION_CLASS}
      title={m.settings_accent_custom()}
      aria-label={m.settings_accent_custom()}
      aria-expanded={isAdding}
      aria-controls={isAdding ? `${groupName}-add` : undefined}
      onclick={() => toggleCustom({ type: 'add' })}
    >
      <span aria-hidden="true" class={SWATCH_ICON_CLASS}>
        <Plus size={15} />
      </span>
    </button>
    {#if preferences.custom.length > 0}
      <button
        bind:this={manageButton}
        type="button"
        class={SWATCH_ACTION_CLASS}
        title={m.settings_accent_custom_manage()}
        aria-label={m.settings_accent_custom_manage()}
        aria-expanded={isManaging}
        aria-controls={isManaging ? `${groupName}-manager` : undefined}
        onclick={toggleManager}
      >
        <span aria-hidden="true" class={SWATCH_ICON_CLASS} class:bg-surface-selected={isManaging}>
          <Pencil size={14} />
        </span>
      </button>
    {/if}
  </div>

  {#if editor.type === 'editing' && isAdding}
    <div class="flow-root" transition:slide={changeHeight}>
      {@render editorForm(editor, `${groupName}-add`)}
    </div>
  {/if}

  {#if isManaging}
    <div class="flow-root" transition:slide={changeHeight}>
      <CustomAccentManager
        id={`${groupName}-manager`}
        colors={preferences.custom}
        {scheme}
        {editingId}
        editFormId={editingId ? editFormId(editingId) : undefined}
        motion={changeHeight}
        onEdit={(custom) => toggleCustom({ type: 'replace', previous: custom })}
        onRemove={removeCustom}
      >
        {#snippet children(custom)}
          {#if editor.type === 'editing' && editingId === custom.id}
            <div class="flow-root" transition:slide={changeHeight}>
              {@render editorForm(editor, editFormId(custom.id))}
            </div>
          {/if}
        {/snippet}
      </CustomAccentManager>
    </div>
  {/if}
</SettingsGroup>

{#snippet editorForm(form: Editing, formId: string)}
    <div id={formId} class="space-y-2 px-3 py-3">
      <div class="grid grid-cols-2 gap-2">
        {@render editorField(form, formId, 'light')}
        {@render editorField(form, formId, 'dark')}
      </div>
      <p
        id={`${formId}-hint`}
        class="text-xs {form.validation.type === 'idle' ? 'text-text-tertiary' : 'text-danger'}"
        aria-live="polite"
      >
        {form.validation.type === 'invalid' ? m.settings_accent_hex_invalid()
          : form.validation.type === 'duplicate' ? m.settings_accent_custom_duplicate()
          : form.validation.type === 'empty' ? m.settings_accent_hex_required()
          : m.settings_accent_hex_hint()}
      </p>
    </div>
{/snippet}

{#snippet editorField(form: Editing, formId: string, field: ThemeScheme)}
  <label class="grid min-w-0 gap-1 text-xs font-medium text-text-secondary">
    {accentSchemeLabel(field)}
    <input
      use:systemTextInput={{ title: accentSchemeLabel(field), onConfirmed: () => saveCustom(form, true) }}
      id={`${formId}-${field}`}
      type="text"
      autocomplete="off"
      autocapitalize="off"
      spellcheck={false}
      enterkeyhint="done"
      placeholder="#RRGGBB"
      class="h-10 w-full min-w-0 rounded-control border border-border-subtle bg-surface-input px-3 font-mono text-base text-input-text focus-visible:outline-2 focus-visible:outline-accent"
      value={form.draft[field]}
      oninput={(event) => updateDraft(form, field, event.currentTarget.value, event instanceof InputEvent && event.isComposing)}
      oncompositionend={(event) => updateDraft(form, field, event.currentTarget.value)}
      onblur={() => saveCustom(form, true)}
      aria-invalid={form.validation.type === 'invalid' && form.validation.scheme === field}
      aria-describedby={`${formId}-hint`}
    />
  </label>
{/snippet}
