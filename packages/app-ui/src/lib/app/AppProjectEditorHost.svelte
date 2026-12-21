<script lang="ts">
  import ProjectEditor from "$lib/components/login/ProjectEditor.svelte";
  import QuickProjectCreate from "$lib/components/login/QuickProjectCreate.svelte";
  import type { AppProjects } from './appProjects.svelte';

  let { projects }: { projects: AppProjects } = $props();
  const projectEditor = $derived(projects.projectEditor);
</script>

{#each projectEditor.type === 'closed' ? [] : [projectEditor] as editor (editor.id)}
  {#if editor.content.type === 'quickCreate'}
    <QuickProjectCreate
      isOpen={editor.type === 'open'}
      environment={editor.content.environment}
      onCreate={projects.saveProject}
      onClose={(mode) => projects.closeEditor(editor.id, mode)}
      onAfterClose={() => projects.finishEditorClose(editor.id)}
    />
  {:else}
    <ProjectEditor
      isOpen={editor.type === 'open'}
      project={editor.content.type === 'edit' ? editor.content.project : undefined}
      onSave={projects.saveProject}
      onClose={() => projects.closeEditor(editor.id, 'animate')}
      onAfterClose={() => projects.finishEditorClose(editor.id)}
    />
  {/if}
{/each}
