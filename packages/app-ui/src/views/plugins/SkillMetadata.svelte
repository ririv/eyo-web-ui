<script lang="ts">
  import type { SkillDocumentMetadata } from '$lib/skillDocument';
  import * as m from '$lib/paraglide/messages.js';

  let { metadata }: { metadata: SkillDocumentMetadata } = $props();

  function customLabel(key: string): string {
    switch (key) {
      case 'author':
        return m.plugins_package_info_author();
      case 'version':
        return m.plugins_package_info_version();
      default:
        return key;
    }
  }
</script>

{#snippet field(label: string, value: string)}
  <dt class="wrap-anywhere text-text-muted">{label}</dt>
  <dd class="min-w-0 wrap-anywhere whitespace-pre-wrap text-text-secondary">{value}</dd>
{/snippet}

<dl
  class="selectable-content grid grid-cols-[minmax(0,6.5rem)_minmax(0,1fr)] gap-x-3 gap-y-1.5 text-sm"
>
  {#if metadata.license}
    {@render field(m.plugins_package_info_license(), metadata.license)}
  {/if}
  {#if metadata.compatibility}
    {@render field(m.plugins_skill_compatibility(), metadata.compatibility)}
  {/if}
  {#each metadata.custom as { key, value } (key)}
    {@render field(customLabel(key), value)}
  {/each}
  {#if metadata.declaredTools}
    {@render field(m.plugins_skill_declared_tools(), metadata.declaredTools)}
  {/if}
</dl>
