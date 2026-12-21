<script lang="ts">
  import { Switch } from '@ririv/shared-kit-svelte';
  import type { AppPluginListItem, ConfigureAppPlugin } from '$lib/plugins/appPluginList';
  import AppPluginImageField from './AppPluginImageField.svelte';
  import AppPluginRangeField from './AppPluginRangeField.svelte';

  let {
    plugin,
    disabled = false,
    onConfigure,
  }: {
    plugin: AppPluginListItem;
    disabled?: boolean;
    onConfigure: ConfigureAppPlugin;
  } = $props();
  const busy = $derived(
    disabled || plugin.state.type === 'activating' || plugin.state.type === 'deactivating',
  );
</script>

<!-- 字段之间只靠留白分组，不再叠加分割线。 -->
<div class="space-y-6">
  {#each plugin.configuration as field (field.key)}
    {#if field.type === 'image'}
      <AppPluginImageField
        {field}
        pluginId={plugin.id}
        {onConfigure}
        showLabel={field.label !== plugin.name}
        disabled={busy}
      />
    {:else if field.type === 'range'}
      <AppPluginRangeField {field} pluginId={plugin.id} {onConfigure} disabled={busy} />
    {:else}
      <div class="flex min-h-12 items-center gap-4">
        <div class="min-w-0 flex-1">
          <div class="text-sm font-medium text-text-primary">{field.label}</div>
          <div class="mt-0.5 text-xs leading-4 text-text-muted">{field.description}</div>
        </div>
        <Switch
          checked={field.value}
          disabled={busy}
          label={field.label}
          onChange={(value: boolean) => onConfigure(plugin.id, field.key, value)}
        />
      </div>
    {/if}
  {/each}
</div>
