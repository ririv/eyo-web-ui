<script lang="ts">
  import { systemTextInput } from '$lib/actions/systemTextInput';
  import { getContext, untrack } from 'svelte';
  import { ChevronLeft, Folder, X } from '@lucide/svelte';
  import { SvgIcon, folderAddIconUrl } from '@ririv/icons';
  import { BRIDGE_CONTEXT_KEY, type BridgeClient } from '$lib/appServer';
  import type { ProjectItem, ProjectSettings } from '$lib/appServer/api/projects';
  import type { ExecutionEnvironmentSelection } from '$lib/executionProviders/executionEnvironmentSelectionRepository';
  import { APP_ACTION_CONTROL_CLASS, APP_ICON_DANGER_CONTROL_CLASS } from '$lib/styles/appControls';
  import { projectNameFromDirectory } from '$lib/workspaces/projectName';
  import { appPlatform } from '$lib/stores/appPlatform.svelte';
  import ProjectDialog from './ProjectDialog.svelte';
  import ProjectDirectoryPicker from './ProjectDirectoryPicker.svelte';
  import ProjectEnvironmentSelect from './ProjectEnvironmentSelect.svelte';
  import { createLocalProjectDirectory } from './localProjectDirectory.svelte';
  import ProjectDirectoryFeedback from './ProjectDirectoryFeedback.svelte';
  import * as m from '$lib/paraglide/messages.js';

  let { isOpen = true, project, onSave, onClose, onAfterClose }: {
    isOpen?: boolean;
    project?: ProjectItem;
    onSave: (settings: ProjectSettings, id?: string) => Promise<ProjectItem>;
    onClose: () => void;
    onAfterClose?: () => void;
  } = $props();
  const bridge = getContext<BridgeClient>(BRIDGE_CONTEXT_KEY);
  const initialEnvironment = untrack(() => bridge.selectedExecutionEnvironment({ type: 'nextThread' }));
  const row = 'flex min-h-10 w-full items-center gap-2 rounded-list-row px-2';
  const saved = $derived(project);
  let draftEnvironment = $state<ExecutionEnvironmentSelection | null>(
    initialEnvironment?.reconnect.type === 'manual' ? initialEnvironment : null,
  );
  const draft = $derived<ProjectSettings>({
    name: '', environmentId: draftEnvironment?.environmentId ?? null, path: '', roots: [],
  });
  let directoryStep = $state<'list' | 'browse' | 'saving'>('list');
  const directory = createLocalProjectDirectory(bridge, {
    isAndroid: () => appPlatform.os === 'android',
    onSelect: add,
  });
  const directoryBusy = $derived(directory.busy || directoryStep === 'saving');
  let error = $state('');
  const current = $derived(saved ?? draft);
  let nameDraft = $state<string | null>(null);
  const name = $derived(nameDraft ?? current.name);
  const title = $derived(saved ? m.project_edit() : m.project_create());
  const environmentName = $derived(draftEnvironment?.environmentId === current.environmentId
    ? draftEnvironment?.displayName : undefined);

  async function close() {
    if (directoryBusy) return;
    if (directoryStep === 'browse') { directoryStep = 'list'; return; }
    if (await saveName()) onClose();
  }

  let writes = Promise.resolve();
  let nameWrite: { value: string; result: Promise<boolean> } | undefined;

  // 离开名称框后可能立即点目录操作，串行写入，后一个操作从最新项目读取其余字段。
  function write(update: () => Promise<void>) {
    const result = writes.then(async () => {
      error = '';
      try {
        await update();
        return true;
      } catch (cause) {
        error = cause instanceof Error ? cause.message : String(cause);
        return false;
      }
    });
    writes = result.then(() => {});
    return result;
  }

  function saveName(): Promise<boolean> {
    const value = nameDraft;
    if (!saved || value === null) return Promise.resolve(true);
    if (nameWrite?.value === value) return nameWrite.result;
    const result = write(async () => {
      const project = saved;
      if (!project) return;
      const name = value.trim() || projectNameFromDirectory(project.path);
      if (name !== project.name) await onSave({ ...project, name }, project.id);
      if (nameDraft === value) nameDraft = null;
    });
    nameWrite = { value, result };
    void result.then(() => { if (nameWrite?.result === result) nameWrite = undefined; });
    return result;
  }

  async function updateDirectory(change: Pick<ProjectSettings, 'path' | 'roots'>) {
    if (directoryStep === 'saving') return;
    directoryStep = 'saving';
    await write(async () => {
      const project = saved;
      const settings = { ...(project ?? draft), ...change, roots: [...change.roots] };
      if (!project) settings.name = name.trim() || projectNameFromDirectory(change.path);
      await onSave(settings, project?.id);
      if (!project) nameDraft = null;
    });
    directoryStep = 'list';
  }

  function add(path: string) {
    if (current.roots.includes(path)) { directoryStep = 'list'; return; }
    void updateDirectory({ path: current.path || path, roots: [...current.roots, path] });
  }

  function openDirectoryPicker() {
    if (directoryStep !== 'list' || directoryBusy) return;
    error = '';
    if (current.environmentId !== null) {
      directoryStep = 'browse';
      return;
    }
    if (!bridge.supportsSystemDirectoryPicker()) {
      error = m.project_folder_pick_failed();
      return;
    }
    void directory.pick();
  }
