<script lang="ts">
  import type { AppPluginConfigurationItem, ConfigureAppPlugin } from '$lib/plugins/appPluginList';
  let {
    field,
    pluginId,
    onConfigure,
    disabled,
  }: {
    field: Extract<AppPluginConfigurationItem, { type: 'range' }>;
    pluginId: string;
    onConfigure: ConfigureAppPlugin;
    disabled: boolean;
  } = $props();
  const id = $props.id();
  let value = $derived(field.value);
  // 拖动时只更新读数，松手提交一次，避免连续卸载和重装插件。
  async function commit() {
    if (!(await onConfigure(pluginId, field.key, value))) value = field.value;
  }
</script>

<div class="space-y-3">
  <div class="flex items-center justify-between gap-3">
    <label for={id} class="text-sm font-medium text-text-primary">{field.label}</label>
    <output for={id} class="text-sm text-text-secondary tabular-nums">{value}{field.unit}</output>
  </div>
  <input
    {id}
    type="range"
    min={field.min}
    max={field.max}
    step={field.step}
    bind:value
    {disabled}
    onchange={commit}
    class="h-8 w-full cursor-pointer accent-text-secondary disabled:opacity-50"
  />
  <p class="text-xs leading-5 text-text-muted">{field.description}</p>
</div>
