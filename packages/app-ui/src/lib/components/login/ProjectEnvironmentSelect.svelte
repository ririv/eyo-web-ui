<script lang="ts">
  import { getContext, onMount } from 'svelte';
  import { StyledSelect } from '@ririv/shared-kit-svelte';
  import { EXECUTION_ENVIRONMENT_SERVICE_CONTEXT_KEY, type ExecutionEnvironmentService } from '$lib/executionProviders/executionEnvironmentService';
  import { executionEnvironmentSelection, listConversationEnvironmentChoices } from '$lib/executionProviders/executionEnvironmentChoices';
  import type { ExecutionEnvironmentSelection } from '$lib/executionProviders/executionEnvironmentSelectionRepository';
  import SettingsField from '../../../views/settings/components/SettingsField.svelte';
  import * as m from '$lib/paraglide/messages.js';

  let { selection, disabled, onSelect }: {
    selection: ExecutionEnvironmentSelection | null;
    disabled: boolean;
    onSelect: (selection: ExecutionEnvironmentSelection | null) => void;
  } = $props();

  const service = getContext<ExecutionEnvironmentService>(EXECUTION_ENVIRONMENT_SERVICE_CONTEXT_KEY);
  const profileSnapshot = service.profileSnapshot;
  const id = $props.id();
  const sources = $derived({ profiles: $profileSnapshot, connectedProviders: [], availableProviders: [] });
  const choices = $derived(listConversationEnvironmentChoices(sources));
  const value = $derived(selection?.environmentId ?? 'local');
  const options = $derived.by(() => {
    const listed = choices.map(({ environmentId, displayName }) => ({ id: environmentId, label: displayName }));
    // 读取配置前，仍显示项目草稿中已经明确选中的目标名称。
    if (selection && !listed.some((option) => option.id === selection.environmentId))
      listed.push({ id: selection.environmentId, label: selection.displayName });
    return listed;
  });
  let discovery = $state<'loading' | 'ready' | 'failed'>('loading');

  onMount(() => {
    let active = true;
    void service.listProfiles().then(
      () => { if (active) discovery = 'ready'; },
      () => { if (active) discovery = 'failed'; },
    );
    return () => { active = false; };
  });

  function choose(id: string) {
    if (id === value) return;
    const choice = choices.find((item) => item.environmentId === id);
    if (choice) onSelect(executionEnvironmentSelection(choice, sources));
  }
</script>

<SettingsField {id} label={m.execution_environment_selector_label()}
  error={discovery === 'failed' ? m.workspace_environment_unavailable() : undefined}>
  <StyledSelect {id} {value} {options} {disabled} onSelect={choose} />
</SettingsField>
