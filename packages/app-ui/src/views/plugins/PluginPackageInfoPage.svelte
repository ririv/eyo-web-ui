<script lang="ts">
  import type { PluginPackageInfo } from '$lib/plugins/pluginPackageInfo';
  import * as m from '$lib/paraglide/messages.js';

  let { info }: { info: PluginPackageInfo } = $props();
</script>

{#snippet metadata(label: string, value: string)}
  <dt class="text-text-muted">{label}</dt>
  <dd class="min-w-0 break-words text-text-primary">{value}</dd>
{/snippet}

<article aria-label={m.plugins_package_info_title({ name: info.name })} class="w-full space-y-4">
  <h1 class="break-words text-base font-semibold text-text-primary">{info.name}</h1>
  <div class="selectable-content space-y-4 text-sm">
    {#if info.description}
      <p class="whitespace-pre-wrap break-words leading-relaxed text-text-secondary">{info.description}</p>
    {/if}
    <dl class="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-2">
      {#if info.version}{@render metadata(m.plugins_package_info_version(), info.version)}{/if}
      {#if info.author}{@render metadata(m.plugins_package_info_author(), info.author)}{/if}
      {#if info.license}{@render metadata(m.plugins_package_info_license(), info.license)}{/if}
      {@render metadata(m.plugins_package_info_source(), info.source === 'builtIn'
        ? m.plugins_builtin_packages()
        : m.plugins_package_info_installed())}
    </dl>
  </div>
</article>
