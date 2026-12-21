<script lang="ts">
  import { getContext } from 'svelte';
  import { BRIDGE_CONTEXT_KEY, type BridgeClient } from '$lib/appServer';
  import { Switch } from '@ririv/shared-kit-svelte';
  import type { SkillDetailInfo } from '$lib/skills';
  import type { TabContentDirection } from '$lib/navigation/tabContentMotion';
  import { sharedMessageStore } from '$lib/stores/sharedMessageStore.svelte';
  import SkillIcon from '$lib/components/skills/SkillIcon.svelte';
  import PluginListRow from './PluginListRow.svelte';
  import PluginList from './PluginList.svelte';
  import PluginTabToolbar from './PluginTabToolbar.svelte';
  import SkillDetail from './SkillDetail.svelte';
  import SkillRowTitle from './SkillRowTitle.svelte';
  import type { skillsCatalogFor } from '$lib/plugins/skillsCatalog.svelte';
  import * as m from '$lib/paraglide/messages.js';
  import { appView } from '$lib/stores/appState.svelte';

  const bridge = getContext<BridgeClient>(BRIDGE_CONTEXT_KEY);

  let { path, catalog, searchQuery = $bindable(), listDirection }: {
    path: string | null;
    catalog: ReturnType<typeof skillsCatalogFor>;
    searchQuery: string;
    listDirection?: TabContentDirection;
  } = $props();

  const normalizedSearchQuery = $derived(searchQuery.trim().toLowerCase());
  const filteredSkills = $derived.by(() => {
    if (catalog.state.type !== 'ready') return [];
    const { skills } = catalog.state;
    return normalizedSearchQuery
      ? skills.filter((skill) =>
          [skill.displayName, skill.description].some((text) =>
            text.toLowerCase().includes(normalizedSearchQuery),
          ),
        )
      : skills;
  });
  const selectedSkill = $derived(
    path !== null && catalog.state.type === 'ready'
      ? catalog.state.skills.find((skill) => skill.path === path)
      : undefined,
  );

  function skillDescriptionPreview(description: string) {
    return description.replace(/\s+/g, ' ').trim();
  }

  async function handleToggleSkill(skill: SkillDetailInfo, enabled: boolean) {
    try {
      await bridge.skillsConfigWrite({ path: skill.path }, enabled);
      skill.enabled = enabled;
    } catch (e) {
      console.error('Failed to toggle skill', e);
      skill.enabled = !enabled;
      sharedMessageStore.error(m.plugins_toggle_skill_failed());
    }
  }
</script>

{#if selectedSkill}
  <SkillDetail skill={selectedSkill} onToggle={handleToggleSkill} />
{:else if path === null}
  <div class="space-y-4">
    <PluginTabToolbar bind:value={searchQuery} placeholder={m.plugins_search_skills()} />

    <PluginList label={m.plugins_tabs_skills()} direction={listDirection}>
      {#if catalog.state.type === 'idle' || catalog.state.type === 'loading'}
        {#each Array(5) as _, i (i)}
          <div class="h-14 animate-pulse rounded-list-row bg-surface-muted"></div>
        {/each}
      {:else if catalog.state.type === 'failed'}
        <div class="px-3 py-8 text-center text-sm text-text-muted">
          {m.plugins_load_skills_failed()}
        </div>
      {:else if filteredSkills.length === 0}
        <div class="px-3 py-8 text-center text-sm text-text-muted">
          {normalizedSearchQuery ? m.plugins_no_matching_skills() : m.plugins_no_skills()}
        </div>
      {:else}
        {#each filteredSkills as skill (skill.path)}
          <PluginListRow
            onclick={() => appView.openPluginDetail('skills', skill.path)}
            ariaLabel={m.plugins_open_skill_details({ name: skill.displayName })}
          >
            {#snippet leading()}
              <SkillIcon
                src={skill.iconSrc}
                brandColor={skill.brandColor}
                label={skill.displayName}
                size={skill.iconSrc ? 32 : 20}
                presentation="plain"
              />
            {/snippet}

            <div class="min-w-0">
              <SkillRowTitle {skill} />
              {#if skillDescriptionPreview(skill.description)}
                <p
                  class="mt-0.5 truncate text-xs leading-4 text-text-muted"
                  title={skill.description}
                >
                  {skillDescriptionPreview(skill.description)}
                </p>
              {/if}
            </div>

            {#snippet trailing()}
              <Switch
                checked={skill.enabled === true}
                label={m.plugins_toggle_skill({ name: skill.displayName })}
                onChange={(checked: boolean) => handleToggleSkill(skill, checked)}
              />
            {/snippet}
          </PluginListRow>
        {/each}
      {/if}
    </PluginList>
  </div>
{:else if catalog.state.type === 'idle' || catalog.state.type === 'loading'}
  <p role="status" class="text-sm text-text-muted">{m.plugins_skill_loading()}</p>
{:else if catalog.state.type === 'failed'}
  <p role="alert" class="text-sm text-text-muted">{m.plugins_load_skills_failed()}</p>
{/if}
