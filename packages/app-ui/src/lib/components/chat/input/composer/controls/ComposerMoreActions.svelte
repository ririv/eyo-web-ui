<script lang="ts">
  import { tick, type Snippet } from 'svelte';
  import { Camera, FilePenLine, Images, Paperclip, Plus } from '@lucide/svelte';
  import { SvgIcon, sketchPenIconUrl } from '@ririv/icons';
  import { AppListRow, Switch } from '@ririv/shared-kit-svelte';
  import { foregroundFeedback } from '@ririv/shared-kit';
  import type { ComposerAttachmentSource } from '$lib/bridge/composerAttachments';
  import * as m from '$lib/paraglide/messages.js';
  import AdaptivePopover, {
    type AdaptivePopoverForm,
  } from '$lib/components/ui/AdaptivePopover.svelte';

  let {
    layout,
    open = $bindable(false),
    planMode,
    onTogglePlan,
    onPick,
    onSketch,
  }: {
    layout: 'web' | 'native';
    open: boolean;
    planMode: boolean;
    onTogglePlan: () => void;
    onPick?: (source: ComposerAttachmentSource, input: HTMLInputElement) => void;
    onSketch?: () => void;
  } = $props();

  let trigger = $state<HTMLButtonElement>();
  let photos = $state<HTMLInputElement>();
  let camera = $state<HTMLInputElement>();
  let documents = $state<HTMLInputElement>();

  function pick(source: ComposerAttachmentSource, input: HTMLInputElement | undefined) {
    if (!onPick || !input) return;
    open = false;
    onPick(source, input);
  }

  async function openSketch() {
    open = false;
    await tick();
    onSketch?.();
  }
</script>

<input bind:this={photos} type="file" accept="image/*" multiple hidden />
<input bind:this={camera} type="file" accept="image/*" capture="environment" hidden />
<input bind:this={documents} type="file" multiple hidden />

{#if layout === 'web'}
  <div class="relative">
    <button
      bind:this={trigger}
      use:foregroundFeedback
      class="flex h-10 w-10 items-center justify-center rounded-full text-text-secondary transition-colors hover:bg-surface-hover data-[foreground-pressed]:bg-surface-active data-[foreground-pressed]:duration-0 md:h-[26px] md:w-[26px] {open
        ? 'bg-surface-selected'
        : ''}"
      title={m.input_more_actions()}
      onclick={() => (open = !open)}
    >
      <Plus data-foreground-tint size={18} strokeWidth={2} class="h-[26px] w-[26px] md:h-[18px] md:w-[18px]" />
    </button>

    <!-- 宽屏允许菜单跨过分栏边缘，避免被聊天列裁切；窄屏仍使用底部抽屉。 -->
    <AdaptivePopover
      isOpen={open}
      label={m.input_more_actions()}
      align="center"
      onClose={() => (open = false)}
      exclude={[trigger]}
      portalAnchor={trigger}
      popoverClass="mb-2 w-max max-w-[calc(100vw-2rem)] min-w-32 p-[var(--menu-inset)]"
      children={plusMenu}
    />
  </div>
{:else}
  <!-- 原生输入栏没有 Web 触发按钮可以作为锚点。 -->
  <AdaptivePopover
    isOpen={open}
    label={m.input_more_actions()}
    presentation="sheet"
    onClose={() => (open = false)}
    children={plusMenu}
  />
{/if}

{#snippet plusMenu(form: AdaptivePopoverForm)}
  {@const attachmentLayout = form === 'sheet' ? 'tiles' : 'list'}
  {@const actions = [
    { id: 'photos', label: m.input_photos(), run: () => pick('photos', photos), icon: photoIcon, enabled: onPick !== undefined },
    { id: 'capture', label: m.input_capture(), run: () => pick('capture', camera), icon: cameraIcon, enabled: onPick !== undefined },
    { id: 'file', label: m.input_add_file(), run: () => pick('file', documents), icon: fileIcon, enabled: onPick !== undefined },
    { id: 'sketch', label: m.sketch_title(), run: openSketch, icon: sketchIcon, enabled: onSketch !== undefined },
  ]}
  <div
    class={attachmentLayout === 'tiles' ? 'grid grid-cols-4 gap-1 pb-2' : 'flex flex-col'}
    role="group"
    aria-label={m.input_attachments()}
  >
    {#each actions as action (action.id)}
      {#if attachmentLayout === 'tiles'}
        {@render attachmentTile(action.label, action.run, action.icon, !action.enabled)}
      {:else}
        <AppListRow class="app-list-row" radius="menu" leadingColor="inherit"
          disabled={!action.enabled} onclick={action.run}>
          {#snippet leading()}{@render action.icon(14)}{/snippet}
          <span class="font-medium">{action.label}</span>
        </AppListRow>
      {/if}
    {/each}
  </div>
  {@render planRow(form)}
{/snippet}

{#snippet planRow(form: AdaptivePopoverForm)}
  <AppListRow
    class="app-list-row"
    radius="menu"
    leadingColor="inherit"
    onActivate={() => {
      onTogglePlan();
      // 抽屉里保留开关的即时反馈，悬浮菜单选完即收起。
      if (form === 'popover') open = false;
    }}
  >
    {#snippet leading()}
      <FilePenLine size={form === 'sheet' ? 18 : 14} class={planMode ? 'text-accent' : ''} />
    {/snippet}
    <span class="font-medium">{m.input_plan_mode()}</span>
    {#snippet trailing()}
      <Switch checked={planMode} label={m.input_toggle_plan_mode()} onChange={onTogglePlan} />
    {/snippet}
  </AppListRow>
{/snippet}

{#snippet attachmentTile(label: string, onclick: () => void, icon: Snippet<[number]>, disabled: boolean)}
  <button
    type="button"
    {onclick}
    {disabled}
    use:foregroundFeedback
    class="flex min-h-16 min-w-0 flex-col items-center justify-center gap-2 rounded-2xl px-1 py-2 text-center text-xs leading-tight font-medium text-text-primary transition-colors hover:bg-surface-hover data-[foreground-pressed]:bg-surface-active disabled:opacity-50"
  >
    {@render icon(22)}
    <span>{label}</span>
  </button>
{/snippet}

{#snippet photoIcon(size: number)}<Images {size} aria-hidden="true" />{/snippet}
{#snippet cameraIcon(size: number)}<Camera {size} aria-hidden="true" />{/snippet}
{#snippet fileIcon(size: number)}<Paperclip {size} aria-hidden="true" />{/snippet}
{#snippet sketchIcon(size: number)}<SvgIcon src={sketchPenIconUrl} {size} data-sketch-glyph="pen" />{/snippet}
