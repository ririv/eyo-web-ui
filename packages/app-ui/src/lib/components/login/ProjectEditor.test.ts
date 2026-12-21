// @vitest-environment jsdom
import { beforeEach, expect, it, vi } from 'vitest';
import { flushSync, mount, unmount } from 'svelte';
import { SvelteMap } from 'svelte/reactivity';
import { readable } from 'svelte/store';
import { BRIDGE_CONTEXT_KEY } from '$lib/appServer';
import type { ProjectItem, ProjectSettings } from '$lib/appServer/api/projects';
import { EXECUTION_ENVIRONMENT_SERVICE_CONTEXT_KEY } from '$lib/executionProviders/executionEnvironmentService';
import { appPlatform } from '$lib/stores/appPlatform.svelte';
import { MockSystemPermissions } from '$lib/bridge/mock/platform/systemPermissions';
import * as m from '$lib/paraglide/messages.js';
import ProjectEditor from './ProjectEditor.svelte';

beforeEach(() => appPlatform.set('macos'));

it.each([
  { wide: true, environment: null, path: '/work/Frontend', expectedName: 'Frontend' },
  {
    wide: false,
    environment: { environmentId: 'ssh:demo', displayName: 'Demo SSH', reconnect: { type: 'manual' } },
    path: '/',
    expectedName: m.project_untitled(),
  },
])('按项目环境选择目录，名称留空也能创建并继续添加目录（桌面弹窗：$wide）', async ({ wide, environment, path, expectedName }) => {
  vi.stubGlobal('matchMedia', () => ({ matches: wide, addEventListener: vi.fn(), removeEventListener: vi.fn() }));
  const listing = { path, parent: null, entries: [] };
  const nextPath = '/extra';
  let directoryToChoose = listing;
  const readDirectory = vi.fn(async () => directoryToChoose);
  const browseExternalWorkingDirectory = vi.fn(async () => directoryToChoose);
  const pickDirectory = vi.fn(async () => directoryToChoose.path);
  const projects = new SvelteMap<string, ProjectItem>();
  const onSave = vi.fn(async (settings: ProjectSettings, id?: string) => {
    const updated = { ...settings, id: id ?? 'new-project' };
    projects.set(updated.id, updated);
    return updated;
  });
  const onClose = vi.fn();
  const host = document.body.appendChild(document.createElement('div'));
  const component = mount(ProjectEditor, {
    target: host,
    context: new Map<unknown, unknown>([
      [BRIDGE_CONTEXT_KEY, {
        selectedExecutionEnvironment: () => environment, listConnectedExecutionProviders: () => [],
        readDirectory, browseExternalWorkingDirectory, supportsSystemDirectoryPicker: () => true, pickDirectory,
      }],
      [EXECUTION_ENVIRONMENT_SERVICE_CONTEXT_KEY, {
        selectionFor: async () => environment, profileSnapshot: readable([]), listProfiles: async () => [],
      }],
    ]),
    props: { get project() { return projects.get('new-project'); }, onSave, onClose },
  });
  const dialog = () => document.querySelector<HTMLElement>('[role="dialog"]')!;
  const button = (label: string) => [...dialog().querySelectorAll('button')].find((btn) => btn.textContent?.trim() === label || btn.getAttribute('aria-label') === label)!;

  try {
    flushSync();
    expect(dialog().classList.contains('max-w-[22rem]')).toBe(wide);
    if (wide) {
      const heading = document.getElementById(dialog().getAttribute('aria-labelledby')!)!;
      expect(heading.parentElement!.classList.contains('pt-2')).toBe(true);
      expect(heading.parentElement!.parentElement!.style.getPropertyValue('--dialog-padding-inline')).toBe('1rem');
    }
    expect(dialog().querySelector('button[aria-haspopup="menu"]')?.textContent?.trim()).toBe(
      environment?.displayName ?? m.execution_environment_local(),
    );
    const input = dialog().querySelector('input');
    expect(input?.getAttribute('aria-label')).toBe(m.project_name());
    expect(input?.placeholder).toBe(m.project_name_placeholder());
    expect(dialog().textContent).not.toContain(m.project_name());
    expect(button(m.settings_save())).toBeUndefined();
    button(m.thread_workspaces_add()).click();
    if (environment) {
      await vi.waitFor(() => expect(button(m.working_directory_use_this_folder())).toBeDefined());
      expect(browseExternalWorkingDirectory).toHaveBeenCalledWith(environment, null);
      expect(readDirectory).not.toHaveBeenCalled();
      expect(pickDirectory).not.toHaveBeenCalled();
      button(m.working_directory_use_this_folder()).click();
    } else {
      await vi.waitFor(() => expect(readDirectory).toHaveBeenCalledWith(null, path));
      expect(pickDirectory).toHaveBeenCalledOnce();
      expect(button(m.working_directory_use_this_folder())).toBeUndefined();
    }
    await vi.waitFor(() => expect(dialog().textContent).toContain(m.project_edit()));
    expect(onSave).toHaveBeenCalledWith({
      name: expectedName, environmentId: environment?.environmentId ?? null, path, roots: [path],
    }, undefined);
    expect(onClose).not.toHaveBeenCalled();
    expect(dialog().querySelector('button[aria-expanded]')).toBeNull();
    expect(dialog().querySelector('input')?.value).toBe(expectedName);
    expect(dialog().textContent).toContain(m.thread_workspaces_default_badge());

    directoryToChoose = { ...listing, path: nextPath };
    button(m.thread_workspaces_add()).click();
    if (environment) {
      await vi.waitFor(() => expect(button(m.working_directory_use_this_folder())).toBeDefined());
      button(m.working_directory_use_this_folder()).click();
    }
    await vi.waitFor(() => expect(onSave).toHaveBeenCalledTimes(2));
    expect(onSave).toHaveBeenLastCalledWith(expect.objectContaining({ path, roots: [path, nextPath] }), 'new-project');
    expect(onClose).not.toHaveBeenCalled();
  } finally {
    await unmount(component);
    host.remove();
    vi.unstubAllGlobals();
  }
});

