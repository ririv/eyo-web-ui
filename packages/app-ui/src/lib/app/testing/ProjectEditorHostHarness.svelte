<script lang="ts">
  import { untrack } from 'svelte';
  import AppProjectEditorHost from '../AppProjectEditorHost.svelte';
  import { createAppProjects } from '../appProjects.svelte';
  import type { AppRuntime } from '../appRuntime.svelte';

  let { runtime }: { runtime: AppRuntime } = $props();
  export const projects = createAppProjects(untrack(() => runtime), () => false);
</script>

<AppProjectEditorHost {projects} />
