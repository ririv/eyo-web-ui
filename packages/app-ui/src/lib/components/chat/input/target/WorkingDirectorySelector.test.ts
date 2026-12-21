// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { flushSync, mount, unmount } from 'svelte';
import { SvelteMap } from 'svelte/reactivity';
import WorkingDirectorySelector from './WorkingDirectorySelector.svelte';
import { BRIDGE_CONTEXT_KEY, type BridgeClient } from '$lib/appServer';
import type { WorkspaceItem } from '$lib/types';
import * as m from '$lib/paraglide/messages.js';

const localWorkspace: WorkspaceItem = {
  id: 'local-1',
  name: 'project',
  path: '/Users/me/project',
  environmentId: null,
};

const remoteWorkspace: WorkspaceItem = {
  id: 'remote-1',
  name: 'project',
  path: '/home/me/project',
  environmentId: 'ssh:demo',
};

let host: HTMLElement;
let component: ReturnType<typeof mount> | null = null;

function openTrigger() {
  const trigger = document.querySelector<HTMLButtonElement>('button[aria-expanded]');
  if (!trigger) throw new Error('没有找到工作目录触发按钮');
  trigger.click();
  flushSync();
}

function clickRow(label: string) {
  const row = [...document.querySelectorAll<HTMLElement>('button, [role="radio"]')].find(
    (candidate) => candidate.textContent?.includes(label),
  );
  if (!row) throw new Error(`没有找到菜单项：${label}`);
  row.click();
  flushSync();
}

const confirmButton = () =>
  document.querySelector<HTMLButtonElement>(`button[aria-label="${m.working_directory_use_this_folder()}"]`);

function render(options: {
  environmentId?: string | null;
  workspaces?: WorkspaceItem[];
  selectedPath?: string | null;
  browseWorkingDirectory?: BridgeClient['browseWorkingDirectory'];
}) {
  const browseWorkingDirectory =
    options.browseWorkingDirectory ??
    (vi.fn(async () => ({
      path: '/home/me',
      parent: '/home',
      entries: [{ fileName: 'project', isDirectory: true, isFile: false }],
    })) as unknown as BridgeClient['browseWorkingDirectory']);
  const onSelect = vi.fn();
  const onAddWorkspace = vi.fn();
  const environment = new SvelteMap([['id', options.environmentId ?? null]]);
  component = mount(WorkingDirectorySelector, {
    target: host,
    context: new Map([[BRIDGE_CONTEXT_KEY, { browseWorkingDirectory } as unknown as BridgeClient]]),
    props: {
      destination: { type: 'nextThread' } as const,
      get environmentId() {
        return environment.get('id') ?? null;
      },
      environmentName: 'Demo',
      workspaces: options.workspaces ?? [],
      selectedPath: options.selectedPath ?? null,
      onSelect,
      onAddWorkspace,
    },
  });
  return { onSelect, onAddWorkspace, browseWorkingDirectory, environment };
}

beforeEach(() => {
  document.body.innerHTML = '';
  host = document.createElement('div');
  document.body.appendChild(host);
  if (component) {
    void unmount(component);
    component = null;
  }
});