it('新增项目用锚定下拉选择 SSH，取消本机选择不保存，也不切换聊天环境', async () => {
  const remote = { environmentId: 'ssh:demo', displayName: 'Demo SSH', reconnect: { type: 'manual' } } as const;
  const pickDirectory = vi.fn(async () => null);
  const browseExternalWorkingDirectory = vi.fn(async () => ({ path: '/remote/repo', parent: null, entries: [] }));
  const onSave = vi.fn(async (settings: ProjectSettings) => ({ ...settings, id: 'new' }));
  const selectExecutionEnvironment = vi.fn();
  const host = document.body.appendChild(document.createElement('div'));
  const component = mount(ProjectEditor, {
    target: host,
    context: new Map<unknown, unknown>([
      [BRIDGE_CONTEXT_KEY, {
        selectedExecutionEnvironment: () => null, listConnectedExecutionProviders: () => [],
        supportsSystemDirectoryPicker: () => true, pickDirectory, browseExternalWorkingDirectory,
        selectExecutionEnvironment,
      }],
      [EXECUTION_ENVIRONMENT_SERVICE_CONTEXT_KEY, {
        selectionFor: async () => remote,
        profileSnapshot: readable([{ id: 'demo', displayName: remote.displayName }]),
        listProfiles: async () => [],
      }],
    ]),
    props: { onSave, onClose: vi.fn() },
  });
  const byText = (text: string) => [...document.querySelectorAll('button')].find(
    (item) => item.textContent?.trim() === text || item.getAttribute('aria-label') === text,
  )!;
  try {
    flushSync();
    byText(m.thread_workspaces_add()).click();
    expect(pickDirectory).toHaveBeenCalledOnce();
    await vi.waitFor(() => {
      flushSync();
      expect(byText(m.thread_workspaces_add()).disabled).toBe(false);
    });
    expect(onSave).not.toHaveBeenCalled();
    const trigger = document.querySelector<HTMLButtonElement>('button[aria-haspopup="menu"]')!;
    expect(trigger.textContent?.trim()).toBe(m.execution_environment_local());
    expect(trigger.matches(':disabled')).toBe(false);
    trigger.click();
    flushSync();
    expect(trigger.getAttribute('aria-expanded')).toBe('true');
    const menu = document.getElementById(trigger.getAttribute('aria-controls')!);
    expect(menu?.getAttribute('role')).toBe('menu');
    const option = [...menu!.querySelectorAll<HTMLButtonElement>('[role="menuitemradio"]')].find(
      (item) => item.textContent?.trim() === remote.displayName,
    );
    expect(option).toBeDefined();
    option!.click();
    flushSync();
    expect(trigger.getAttribute('aria-expanded')).toBe('false');
    expect(trigger.textContent?.trim()).toBe(remote.displayName);
    byText(m.thread_workspaces_add()).click();
    await vi.waitFor(() => expect(browseExternalWorkingDirectory).toHaveBeenCalledWith(remote, null));
    await vi.waitFor(() => expect(byText(m.working_directory_use_this_folder())).toBeDefined());
    byText(m.working_directory_use_this_folder()).click();
    await vi.waitFor(() => expect(onSave).toHaveBeenCalledExactlyOnceWith({
      environmentId: remote.environmentId, path: '/remote/repo', roots: ['/remote/repo'], name: 'repo',
    }, undefined));
    expect(pickDirectory).toHaveBeenCalledOnce();
    expect(selectExecutionEnvironment).not.toHaveBeenCalled();
  } finally {
    await unmount(component);
    host.remove();
  }
});

