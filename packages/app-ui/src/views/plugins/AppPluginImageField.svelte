<script lang="ts">
  import {
    parseAppPluginImageSource,
    saveAppPluginImage,
    deleteAppPluginImage,
    type AppPluginImageSource,
  } from '@ririv/app-plugin-runtime';
  import { safeErrorKind } from '@ririv/shared-kit';
  import type {
    AppPluginImageConfigurationItem,
    ConfigureAppPlugin,
  } from '$lib/plugins/appPluginList';
  import SettingsInput from '../settings/components/SettingsInput.svelte';
  import { Button } from '@ririv/shared-kit-svelte';
  import { Link, Trash2, Check } from '@lucide/svelte';
  import AppPluginImagePreview from './AppPluginImagePreview.svelte';
  import * as m from '$lib/paraglide/messages.js';

  let {
    field,
    pluginId,
    onConfigure,
    disabled = false,
    showLabel = true,
  }: {
    field: AppPluginImageConfigurationItem;
    pluginId: string;
    onConfigure: ConfigureAppPlugin;
    disabled?: boolean;
    showLabel?: boolean;
  } = $props();
  const id = $props.id();
  let url = $derived(field.value.type === 'url' ? field.value.url : '');
  let fileInput: HTMLInputElement;
  let editor = $state<'closed' | 'url'>('closed');
  let uiState = $state<{ type: 'idle' } | { type: 'saving' } | { type: 'error'; message: string }>({
    type: 'idle',
  });
  let busy = $derived(disabled || uiState.type === 'saving');

  async function save(source: AppPluginImageSource): Promise<boolean> {
    const saved = await onConfigure(pluginId, field.key, source);
    if (!saved) throw new Error(m.plugin_image_save_failed());
    return saved;
  }

  async function applyUrl() {
    uiState = { type: 'saving' };
    try {
      let source: AppPluginImageSource;
      try {
        source = parseAppPluginImageSource({ type: 'url', url: url.trim() });
      } catch {
        throw new Error(m.plugin_image_invalid_url());
      }
      await save(source);
      editor = 'closed';
      uiState = { type: 'idle' };
    } catch (error) {
      console.error('保存插件图片网址失败', safeErrorKind(error));
      uiState = {
        type: 'error',
        message: error instanceof Error ? error.message : m.plugin_image_save_failed(),
      };
    }
  }

  async function chooseFile(event: Event) {
    const input = event.currentTarget as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    uiState = { type: 'saving' };
    let assetId: string | undefined;
    try {
      if (!file.type.startsWith('image/')) throw new Error('不是图片文件');
      // 先验证可解码性，再持久保存；不把临时 Blob 地址写入配置。
      const preview = URL.createObjectURL(file);
      try {
        const image = new Image();
        image.src = preview;
        await image.decode();
      } finally {
        URL.revokeObjectURL(preview);
      }
      assetId = await saveAppPluginImage(file);
      await save({ type: 'local', assetId, name: file.name });
      assetId = undefined;
      uiState = { type: 'idle' };
    } catch (error) {
      if (assetId)
        await deleteAppPluginImage(assetId).catch((cleanupError) =>
          console.error('清理未保存图片失败', cleanupError),
        );
      console.error('保存插件本地图片失败', safeErrorKind(error));
      uiState = { type: 'error', message: m.plugin_image_file_failed() };
    }
  }

  async function clear() {
    uiState = { type: 'saving' };
    try {
      await save({ type: 'none' });
      uiState = { type: 'idle' };
    } catch {
      uiState = { type: 'error', message: m.plugin_image_save_failed() };
    }
  }
</script>

<div class="space-y-3">
  {#if showLabel}<div class="text-sm font-medium text-text-primary">{field.label}</div>{/if}
  <!-- 预览区即本地图片的选择入口，不再额外放一个同义按钮。 -->
  <AppPluginImagePreview source={field.value} disabled={busy} onChoose={() => fileInput.click()} />
  <div class="flex min-w-0 items-center gap-2">
    <p
      class="selectable-content min-w-0 flex-1 truncate text-xs text-text-muted"
      title={field.value.type === 'local'
        ? field.value.name
        : field.value.type === 'url'
          ? field.value.url
          : undefined}
    >
      {field.value.type === 'local'
        ? m.plugin_image_local({ name: field.value.name })
        : field.value.type === 'url'
          ? field.value.url
          : m.plugin_image_none()}
    </p>
    <Button
      variant="subtle"
      disabled={busy}
      onclick={() => (editor = editor === 'url' ? 'closed' : 'url')}
      class="min-h-11 shrink-0"
    >
      <Link size={16} class="shrink-0" /><span>{m.plugin_image_url()}</span>
    </Button>
    {#if field.value.type !== 'none'}
      <Button
        variant="subtle"
        disabled={busy}
        onclick={clear}
        title={m.plugin_image_clear()}
        class="min-h-11 shrink-0"
      >
        <Trash2 size={16} /><span class="sr-only">{m.plugin_image_clear()}</span>
      </Button>
    {/if}
  </div>
  {#if editor === 'url'}
    <form
      class="space-y-3 rounded-card bg-surface-muted p-3"
      onsubmit={(event) => {
        event.preventDefault();
        void applyUrl();
      }}
    >
      <label for={id} class="text-xs font-medium text-text-secondary">{m.plugin_image_url()}</label>
      <SettingsInput
        {id}
        value={url}
        placeholder="https://…"
        disabled={busy}
        onInput={(value) => (url = value)}
      />
      <div class="flex justify-end">
        <Button type="submit" variant="secondary" disabled={busy || !url.trim()} class="min-h-11"
          ><Check size={16} /><span>{m.plugin_image_apply_url()}</span></Button
        >
      </div>
    </form>
  {/if}
  <input
    bind:this={fileInput}
    type="file"
    accept="image/*"
    class="hidden"
    tabindex="-1"
    aria-label={m.plugin_image_choose_file()}
    onchange={chooseFile}
  />
  {#if uiState.type === 'saving'}
    <p role="status" class="text-xs text-text-muted">{m.plugin_image_saving()}</p>
  {:else if uiState.type === 'error'}
    <p role="alert" class="text-xs text-text-secondary">{uiState.message}</p>
  {/if}
  <p class="text-xs leading-5 text-text-muted">{field.description}</p>
</div>