describe('WorkingDirectorySelector', () => {
  it.each(['environment', 'reopen', 'failure'] as const)(
    '忽略失效的目录请求：%s',
    async (change) => {
      let resolve!: (value: { path: string; parent: null; entries: [] }) => void;
      let reject!: (error: Error) => void;
      const browseWorkingDirectory = vi.fn(
        () =>
          new Promise((yes, no) => {
            resolve = yes;
            reject = no;
          }),
      ) as unknown as BridgeClient['browseWorkingDirectory'];
      const { environment, onAddWorkspace } = render({
        environmentId: 'ssh:old',
        browseWorkingDirectory,
      });
      openTrigger();
      clickRow('Browse folders');
      if (change === 'reopen') {
        openTrigger();
        openTrigger();
      } else {
        environment.set('id', 'ssh:new');
        flushSync();
      }
      if (change === 'failure') reject(new Error('stale failure'));
      else resolve({ path: '/old/path', parent: null, entries: [] });
      await new Promise((done) => setTimeout(done, 0));
      flushSync();
      expect(document.body.textContent).toContain('Browse folders');
      expect(document.body.textContent).not.toContain('/old/path');
      expect(document.body.textContent).not.toContain('stale failure');
      expect(onAddWorkspace).not.toHaveBeenCalled();
    },
  );
  it('只列出调用方传入的工作区', () => {
    render({ environmentId: 'ssh:demo', workspaces: [remoteWorkspace] });

    openTrigger();

    // 调用方只传了远程工作区，本机那条就不该出现在这里。
    expect(document.body.textContent).toContain(remoteWorkspace.path.split('/').at(-1));
    expect(document.body.textContent).not.toContain(localWorkspace.path);
  });

  it('按当前会话的执行环境列目录', async () => {
    const { browseWorkingDirectory } = render({ environmentId: 'ssh:demo' });

    openTrigger();
    clickRow('Browse folders');
    await vi.waitFor(() => expect(browseWorkingDirectory).toHaveBeenCalledOnce());

    // 必须交给 bridge 按 destination 解析环境，组件自己不挑机器。
    expect(browseWorkingDirectory).toHaveBeenCalledWith({ type: 'nextThread' }, undefined);
  });

  it('环境还没连上时先提示连接，再列目录', async () => {
    let release = () => {};
    const browseWorkingDirectory = vi.fn(
      () =>
        new Promise((resolve) => {
          release = () => resolve({ path: '/home/me', parent: '/home', entries: [] });
        }),
    ) as unknown as BridgeClient['browseWorkingDirectory'];
    render({ environmentId: 'ssh:demo', browseWorkingDirectory });

    openTrigger();
    clickRow('Browse folders');

    // 连接由 bridge 按需完成，界面要说明正在等什么，而不是干等。
    expect(document.body.textContent).toContain('Connecting to');

    release();
    await vi.waitFor(() => {
      flushSync();
      expect(confirmButton()).not.toBeNull();
    });
  });

  it('确认浏览到的目录时把环境一并登记', async () => {
    const { onAddWorkspace } = render({ environmentId: 'ssh:demo' });

    openTrigger();
    clickRow('Browse folders');
    await vi.waitFor(() => {
      flushSync();
      expect(confirmButton()).not.toBeNull();
    });
    confirmButton()!.click();

    expect(onAddWorkspace).toHaveBeenCalledWith('/home/me', 'ssh:demo');
  });

  it('可用面包屑跨级返回，也可一步返回上级；确认控件在路径栏而非列表滚动区', async () => {
    const browseWorkingDirectory = vi.fn<BridgeClient['browseWorkingDirectory']>()
      .mockResolvedValueOnce({
        path: '/home/me/project',
        parent: '/home/me',
        entries: [{ fileName: 'src', isDirectory: true, isFile: false }],
      })
      .mockResolvedValueOnce({
        path: '/home',
        parent: '/',
        entries: [{ fileName: 'me', isDirectory: true, isFile: false }],
      })
      .mockResolvedValueOnce({ path: '/', parent: null, entries: [] });
    const { onAddWorkspace } = render({ environmentId: 'ssh:demo', browseWorkingDirectory });
    const nav = () => document.querySelector(`nav[aria-label="${m.working_directory_breadcrumb_label()}"]`)!;
    const confirm = () => confirmButton()!;
    openTrigger();
    clickRow(m.working_directory_browse());
    await vi.waitFor(() => expect(nav()?.querySelector('[aria-current="location"]')?.textContent?.trim()).toBe('project'));
    expect([...nav().querySelectorAll('button')].map((button) => button.textContent?.trim()))
      .toEqual(['/', 'home', 'me']);
    const src = [...document.querySelectorAll('button')].find((item) => item.textContent?.trim() === 'src')!;
    expect(src.parentElement!.contains(confirm())).toBe(false);
    expect(nav().closest('.border-b')!.contains(confirm())).toBe(true);
    nav().querySelector<HTMLButtonElement>('button[title="/home"]')!.click();
    await vi.waitFor(() => expect(nav()?.querySelector('[aria-current="location"]')?.textContent?.trim()).toBe('home'));
    expect(browseWorkingDirectory).toHaveBeenLastCalledWith({ type: 'nextThread' }, '/home');
    expect(onAddWorkspace).not.toHaveBeenCalled();
    const up = () => document.querySelector<HTMLButtonElement>(`button[aria-label="${m.working_directory_parent()}"]`)!;
    expect(up().disabled).toBe(false);
    up().click();
    await vi.waitFor(() => expect(nav()?.querySelector('[aria-current="location"]')?.textContent?.trim()).toBe('/'));
    expect(browseWorkingDirectory).toHaveBeenLastCalledWith({ type: 'nextThread' }, '/');
    expect(up().disabled).toBe(true);
    expect(onAddWorkspace).not.toHaveBeenCalled();
    confirm().click();
    expect(onAddWorkspace).toHaveBeenCalledExactlyOnceWith('/', 'ssh:demo');
  });

  it('切换目录读取期间保留路径栏，但不会确认上一层目录', async () => {
    let release = () => {};
    const browseWorkingDirectory = vi.fn<BridgeClient['browseWorkingDirectory']>()
      .mockResolvedValueOnce({
        path: '/home',
        parent: '/',
        entries: [{ fileName: 'me', isDirectory: true, isFile: false }],
      })
      .mockImplementationOnce(() => new Promise((resolve) => {
        release = () => resolve({ path: '/home/me', parent: '/home', entries: [] });
      }));
    const { onAddWorkspace } = render({ environmentId: 'ssh:demo', browseWorkingDirectory });
    openTrigger();
    clickRow(m.working_directory_browse());
    await vi.waitFor(() => {
      flushSync();
      expect(confirmButton()).not.toBeNull();
    });
    clickRow('me');

    expect(document.body.textContent).toContain(m.working_directory_loading());
    confirmButton()!.click();
    expect(onAddWorkspace).not.toHaveBeenCalled();

    release();
    await vi.waitFor(() => {
      flushSync();
      expect(document.body.textContent).not.toContain(m.working_directory_loading());
    });
    confirmButton()!.click();
    expect(onAddWorkspace).toHaveBeenCalledExactlyOnceWith('/home/me', 'ssh:demo');
  });

  it('选择默认目录时清空显式选择', () => {
    const { onSelect } = render({
      environmentId: null,
      workspaces: [localWorkspace],
      selectedPath: localWorkspace.path,
    });

    openTrigger();
    clickRow('Default folder');

    expect(onSelect).toHaveBeenCalledWith(null);
  });

  it('列目录失败时展示错误而不是留在读取中', async () => {
    const browseWorkingDirectory = vi.fn(async () => {
      throw new Error('permission denied');
    }) as unknown as BridgeClient['browseWorkingDirectory'];
    render({ environmentId: 'ssh:demo', browseWorkingDirectory });

    openTrigger();
    clickRow('Browse folders');

    await vi.waitFor(() => expect(document.body.textContent).toContain('permission denied'));
  });
});