</script>

<ProjectDialog {isOpen} {title} onClose={close} {onAfterClose} kind={directoryStep === 'browse' ? 'directory' : 'form'}>
  {#if directoryStep === 'browse'}
    <button type="button" class="{APP_ACTION_CONTROL_CLASS} shrink-0" onclick={close}>
      <ChevronLeft size={16} />{m.common_back()}
    </button>
    <ProjectDirectoryPicker environmentId={current.environmentId} {environmentName} onSelect={add} />
  {:else}
    <div class="px-2 pt-1">
      <input use:systemTextInput={{ onConfirmed: () => { void saveName(); } }} class="block w-full rounded-control border border-border-subtle bg-surface-base px-2 py-1.5 text-base text-text-primary placeholder:text-input-placeholder"
        aria-label={m.project_name()}
        placeholder={current.path ? projectNameFromDirectory(current.path) : m.project_name_placeholder()}
        value={name} disabled={directoryBusy} oninput={(event) => (nameDraft = event.currentTarget.value)}
        onblur={() => void saveName()}
        onkeydown={(event) => {
          if (saved && event.key === 'Enter' && !event.isComposing && event.keyCode !== 229) {
            event.preventDefault();
            event.currentTarget.blur();
          }
        }} />
    </div>
    {#if !saved}
      <div class="px-2 pt-1 [--settings-group-inline-inset:0px]">
        <ProjectEnvironmentSelect selection={draftEnvironment} disabled={directoryBusy} onSelect={(selection) => {
          draftEnvironment = selection;
          directory.clear();
          error = '';
        }} />
      </div>
    {/if}
    <h3 class="px-2 pt-5 pb-1.5 text-xs font-medium text-text-muted">{m.working_directory_selector_label()}</h3>
    <ul class="m-0 list-none p-0">
      {#each current.roots as path (path)}
        <li class={row}>
          <Folder size={16} class="shrink-0 text-text-secondary" />
          <span class="min-w-0 flex-1 text-sm [overflow-wrap:anywhere]">{path}</span>
          {#if path === current.path}
            <span class="rounded-full bg-surface-hover px-2 py-0.5 text-xs">{m.thread_workspaces_default_badge()}</span>
          {:else}
            <button type="button" class={APP_ACTION_CONTROL_CLASS} disabled={directoryBusy}
              onclick={() => void updateDirectory({ path, roots: current.roots })}>{m.thread_workspaces_set_default()}</button>
            <button type="button" class={APP_ICON_DANGER_CONTROL_CLASS}
              disabled={directoryBusy} aria-label={m.thread_workspaces_remove({ path })}
              onclick={() => void updateDirectory({ path: current.path, roots: current.roots.filter((item) => item !== path) })}><X size={16} /></button>
          {/if}
        </li>
      {/each}
      {#if directory.state.type === 'idle'}
        <li><button type="button" class={`${row} text-start text-sm text-text-secondary enabled:hover:bg-surface-hover`}
          disabled={directoryBusy} onclick={openDirectoryPicker}>
          <SvgIcon src={folderAddIconUrl} size={16} />{m.thread_workspaces_add()}
        </button></li>
      {/if}
    </ul>
    <ProjectDirectoryFeedback {directory} />
    {#if error}<p class="px-2 py-1 text-sm text-status-error" role="alert">{error}</p>{/if}
    {#if directoryStep === 'saving'}
      <p class="px-2 py-1 text-xs text-text-muted" role="status">{m.settings_saving()}</p>
    {/if}
  {/if}
</ProjectDialog>
