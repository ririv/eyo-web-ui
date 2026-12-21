<script lang="ts">
  import type { AgentPluginContents } from '$lib/plugins/agentPluginPackages';
  import { Settings } from '@lucide/svelte';
  import { IconButton } from '@ririv/shared-kit-svelte';
  import * as m from '$lib/paraglide/messages.js';

  let { skills = [], unreadableSkills = 0, mcpServers = [], appExtensions = [], onOpenExtension }: {
    skills?: AgentPluginContents['skills'];
    unreadableSkills?: number;
    mcpServers?: AgentPluginContents['mcpServers'];
    appExtensions?: readonly string[];
    onOpenExtension?: () => void;
  } = $props();
</script>

<div class="space-y-6">
  {#if skills.length > 0 || unreadableSkills > 0}
    <section class="space-y-2" aria-label={m.plugins_tabs_skills()}>
      <h2 class="text-sm font-semibold text-text-primary">{m.plugins_tabs_skills()}</h2>
      <ul class="space-y-2">
        {#each skills as skill}
          <li class="selectable-content min-w-0 py-1">
            <span class="break-words text-sm font-medium text-text-primary">{skill.name}</span>
            <p class="break-words text-xs leading-5 text-text-muted">{skill.description}</p>
          </li>
        {/each}
      </ul>
      {#if unreadableSkills > 0}
        <p class="text-xs text-text-muted">{m.plugins_package_unreadable_skills({ count: unreadableSkills })}</p>
      {/if}
    </section>
  {/if}
  {#if mcpServers.length > 0}
    <section class="space-y-2" aria-label={m.plugins_tabs_mcp()}>
      <h2 class="text-sm font-semibold text-text-primary">{m.plugins_tabs_mcp()}</h2>
      <ul class="selectable-content space-y-2 text-sm">
        {#each mcpServers as server (server)}
          <li class="break-words py-1">{server}</li>
        {/each}
      </ul>
    </section>
  {/if}
  {#if appExtensions.length > 0}
    <section class="space-y-2" aria-label={m.plugins_package_app_extension()}>
      <h2 class="text-sm font-semibold text-text-primary">{m.plugins_package_app_extension()}</h2>
      <ul class="space-y-1">
        {#each appExtensions as name}
          <li class="flex min-w-0 items-center justify-between gap-3">
            <span class="min-w-0 break-words text-sm text-text-primary">{name}</span>
            <IconButton title={m.plugins_extensions_open_settings()} onclick={onOpenExtension}>
              <Settings size={17} />
            </IconButton>
          </li>
        {/each}
      </ul>
    </section>
  {/if}
</div>
