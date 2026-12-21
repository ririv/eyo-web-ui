<script lang="ts">
  import { getContext } from 'svelte';
  import { BRIDGE_CONTEXT_KEY, type BridgeClient } from '$lib/appServer';
  import { EXECUTION_ENVIRONMENT_SERVICE_CONTEXT_KEY, type ExecutionEnvironmentService } from '$lib/executionProviders/executionEnvironmentService';
  import * as m from '$lib/paraglide/messages.js';
  import WorkingDirectorySelector from '../chat/input/target/WorkingDirectorySelector.svelte';

  let { environmentId, environmentName, initialPath, onSelect }: {
    environmentId: string | null;
    environmentName?: string;
    initialPath?: string;
    onSelect: (path: string) => void;
  } = $props();

  const bridge = getContext<BridgeClient>(BRIDGE_CONTEXT_KEY);
  const environments = getContext<ExecutionEnvironmentService>(EXECUTION_ENVIRONMENT_SERVICE_CONTEXT_KEY);
  const destination = { type: 'nextThread' } as const;
  const label = $derived(environmentId === null
    ? m.execution_environment_local()
    : environmentName ?? m.execution_environment_selector_label());

  async function browse(path?: string) {
    const id = environmentId;
    if (id === null) return bridge.readDirectory(null, path);
    const selection = await environments.selectionFor(id);
    if (!selection || selection.environmentId !== id) throw new Error(m.workspace_environment_unavailable());
    return bridge.browseExternalWorkingDirectory(selection, path ?? null);
  }
</script>

<WorkingDirectorySelector
  {destination}
  {environmentId}
  environmentName={label}
  workspaces={[]}
  selectedPath={null}
  onSelect={() => {}}
  onAddWorkspace={onSelect}
  browser={{ type: 'inline', read: browse, initialPath }}
/>
