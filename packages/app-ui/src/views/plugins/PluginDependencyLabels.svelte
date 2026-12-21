<script lang="ts">
  import * as m from '$lib/paraglide/messages.js';
  import { getPluginDisabledReason, type AppPluginListItem, type AppPluginRequirementItem } from '$lib/plugins/appPluginList';

  let { requirements = [], requiredBy = [] }: {
    requirements?: AppPluginListItem['requirements'];
    requiredBy?: readonly string[];
  } = $props();
</script>

{#snippet requirementLine(requirement: AppPluginRequirementItem, label: string)}
  <span class="text-text-secondary">{label}</span>
  <span class="text-text-muted">· {m.plugins_service_provider({ name: requirement.providerName })}</span>
{/snippet}

{#if requirements.length === 1}
  {@const requirement = requirements[0]!}
  <p class="text-xs leading-4">
    {@render requirementLine(requirement, m.plugins_requires_service({ name: requirement.label }))}
  </p>
{:else if requirements.length > 1}
  <section aria-label={m.plugins_required_services()} class="space-y-2">
    <h2 class="text-sm font-semibold text-text-primary">{m.plugins_required_services()}</h2>
    <ul class="m-0 list-none space-y-1 p-0 text-xs leading-4">
      {#each requirements as requirement (requirement.id)}
        <li>{@render requirementLine(requirement, requirement.label)}</li>
      {/each}
    </ul>
  </section>
{/if}
{#if requiredBy.length}
  <p class="mt-0.5 text-xs leading-4 text-text-secondary">
    {getPluginDisabledReason(requiredBy)}
  </p>
{/if}