it('离开名称输入框就保存，紧接着更改默认目录不会覆盖新名称', async () => {
  const project: ProjectItem = {
    id: 'project1', name: 'Old name', path: '/work/old', roots: ['/work/old', '/work/next'], environmentId: null,
  };
  const projects = new SvelteMap([[project.id, project]]);
  let releaseRename!: () => void;
  const renamePending = new Promise<void>((resolve) => { releaseRename = resolve; });
  const onSave = vi.fn(async (settings: ProjectSettings) => {
    await renamePending;
    const updated = { ...settings, id: project.id };
    projects.set(project.id, updated);
    return updated;
  });
  const host = document.body.appendChild(document.createElement('div'));
  const component = mount(ProjectEditor, {
    target: host,
    context: new Map<unknown, unknown>([
      [BRIDGE_CONTEXT_KEY, { selectedExecutionEnvironment: () => null }],
      [EXECUTION_ENVIRONMENT_SERVICE_CONTEXT_KEY, {}],
    ]),
    props: { get project() { return projects.get(project.id); }, onSave, onClose: vi.fn() },
  });

  try {
    flushSync();
    const input = document.querySelector('input')!;
    input.value = 'New name';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.dispatchEvent(new FocusEvent('blur'));
    [...document.querySelectorAll('button')].find((btn) => btn.textContent?.trim() === m.thread_workspaces_set_default())!.click();
    await vi.waitFor(() => expect(onSave).toHaveBeenCalledTimes(1));
    expect(onSave).toHaveBeenNthCalledWith(1, expect.objectContaining({ name: 'New name', path: '/work/old' }), project.id);

    releaseRename();
    await vi.waitFor(() => expect(onSave).toHaveBeenCalledTimes(2));
    expect(onSave).toHaveBeenNthCalledWith(2, expect.objectContaining({ name: 'New name', path: '/work/next' }), project.id);
  } finally {
    releaseRename();
    await unmount(component);
    host.remove();
  }
});

it('编辑本机项目时授权后只添加已选目录，不改默认路径', async () => {
  appPlatform.set('android');
  const project: ProjectItem = {
    id: 'existing', name: 'Existing', path: '/work/main', roots: ['/work/main'], environmentId: null,
  };
  const path = '/work/extra';
  const permission = new MockSystemPermissions();
  const pickDirectory = vi.fn(async () => path);
  const rpc = vi.fn(async (method: string, params?: Record<string, unknown>) =>
    permission.handle(method.replace('i-platform/systemPermissions/', ''), params),
  );
  const readDirectory = vi.fn(async () => {
    if (!permission.granted('files')) throw new Error('Permission denied');
    return { path, parent: '/work', entries: [] };
  });
  const onSave = vi.fn(async (settings: ProjectSettings) => ({ ...settings, id: project.id }));
  const host = document.body.appendChild(document.createElement('div'));
  const component = mount(ProjectEditor, {
    target: host,
    context: new Map([[BRIDGE_CONTEXT_KEY, {
      selectedExecutionEnvironment: () => null,
      supportsSystemDirectoryPicker: () => true,
      pickDirectory, readDirectory, rpc,
    }]]),
    props: { project, onSave, onClose: vi.fn() },
  });
  const button = (label: string) => [...document.querySelectorAll('button')].find(
    (item) => item.textContent?.trim() === label,
  );
  try {
    flushSync();
    button(m.thread_workspaces_add())!.click();
    await vi.waitFor(() => expect(button(m.system_permission_open_settings())).toBeDefined());
    expect(onSave).not.toHaveBeenCalled();
    button(m.system_permission_open_settings())!.click();
    await vi.waitFor(() => expect(onSave).toHaveBeenCalledExactlyOnceWith(
      { ...project, roots: ['/work/main', path] }, project.id,
    ));
    expect(pickDirectory).toHaveBeenCalledOnce();
    expect(readDirectory.mock.calls).toEqual([[null, path], [null, path]]);
  } finally {
    await unmount(component);
    host.remove();
  }
});
