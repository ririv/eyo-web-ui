import { untrack } from "svelte";
import { type NewSessionIntent } from "$lib/types";
import type { ProjectItem, ProjectSettings } from "$lib/appServer/api/projects";
import type { ExecutionEnvironmentSelection } from "$lib/executionProviders/executionEnvironmentSelectionRepository";
import { appView } from "$lib/stores/appState.svelte";
import { settings } from "$lib/stores/settings.svelte";
import { sharedMessageStore } from "$lib/stores/sharedMessageStore.svelte";
import { safeErrorKind } from "@ririv/shared-kit";
import * as m from "$lib/paraglide/messages.js";
import type { AppRuntime } from './appRuntime.svelte';

type ProjectEditorContent =
  | { type: 'create' }
  | { type: 'quickCreate'; environment: ExecutionEnvironmentSelection | null }
  | { type: 'edit'; project: ProjectItem };
type ProjectEditorState =
  | { type: 'closed' }
  | { type: 'open' | 'closing'; id: number; content: ProjectEditorContent };

/** 项目列表、编辑会话和新会话选择共用这一份状态。 */
export function createAppProjects(runtime: AppRuntime, ready: () => boolean) {
  const { client, executionEnvironmentService } = runtime;
  let workspaces = $state<ProjectItem[]>([]);
  let projectEditor = $state.raw<ProjectEditorState>({ type: 'closed' });
  let nextEditorId = 0;
  let newSessionIntent = $state<NewSessionIntent>({ type: 'default' });

  let workspaceSessionRefreshRevision = 0;
  let newSessionSelectionRevision = 0;
  const nextThreadDestination = { type: 'nextThread' } as const;
  const nextThreadEnvironmentId = $derived(
    client.selectedExecutionEnvironment(nextThreadDestination)?.environmentId ?? null,
  );

  $effect(() => {
    const intent = newSessionIntent;
    if (intent.type !== 'project') return;
    const project = workspaces.find((item) => item.id === intent.projectId);
    // 草稿只保留当前环境的项目；不能把另一台机器的项目目录带到新环境。
    if (project && project.environmentId !== nextThreadEnvironmentId) {
      newSessionIntent = { type: 'default' };
    }
  });

  function selectDraftProject(intent: NewSessionIntent) {
    ++newSessionSelectionRevision;
    if (intent.type === 'project' && !workspaces.some(
      (project) => project.id === intent.projectId && project.environmentId === nextThreadEnvironmentId,
    )) return;
    newSessionIntent = intent;
  }

  async function startNewSession(intent: NewSessionIntent, source: 'web' | 'android' = 'web') {
    const revision = ++newSessionSelectionRevision;
    if (intent.type === 'project') {
      const workspace = workspaces.find((item) => item.id === intent.projectId);
      if (!workspace) {
        sharedMessageStore.error(m.project_unavailable());
        return;
      }
      const previousEnvironmentId = nextThreadEnvironmentId;
      if (workspace.environmentId !== previousEnvironmentId) {
        try {
          const selection = await executionEnvironmentService.selectionFor(workspace.environmentId);
          if (revision !== newSessionSelectionRevision || nextThreadEnvironmentId !== previousEnvironmentId) return;
          if (selection) client.selectExecutionEnvironment(nextThreadDestination, selection);
          else client.selectLocalExecutionEnvironment(nextThreadDestination);
        } catch (error) {
          if (revision !== newSessionSelectionRevision) return;
          sharedMessageStore.error(m.workspace_environment_unavailable());
          console.error('选择工作区执行环境失败', safeErrorKind(error));
          return;
        }
      }
    } else if (client.selectedExecutionEnvironment(nextThreadDestination)?.reconnect.type === 'platformProvider') {
      // 从同机执行器的旧项目离开时，空白会话不沿用该项目的执行器选择。
      client.selectLocalExecutionEnvironment(nextThreadDestination);
    }
    newSessionIntent = intent;
    client.navigation.openDraft(source);
    appView.switchToChat(source === 'android');
  }

  function editProject(id: string) {
    const project = workspaces.find((item) => item.id === id);
    if (project) openEditor({ type: 'edit', project });
  }

  function openEditor(content: ProjectEditorContent) {
    projectEditor = { type: 'open', id: ++nextEditorId, content };
  }

  function closeEditor(id: number, mode: 'animate' | 'noSurface') {
    if (projectEditor.type !== 'open' || projectEditor.id !== id) return;
    projectEditor = mode === 'animate' ? { ...projectEditor, type: 'closing' } : { type: 'closed' };
  }

  function finishEditorClose(id: number) {
    if (projectEditor.type === 'closing' && projectEditor.id === id) projectEditor = { type: 'closed' };
  }

  async function saveProject(settings: ProjectSettings, id?: string) {
    const editor = projectEditor;
    const saved = await (id ? client.updateProject({ ...settings, id }) : client.createProject(settings));
    workspaces = id
      ? workspaces.map((project) => project.id === id ? saved : project)
      : [...workspaces.filter((project) => project.id !== saved.id), saved];
    if (projectEditor.type === 'open' && (
      (projectEditor.content.type === 'edit' && projectEditor.content.project.id === saved.id) ||
      (projectEditor === editor && editor.content.type === 'create')
    )) {
      projectEditor = { ...projectEditor, content: { type: 'edit', project: saved } };
    }
    if (editor.type === 'open' && editor.content.type === 'quickCreate' && projectEditor === editor &&
      client.navigation.activeThreadId === null && saved.environmentId === nextThreadEnvironmentId) {
      selectDraftProject({ type: 'project', projectId: saved.id });
    }
    return saved;
  }

  async function removeWorkspace(id: string) {
    try {
      await client.deleteProject(id);
      workspaces = workspaces.filter((project) => project.id !== id);
      if (newSessionIntent.type === 'project' && newSessionIntent.projectId === id) {
        newSessionIntent = { type: 'default' };
      }
      await refreshWorkspaceSessions(++workspaceSessionRefreshRevision);
    } catch (error) {
      sharedMessageStore.error(error instanceof Error ? error.message : m.project_unavailable());
    }
  }

  $effect(() => {
    if (!ready()) return;
    let revision = 0;
    const refresh = () => {
      const requested = ++revision;
      void client.listProjects()
        .then((projects) => { if (requested === revision) workspaces = projects; })
        .catch(() => { if (requested === revision) sharedMessageStore.error(m.project_unavailable()); });
    };
    const unsubscribe = client.onProjectsChanged(refresh);
    untrack(refresh);
    return () => { revision++; unsubscribe(); };
  });

  async function refreshWorkspaceSessions(revision: number) {
    try {
      const items = await client.listSessionItems();
      if (revision !== workspaceSessionRefreshRevision) return;
      client.replaceWorkspaceSessionItems(items);
    } catch (error) {
      if (revision !== workspaceSessionRefreshRevision) return;
      console.error('加载工作区会话失败', safeErrorKind(error));
      sharedMessageStore.error(m.workspace_sessions_load_failed());
    }
  }

  $effect(() => {
    if (!ready()) return;
    const revision = ++workspaceSessionRefreshRevision;
    void refreshWorkspaceSessions(revision);
  });

  return {
    get workspaces() { return workspaces; },
    get newSessionIntent() { return newSessionIntent; },
    get projectEditor() { return projectEditor; },
    openCreate() { openEditor({ type: 'create' }); },
    openQuickCreate() {
      openEditor({ type: 'quickCreate', environment: client.selectedExecutionEnvironment(nextThreadDestination) });
    },
    closeEditor, finishEditorClose,
    selectDraftProject, startNewSession, editProject, saveProject, removeWorkspace,
  };
}

export type AppProjects = ReturnType<typeof createAppProjects>;
