<script lang="ts">
  import type { MockSystemDirectoryPicker } from '$lib/bridge/mock/files/mockSystemDirectoryPicker.svelte';
  import * as m from '$lib/paraglide/messages.js';
  import ProjectDialog from '../login/ProjectDialog.svelte';
  import ProjectDirectoryPicker from '../login/ProjectDirectoryPicker.svelte';

  let { picker }: { picker: MockSystemDirectoryPicker } = $props();
</script>

{#if picker.pending}
  <ProjectDialog title={m.mock_system_directory_picker_title()} kind="directory" onClose={() => picker.finish(null)}>
    <ProjectDirectoryPicker environmentId={null} onSelect={picker.finish} />
  </ProjectDialog>
{/if}
