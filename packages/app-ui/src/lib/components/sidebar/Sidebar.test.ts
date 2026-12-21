// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { flushSync, mount, tick, unmount } from 'svelte';
import { prefersReducedMotion } from 'svelte/motion';
import { readable } from 'svelte/store';
import { linuxIconUrl, sshIconUrl } from '@ririv/icons';
import type { AppServerThread, AppServerThreadListResponse } from '@ririv/codex-api';
import type { AppServerThreadSearchResponse } from '@ririv/codex-api';
import { BRIDGE_CONTEXT_KEY, type BridgeClient } from '$lib/appServer';
import type { ConnectedExecutionProvider } from '$lib/appServer/api/execution-providers';
import type { SshConnectionProfile } from '$lib/executionProviders/sshConnectionProfile';
import { MOCK_SSH_PROFILE } from '$lib/bridge/mock/platform/sshStorage';
import {
  SessionListView,
  type WorkspaceItem,
  type SessionStatePayload,
} from '$lib/types';
import Sidebar from './Sidebar.svelte';
import * as m from '$lib/paraglide/messages.js';
import { EXECUTION_ENVIRONMENT_SERVICE_CONTEXT_KEY } from '$lib/executionProviders/executionEnvironmentService';
import { createSessionState } from '$lib/stores/sessionState';
import { APP_INTERACTIVE_SELECTED_CLASS } from '$lib/styles/appControls';
import { SIDEBAR_SEARCH_DELAY_MS } from './sidebarSearchResults';
import AppDialogHost from '$lib/app/AppDialogHost.svelte';
import { dialogStore } from '$lib/stores/dialogStore.svelte';
import { projectConversationStatuses } from '$lib/navigation/conversationStatuses.svelte';
import { SPLIT_LAYOUT_MEDIA_QUERY } from '$lib/viewport/layoutMode';
import { appPlatform } from '$lib/stores/appPlatform.svelte';
import { SIDEBAR_ACTION_SLOT_INLINE_CLASS } from './sidebarTaskStyles';

vi.mock('$lib/plugins/pluginRuntimeContext', () => ({
  useAppPluginRuntimeContext: () => ({
    runtime: {},
    getInfrastructureState: () => 'loading',
  }),
}));

const emptyWorkspace: WorkspaceItem = {
  id: 'workspace-empty',
  name: '空工作区',
  path: '/Users/me/empty',
  environmentId: null,
};
const remoteWorkspace: WorkspaceItem = {
  id: 'workspace-remote',
  name: '远端工作区',
  path: '/home/me/remote',
  environmentId: 'ssh:linux',
};

let host: HTMLElement;
let component: ReturnType<typeof mount> | null = null;
const startThreadSearch = vi.fn<BridgeClient['startThreadSearch']>();
const threadList = vi.fn<BridgeClient['threadList']>();
const deleteSession = vi.fn<BridgeClient['deleteSession']>().mockResolvedValue({});

function render(
  workspaces: WorkspaceItem[] = [emptyWorkspace],
  sessions: Record<string, SessionStatePayload> = {},
  activeSessionId: string | null = null,
  drawerOptions: {
    showSidebar: boolean;
    edgeGestureTarget?: HTMLElement;
    desktopSidebarOpen?: boolean;
  } = { showSidebar: true },
  sessionListView: SessionListView = SessionListView.Tree,
  connectedProviders: ConnectedExecutionProvider[] = [],
  profiles: SshConnectionProfile[] = [],
) {
  const onStartNewSession = vi.fn();
  const onCreateWorkspace = vi.fn();
  const onOpenSession = vi.fn();
  const onSessionListViewChange = vi.fn();
  const closeSidebar = vi.fn();
  const openSidebar = vi.fn();
  const onEditWorkspace = vi.fn();
  const onRemoveWorkspace = vi.fn();
  component = mount(Sidebar, {
    target: host,
    context: new Map<symbol, unknown>([
      [BRIDGE_CONTEXT_KEY, {
        appliedExecutionEnvironmentId: () => undefined,
        startThreadSearch,
        threadList,
        deleteSession,
      } as unknown as BridgeClient],
      [
        EXECUTION_ENVIRONMENT_SERVICE_CONTEXT_KEY,
        { profileSnapshot: readable(profiles), listConnected: () => connectedProviders },
      ],
    ]),
    props: {
      activeSessionId,
      sessionListView,
      sessions,
      conversationStatuses: projectConversationStatuses(sessions, new Set()),
      workspaces,
      desktopSidebarOpen: true,
      ...drawerOptions,
      closeSidebar,
      openSidebar,
      onOpenSession,
      onSessionListViewChange,
      onStartNewSession,
      onCreateWorkspace,
      onEditWorkspace,
      onRemoveWorkspace,
    },
  });
  flushSync();
  return {
    onStartNewSession, onCreateWorkspace, onOpenSession, onSessionListViewChange,
    closeSidebar, openSidebar, onEditWorkspace, onRemoveWorkspace,
  };
}

function emptyWorkspaceHeader() {
  const header = [...host.querySelectorAll<HTMLElement>('[data-sidebar-row]')].find((candidate) =>
    candidate.textContent?.trim().startsWith(emptyWorkspace.name),
  );
  if (!header) throw new Error('没有找到空工作区标题');
  return header;
}

function searchTab(label: string, root: ParentNode = host) {
  return [...root.querySelectorAll<HTMLButtonElement>('[role="tab"]')].find(
    (button) => button.textContent?.trim() === label,
  )!;
}

it('窄屏抽屉使用浮层底色和输入栏滤镜', () => {
  render();
  const drawer = host.querySelector('aside');
  expect(drawer?.style.backgroundColor).toBe('var(--color-floating-panel-background)');
  expect(drawer?.style.getPropertyValue('--glass-surface-backdrop-filter')).toBe('var(--composer-backdrop-filter)');
});

it('大屏分栏保留通用毛玻璃底色和滤镜', () => {
  const matchMedia = vi.mocked(window.matchMedia).getMockImplementation()!;
  const splitQuery = Object.defineProperty(matchMedia(SPLIT_LAYOUT_MEDIA_QUERY), 'matches', { value: true });
  vi.mocked(window.matchMedia).mockImplementation((query) =>
    query === SPLIT_LAYOUT_MEDIA_QUERY ? splitQuery : matchMedia(query),
  );
  render();
  const drawer = host.querySelector('aside');
  expect(drawer?.style.backgroundColor).toBe('var(--color-frosted-glass-background)');
  expect(drawer?.style.getPropertyValue('--glass-surface-backdrop-filter')).toBe('var(--glass-backdrop-filter)');
});

it('任务列表按最近开聊时间而不是最后修改时间排序', () => {
  const session = (threadId: string, lastModified: string, at?: number) => createSessionState({
    threadId, title: threadId, lastModified, parentThreadId: null,
    agentNickname: null, agentRole: null, canAcceptDirectInput: true,
    ...(at === undefined ? {} : { recency: { at, source: 'server' } }),
  });
  render([], {
    '后来修改': session('后来修改', '2026-12-03', 100),
    '最近开聊': session('最近开聊', '2026-12-01', 200),
    '没有活动时间': session('没有活动时间', '2026-12-04'),
  });
  const titles = ['后来修改', '最近开聊', '没有活动时间'];
  const rows = [...host.querySelectorAll<HTMLButtonElement>('[data-sidebar-row] button')]
    .map((button) => button.getAttribute('aria-label'))
    .filter((title): title is string => title !== null && titles.includes(title));
  expect(rows).toEqual(['最近开聊', '后来修改', '没有活动时间']);
});

beforeEach(() => {
  // 设备图标按 initialize 返回的平台选择。
  appPlatform.set('macos');
  threadList.mockReset().mockResolvedValue({
    data: [], nextCursor: null, backwardsCursor: null, readStates: null,
  });
  startThreadSearch.mockReset().mockReturnValue({
    result: Promise.resolve({ data: [], nextCursor: null, backwardsCursor: null }),
    cancel: vi.fn().mockResolvedValue(undefined),
  });
  // jsdom 的动画替身不推进时间；结构测试显式使用减少动态效果模式。
  // 其余查询都不匹配，也就是移动端抽屉形态。只改写 matches，保留查询对象本身的监听方法。
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
  const matchMedia = window.matchMedia.bind(window);
  vi.spyOn(window, 'matchMedia').mockImplementation((query) =>
    Object.defineProperty(matchMedia(query), 'matches', {
      value: query === '(prefers-reduced-motion: reduce)',
    }),
  );
  host = document.createElement('div');
  document.body.append(host);
});

afterEach(() => {
  dialogStore.close();
  deleteSession.mockClear();
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  if (component) void unmount(component);
  component = null;
  host.remove();
});

describe('侧栏工作区分组', () => {
  it('切换列表样式时通知外壳更新状态', () => {
    const { onSessionListViewChange } = render();
    host.querySelector<HTMLButtonElement>(`button[title="${m.sidebar_view_options()}"]`)!.click();
    flushSync();
    const flat = [...document.querySelectorAll<HTMLButtonElement>('button')].find(
      (button) => button.textContent?.trim() === m.sidebar_flat_view(),
    );
    expect(flat).toBeDefined();
    flat!.click();
    expect(onSessionListViewChange).toHaveBeenCalledExactlyOnceWith(SessionListView.Flat);
  });

  it.each(Object.values(SessionListView))(
    '%s 视图只显示一级会话，子会话的状态归到一级会话',
    (view) => {
      const session = (id: string, parent: string | null, title: string, pending = false) =>
        ({
          sessionItem: {
            threadId: id,
            parentThreadId: parent,
            title,
            agentNickname: parent ? title : null,
            lastModified: '2026-09-23',
          },
          agentTurnRunning: false,
          activeBackgroundTasks: [],
          pendingInteractions: pending ? [{ type: 'userInput', value: { id, questions: [] } }] : [],
        }) as unknown as SessionStatePayload;
      render(
        [],
        {
          root: session('root', null, '主任务'),
          child: session('child', 'root', '子任务', true),
          nested: session('nested', 'child', '深层任务', true),
          orphan: session('orphan', 'missing', '未加载父会话的子任务'),
          other: session('other', null, '独立任务'),
        },
        'nested',
        { showSidebar: true },
        view,
      );
      const row = (label: string) =>
        host.querySelector(`[data-sidebar-row] button[aria-label="${label}"]`)?.closest('[data-sidebar-row]');
      expect(row('主任务')?.className).toContain(APP_INTERACTIVE_SELECTED_CLASS);
      expect(row('主任务')?.querySelector('[class~="bg-(--color-task-pending)"]')).not.toBeNull();
      expect(row('独立任务')).toBeDefined();
      expect(host.textContent).not.toContain('子任务');
      expect(host.textContent).not.toContain('深层任务');

      const pendingTab = [...host.querySelectorAll<HTMLButtonElement>('[role="tab"]')].find(
        (button) => button.textContent?.includes(m.sidebar_filter_pending()),
      )!;
      expect(pendingTab.textContent?.trim()).toMatch(/1$/);
      pendingTab.click();
      flushSync();
      expect(row('主任务')).toBeDefined();
      expect(row('独立任务')).toBeUndefined();
    },
  );
  it('行内搜索展开时聚焦，收起后保留布局但不可聚焦', async () => {
    render();
    const button = host.querySelector<HTMLButtonElement>(`button[title="${m.sidebar_search_sessions()}"]`)!;
    const field = host.querySelector<HTMLElement>('.sidebar-inline-search')!;
    const input = field.querySelector<HTMLInputElement>('input')!;
    const toolbar = host.querySelector<HTMLElement>('.sidebar-task-toolbar')!;
    expect(field.inert).toBe(true);
    button.click();
    await tick();
    expect(field.inert).toBe(false);
    expect(toolbar.inert).toBe(true);
    await vi.waitFor(() => expect(document.activeElement === input).toBe(true));
    expect(button.getAttribute('aria-expanded')).toBe('true');

    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    await tick();
    expect(host.querySelector('.sidebar-inline-search')).toBe(field);
    expect(field.inert).toBe(true);
    expect(toolbar.inert).toBe(false);
    await vi.waitFor(() => expect(document.activeElement === button).toBe(true));
    expect(button.getAttribute('aria-expanded')).toBe('false');
  });

  it('窄栏搜索从浮层选择会话后关闭', async () => {
    const root = createSessionState({
      threadId: 'root',
      parentThreadId: null,
      title: '主任务',
      lastModified: '2026-09-23',
      agentNickname: null,
      agentRole: null,
      canAcceptDirectInput: null,
    });
    const { onOpenSession } = render([], { root }, null, {
      showSidebar: true,
      desktopSidebarOpen: false,
    });
    expect(host.querySelector('.sidebar-inline-search')).toBeNull();
    const button = host.querySelector<HTMLButtonElement>(
      `button[title="${m.sidebar_search_sessions()}"]`,
    )!;
    const closedClass = button.className;
    button.click();
    await vi.waitFor(() => {
      expect(document.querySelector('.sidebar-task-list-popover')).not.toBeNull();
    });

    const popover = document.querySelector('.sidebar-task-list-popover')!;
    expect(button.className).not.toBe(closedClass);
    expect(searchTab(m.sidebar_search_scope_title(), document).getAttribute('aria-selected')).toBe('true');
    const session = Array.from(popover.querySelectorAll('button')).find(
      (row) => row.textContent?.trim() === '主任务',
    )!;
    session.click();
    expect(onOpenSession).toHaveBeenCalledExactlyOnceWith('root');
    // jsdom 不推进浮层出场动画，用触发按钮恢复未选中态确认关闭。
    await tick();
    expect(button.className).toBe(closedClass);
  });

  it('默认只查后端标题，无结果时可主动用同一个词搜消息', async () => {
    vi.useFakeTimers();
    const session = (threadId: string, parentThreadId: string | null, title: string) =>
      createSessionState({
        threadId, parentThreadId, title, lastModified: '2026-09-23',
        agentNickname: null, agentRole: null, canAcceptDirectInput: null,
      });
    render([], {
      root: session('root', null, '主任务'),
      child: session('child', 'root', '只属于子会话的名称'),
    });
    host.querySelector<HTMLButtonElement>(`button[title="${m.sidebar_search_sessions()}"]`)!.click();
    flushSync();
    const input = host.querySelector<HTMLInputElement>('input[type="search"]')!;
    input.value = '只属于子会话的名称';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    flushSync();
    expect(searchTab(m.sidebar_search_scope_title()).getAttribute('aria-selected')).toBe('true');
    expect(host.textContent).not.toContain(m.sidebar_search_loading());
    expect(host.textContent).toContain(m.sidebar_search_title_loading());
    expect(host.textContent).not.toContain(m.sidebar_search_no_results());
    await vi.advanceTimersByTimeAsync(SIDEBAR_SEARCH_DELAY_MS);
    flushSync();
    expect(startThreadSearch).not.toHaveBeenCalled();
    expect(threadList).toHaveBeenCalledWith(expect.objectContaining({
      searchTerm: '只属于子会话的名称', cursor: null,
    }));
    expect(host.textContent).toContain(m.sidebar_search_no_results());
    host.querySelector('.sidebar-task-list')!.dispatchEvent(new Event('pointerdown', { bubbles: true }));
    flushSync();
    expect(host.querySelector('input[type="search"]')).toBe(input);
    expect(input.value).toBe('只属于子会话的名称');
    [...host.querySelectorAll('button')].find(
      (el) => el.textContent?.trim() === m.sidebar_search_messages_placeholder(),
    )!.click();
    await tick();
    const messages = searchTab(m.sidebar_search_scope_messages());
    expect(messages.getAttribute('aria-selected')).toBe('true');
    await vi.waitFor(() => expect(document.activeElement).toBe(messages));
    expect(startThreadSearch).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({
      searchTerm: '只属于子会话的名称', includeAttachedThreads: false,
    }), expect.any(Function));
    expect(threadList).toHaveBeenCalledOnce();
    expect(input.value).toBe('只属于子会话的名称');
  });

  it('正文搜索仍在进行或失败时，也能打开不在侧栏索引里的标题结果', async () => {
    vi.useFakeTimers();
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const historical = Promise.withResolvers<AppServerThreadSearchResponse>();
    const titlePage: AppServerThreadListResponse = {
      data: [{ id: 'outside-index', name: '以前的会话', preview: '', parentThreadId: null } as AppServerThread],
      nextCursor: null, backwardsCursor: null, readStates: null,
    };
    threadList.mockResolvedValue(titlePage);
    startThreadSearch.mockReturnValueOnce({ result: historical.promise, cancel: vi.fn(async () => {}) });
    const { onOpenSession } = render();
    host.querySelector<HTMLButtonElement>(`button[title="${m.sidebar_search_sessions()}"]`)!.click();
    flushSync();
    const input = host.querySelector<HTMLInputElement>('input[type="search"]')!;
    input.value = ' 以前 ';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    await vi.advanceTimersByTimeAsync(SIDEBAR_SEARCH_DELAY_MS);
    flushSync();
    const list = host.querySelector('.sidebar-task-list')!;
    const button = () => [...list.querySelectorAll('button')].find((el) => el.textContent?.trim() === '以前的会话');
    expect(button()).toBeDefined();
    const all = searchTab(m.sidebar_filter_all());
    all.dispatchEvent(new Event('pointerdown', { bubbles: true }));
    all.focus();
    all.click();
    flushSync();
    expect(list.textContent).toContain(m.sidebar_search_loading());
    expect(threadList).toHaveBeenCalledOnce();
    expect(threadList).toHaveBeenCalledWith(expect.objectContaining({ searchTerm: '以前' }));

    historical.reject(new Error('搜索正文失败'));
    await vi.advanceTimersByTimeAsync(0);
    flushSync();
    expect(list.textContent).toContain(m.sidebar_search_failed());
    expect(list.textContent).not.toContain(m.sidebar_search_no_results());
    [...list.querySelectorAll('button')].find((el) => el.textContent?.trim() === m.sidebar_search_retry())!.click();
    flushSync();
    expect(startThreadSearch).toHaveBeenCalledTimes(2);
    expect(threadList).toHaveBeenCalledOnce();
    button()!.click();
    expect(onOpenSession).toHaveBeenCalledExactlyOnceWith('outside-index');
  });

  it('切换范围时复用同词结果，全部去重并高亮消息片段', async () => {
    vi.useFakeTimers();
    const thread = (id: string, name: string) =>
      ({ id, name, preview: '', parentThreadId: null }) as AppServerThread;
    const both = thread('both', '同时命中');
    threadList.mockResolvedValue({
      data: [thread('title-only', '只有标题命中'), both],
      nextCursor: null, backwardsCursor: null, readStates: null,
    });
    startThreadSearch.mockReturnValue({
      result: Promise.resolve({
        data: [{ thread: both, snippet: '代码里有 C++' }, { thread: thread('body-only', '只有消息命中'), snippet: '提到 c++' }],
        nextCursor: null, backwardsCursor: null,
      }),
      cancel: vi.fn(async () => {}),
    });
    render();
    host.querySelector<HTMLButtonElement>(`button[title="${m.sidebar_search_sessions()}"]`)!.click();
    await tick();
    const input = host.querySelector<HTMLInputElement>('input[type="search"]')!;
    input.value = 'c++';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    await vi.advanceTimersByTimeAsync(SIDEBAR_SEARCH_DELAY_MS);
    const list = host.querySelector('.sidebar-task-list')!;
    expect(list.textContent).toContain('只有标题命中');
    expect(list.textContent).not.toContain('只有消息命中');

    searchTab(m.sidebar_search_scope_messages()).click();
    await tick();
    expect(list.textContent).not.toContain('只有标题命中');
    expect(list.textContent).toContain('只有消息命中');
    expect([...list.querySelectorAll('mark')].map((el) => el.textContent)).toEqual(['C++', 'c++']);

    searchTab(m.sidebar_filter_all()).click();
    await tick();
    expect([...list.querySelectorAll('button')]).toHaveLength(3);
    expect(list.textContent).toContain('只有标题命中');
    expect(list.textContent).toContain('只有消息命中');
    expect(input.value).toBe('c++');
    expect(threadList).toHaveBeenCalledOnce();
    expect(startThreadSearch).toHaveBeenCalledOnce();
  });
  it('同名目录显示所属环境，失效 SSH 配置不会被显示成本机', () => {
    render([emptyWorkspace, { ...emptyWorkspace, id: 'remote', environmentId: 'ssh:linux' }]);
    const labels = [...host.querySelectorAll<HTMLElement>('[data-sidebar-row] button[aria-describedby]')]
      .map((item) => document.getElementById(item.getAttribute('aria-describedby')!)?.textContent);
    expect(labels).toContain(emptyWorkspace.path);
    expect(labels).toContain(`Configuration removed · ${emptyWorkspace.path}`);
  });
  it('同路径的远端工作区新建入口使用各自 ID', () => {
    const remote = {
      ...emptyWorkspace,
      id: 'remote',
      name: '远端工作区',
      environmentId: 'ssh:linux',
    };
    const { onStartNewSession } = render([emptyWorkspace, remote]);
    const header = [...host.querySelectorAll<HTMLElement>('[data-sidebar-row]')].find((element) =>
      element.textContent?.trim().startsWith(remote.name),
    );
    if (!header) throw new Error('远端分组缺失');
    header.querySelector<HTMLButtonElement>('button[title]')!.click();
    expect(onStartNewSession).toHaveBeenCalledWith({
      type: 'project',
      projectId: remote.id,
    });
  });

  it('聊天标题使用剩余宽度而不是图标槽位', () => {
    render();

    const heading = [...host.querySelectorAll<HTMLElement>('span')].find(
      (candidate) => candidate.textContent?.trim().toLocaleLowerCase() === 'tasks',
    );
    if (!heading) throw new Error('没有找到任务标题');

    expect(heading.parentElement?.classList.contains('flex-1')).toBe(true);
    expect(heading.closest('.w-8')).toBeNull();
  });

  it('任务区操作和设备切换器使用第三档前景，选中筛选沿用主前景', () => {
    render([emptyWorkspace, remoteWorkspace]);
    const titles = [
      m.sidebar_search_sessions(),
      m.sidebar_view_options(),
      m.project_create(),
      m.sidebar_machine_switch(),
    ];
    for (const title of titles) {
      expect(host.querySelector(`button[title="${title}"]`)?.classList.contains('text-text-tertiary')).toBe(true);
    }
    const tabs = [...host.querySelectorAll<HTMLButtonElement>('[role="tab"]')];
    expect(tabs[0].classList.contains('text-text-primary')).toBe(true);
    expect(tabs.slice(1).every((tab) => tab.classList.contains('text-text-tertiary'))).toBe(true);
  });

  it('任务栏的文件夹加号直接打开新建项目，不改变当前页面', () => {
    const { onCreateWorkspace, onStartNewSession, closeSidebar } = render();
    const hash = window.location.hash;
    const button = host.querySelector<HTMLButtonElement>(`button[title="${m.project_create()}"]`);
    expect(button).not.toBeNull();
    button!.click();
    expect(closeSidebar).toHaveBeenCalledOnce();
    expect(onCreateWorkspace).toHaveBeenCalledOnce();
    expect(onStartNewSession).not.toHaveBeenCalled();
    expect(window.location.hash).toBe(hash);
  });

  const listSession = (
    id: string,
    projectId: string | null,
    opts: { environmentId?: string; running?: boolean; pending?: boolean; pinned?: boolean } = {},
  ) => ({
    ...createSessionState({
      threadId: id, title: id, lastModified: '2026-09-23', parentThreadId: null,
      agentNickname: null, agentRole: null, canAcceptDirectInput: true, projectId,
      pinned: opts.pinned,
      ...(opts.environmentId === undefined ? {} : { primaryEnvironmentId: opts.environmentId }),
    }),
    agentTurnRunning: opts.running ?? false,
    pendingInteractions: opts.pending ? [{ type: 'userInput', value: { id: `${id}-req`, questions: [] } }] : [],
  }) as unknown as SessionStatePayload;

  it('设备不作为树的层级，无项目对话合并为末尾一个分组', () => {
    render([emptyWorkspace, remoteWorkspace], {
      local: listSession('本机散聊', null, { environmentId: 'local' }),
      remote: listSession('远端散聊', null, { environmentId: 'ssh:linux' }),
      unknown: listSession('未知设备散聊', null),
    });
    expect(host.querySelector('button[aria-expanded][title="This device"]')).toBeNull();
    expect(host.querySelectorAll(`button[title="${m.project_unassigned()}"]`)).toHaveLength(1);
    for (const title of ['本机散聊', '远端散聊', '未知设备散聊']) expect(host.textContent).toContain(title);
    expect(host.textContent!.indexOf(remoteWorkspace.name)).toBeLessThan(
      host.textContent!.indexOf(m.project_unassigned()),
    );
  });

  it('置顶会话移出原分组集中在最前，项目文件夹变空后仍保留', () => {
    render([emptyWorkspace], {
      pinnedChat: listSession('置顶散聊', null, { pinned: true }),
      pinnedTask: listSession('置顶任务', emptyWorkspace.id, { pinned: true }),
      chat: listSession('普通散聊', null),
    });
    const text = host.textContent!;
    const pinnedHeader = text.indexOf(m.sidebar_pinned_sessions());
    expect(pinnedHeader).toBeGreaterThanOrEqual(0);
    expect(pinnedHeader).toBeLessThan(text.indexOf('置顶散聊'));
    expect(text.indexOf('置顶任务')).toBeLessThan(text.indexOf(emptyWorkspace.name));
    expect(text.indexOf(m.project_unassigned())).toBeLessThan(text.indexOf('普通散聊'));
    expect(text.match(/置顶散聊/g)).toHaveLength(1);
  });

  it('平铺视图把置顶会话排在最前', () => {
    render([emptyWorkspace], {
      chat: { ...listSession('普通散聊', null), sessionItem: { ...listSession('普通散聊', null).sessionItem,
        recency: { at: 200, source: 'server' } } },
      pinnedChat: { ...listSession('置顶散聊', null, { pinned: true }), sessionItem: {
        ...listSession('置顶散聊', null, { pinned: true }).sessionItem, recency: { at: 100, source: 'server' } } },
    }, null, undefined, SessionListView.Flat);
    expect(host.textContent!.indexOf('置顶散聊')).toBeLessThan(host.textContent!.indexOf('普通散聊'));
  });

  it('只有一台设备时不显示设备切换器', () => {
    render([emptyWorkspace]);
    expect(host.querySelector(`button[title="${m.sidebar_machine_switch()}"]`)).toBeNull();
    expect(host.querySelector('.sidebar-machine-tag')).toBeNull();
  });

  it('设备切换器独占一行，位于状态筛选下方并紧邻文件夹列表', () => {
    render([emptyWorkspace, remoteWorkspace]);
    const tabs = host.querySelector('[role="tablist"]')!;
    const trigger = host.querySelector<HTMLButtonElement>(`button[title="${m.sidebar_machine_switch()}"]`)!;
    const list = host.querySelector('.sidebar-task-list')!;

    expect(tabs.compareDocumentPosition(trigger) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(trigger.parentElement?.nextElementSibling).toBe(list);
    expect(trigger.closest('.sidebar-task-toolbar')).toBeNull();
  });

  it('任务工具栏、项目、会话和分组的右侧图标使用同一宽度的槽位', () => {
    const matchMedia = vi.mocked(window.matchMedia).getMockImplementation()!;
    vi.mocked(window.matchMedia).mockImplementation((query) => {
      const match = matchMedia(query);
      return query === '(hover: hover)' ? Object.defineProperty(match, 'matches', { value: true }) : match;
    });
    render([emptyWorkspace, remoteWorkspace], {
      task: listSession('远程任务', remoteWorkspace.id),
      unassigned: listSession('其他任务', null),
    });

    const selectors = [
      `button[title="${m.project_create()}"]`,
      `[data-sidebar-row] button[title="${m.sidebar_new_chat()}"]`,
      `button[title="${m.sidebar_session_more()}"]`,
      `button[title="${m.sidebar_machine_switch()}"] span:has(> .lucide-chevron-down)`,
      '.sidebar-section-chevron',
      `.sidebar-inline-search button[aria-label="${m.common_close()}"]`,
    ];
    for (const selector of selectors) {
      const slot = host.querySelector(selector);
      expect(slot, selector).not.toBeNull();
      expect([...slot!.classList]).toEqual(expect.arrayContaining(SIDEBAR_ACTION_SLOT_INLINE_CLASS.split(' ')));
    }
  });

  it.each(['workspace', 'session'] as const)('从 %s 打开时播放入场，切换时复用同一个菜单', async (first) => {
    const matchMedia = vi.mocked(window.matchMedia).getMockImplementation()!;
    vi.mocked(window.matchMedia).mockImplementation((query) => {
      const match = matchMedia(query);
      return query === '(hover: hover)' ? Object.defineProperty(match, 'matches', { value: true }) : match;
    });
    vi.spyOn(prefersReducedMotion, 'current', 'get').mockReturnValue(false);
    const animation = vi.spyOn(Element.prototype, 'animate');
    const { onEditWorkspace, onRemoveWorkspace } = render([emptyWorkspace], {
      任务: listSession('任务', emptyWorkspace.id),
    });
    const project = host.querySelector<HTMLButtonElement>(`button[title="${m.sidebar_workspace_more()}"]`)!;
    const session = host.querySelector<HTMLButtonElement>(`button[title="${m.sidebar_session_more()}"]`)!;
    const labels = (menu: Element) => [...menu.querySelectorAll('[role="menuitem"]')]
      .map((row) => row.textContent?.trim());
    const workspaceLabels = [m.project_edit(), m.common_remove()];
    const sessionLabels = [
      m.chat_header_fork_session(), m.session_copy_link(), m.sidebar_pin_session(), m.sidebar_rename_session(),
      m.sidebar_archive_session(), m.sidebar_delete_session(),
    ];
    const [from, to] = first === 'workspace' ? [project, session] : [session, project];

    from.click();
    flushSync();
    await tick();
    const menu = document.querySelector('[role="menu"]')!;
    expect(labels(menu)).toEqual(first === 'workspace' ? workspaceLabels : sessionLabels);
    expect(animation.mock.contexts).toContain(menu);

    to.click();
    flushSync();
    expect([...document.querySelectorAll('[role="menu"]')]).toEqual([menu]);
    expect(labels(menu)).toEqual(first === 'workspace' ? sessionLabels : workspaceLabels);
    expect(from.getAttribute('aria-expanded')).toBe('false');
    expect(to.getAttribute('aria-expanded')).toBe('true');

    if (first === 'workspace') {
      project.click();
      flushSync();
      const edit = menu.querySelector<HTMLButtonElement>('[role="menuitem"]')!;
      expect(edit.textContent?.trim()).toBe(m.project_edit());
      edit.click();
      expect(onEditWorkspace).toHaveBeenCalledExactlyOnceWith(emptyWorkspace.id);
      expect(onRemoveWorkspace).not.toHaveBeenCalled();
    } else {
      const remove = menu.querySelector<HTMLButtonElement>('[role="menuitem"]:last-child')!;
      expect(remove.textContent?.trim()).toBe(m.common_remove());
      remove.click();
      expect(onRemoveWorkspace).not.toHaveBeenCalled();
      expect(dialogStore.options).toMatchObject({ intent: 'danger', type: 'confirm' });
      dialogStore.options!.onConfirm();
      expect(onRemoveWorkspace).toHaveBeenCalledExactlyOnceWith(emptyWorkspace.id);
      expect(onEditWorkspace).not.toHaveBeenCalled();
    }
    flushSync();
    expect(project.getAttribute('aria-expanded')).toBe('false');
  });

  it('全部设备时远程文件夹带设备标记，选中设备后只显示这台设备的会话', () => {
    render([emptyWorkspace, remoteWorkspace], {
      local: listSession('本机任务', emptyWorkspace.id),
      remote: listSession('远端任务', remoteWorkspace.id),
      unknown: listSession('未知设备散聊', null),
    });
    const tags = host.querySelectorAll('.sidebar-machine-tag');
    expect(tags).toHaveLength(1);
    expect(tags[0].textContent).toBe('');
    expect(tags[0].firstElementChild?.getAttribute('style')).toContain(sshIconUrl);
    const remoteRow = tags[0].closest('button')!;
    expect(remoteRow.hasAttribute('title')).toBe(false);
    expect(document.getElementById(remoteRow.getAttribute('aria-describedby')!)?.textContent)
      .toBe(`Configuration removed · ${remoteWorkspace.path}`);

    host.querySelector<HTMLButtonElement>(`button[title="${m.sidebar_machine_switch()}"]`)!.click();
    flushSync();
    const options = [...document.querySelectorAll<HTMLButtonElement>('[role="menuitemradio"]')];
    expect(options.map((option) => option.textContent?.trim())).toEqual([
      m.sidebar_machine_all(), 'This device', 'Configuration removed',
    ]);
    expect(options[0].getAttribute('aria-checked')).toBe('true');
    expect(options[2].querySelector('[style]')?.getAttribute('style')).toContain(sshIconUrl);
    options[2].click();
    flushSync();

    expect(host.textContent).toContain('远端任务');
    expect(host.textContent).not.toContain('本机任务');
    expect(host.textContent).not.toContain('未知设备散聊');
    expect(host.querySelector('.sidebar-machine-tag')).toBeNull();
    const trigger = host.querySelector<HTMLButtonElement>(`button[title="${m.sidebar_machine_switch()}"]`)!;
    expect(trigger.textContent).toContain('Configuration removed');
  });

  it('设备选择和文件夹提示显示系统图标，文件夹行仍用 SSH 标识', () => {
    render([emptyWorkspace, remoteWorkspace], {
      local: listSession('本机任务', emptyWorkspace.id),
      remote: listSession('远端任务', remoteWorkspace.id),
    }, null, undefined, SessionListView.Tree, [{
      id: 'linux',
      displayName: '测试主机',
      environmentId: 'ssh:linux',
      shellName: 'bash',
      shellPath: '/bin/bash',
      platformOs: 'linux',
      executorVersion: 'test',
      reconnect: { type: 'manual' },
    }], [{ ...MOCK_SSH_PROFILE, id: 'linux', displayName: '测试主机' }]);
    const tag = host.querySelector('.sidebar-machine-tag')!;
    expect(tag.firstElementChild?.getAttribute('style')).toContain(sshIconUrl);
    const row = tag.closest('button')!;

    row.dispatchEvent(new PointerEvent('pointerover', { pointerType: 'mouse', bubbles: true }));
    flushSync();
    expect(document.querySelector('[role="tooltip"]')).toBeNull();
    tag.dispatchEvent(new PointerEvent('pointerover', { pointerType: 'touch', bubbles: true }));
    flushSync();
    expect(document.querySelector('[role="tooltip"]')).toBeNull();
    tag.dispatchEvent(new PointerEvent('pointerover', { pointerType: 'mouse', bubbles: true }));
    flushSync();
    const tooltip = document.querySelector('[role="tooltip"]')!;
    expect(tooltip.classList).not.toContain('pill');
    expect(tooltip.textContent).toContain('测试主机');
    expect(tooltip.textContent).toContain(remoteWorkspace.path);
    expect(tooltip.querySelector('[style*="mask"]')?.getAttribute('style')).toContain(linuxIconUrl);
    expect(row.getAttribute('aria-describedby')).toBe(tooltip.id);
    tag.dispatchEvent(new PointerEvent('pointerout', { pointerType: 'mouse', bubbles: true, relatedTarget: row }));
    flushSync();
    expect(document.querySelector('[role="tooltip"]')).toBeNull();
    tag.dispatchEvent(new PointerEvent('pointerover', { pointerType: 'mouse', bubbles: true }));
    flushSync();
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    flushSync();
    expect(document.querySelector('[role="tooltip"]')).toBeNull();

    const trigger = host.querySelector<HTMLButtonElement>(`button[title="${m.sidebar_machine_switch()}"]`)!;
    trigger.click();
    flushSync();
    const remote = document.querySelectorAll<HTMLButtonElement>('[role="menuitemradio"]')[2];
    expect(remote.textContent).toContain('测试主机');
    expect(remote.querySelector('[style*="mask"]')?.getAttribute('style')).toContain(linuxIconUrl);
    remote.click();
    flushSync();
    expect(trigger.querySelector('[style*="mask"]')?.getAttribute('style')).toContain(linuxIconUrl);
    expect(host.querySelector('.sidebar-machine-tag')).toBeNull();
  });

  it('设备菜单汇总各设备的任务状态，触发器只提示其他设备待处理的任务', () => {
    render([emptyWorkspace, remoteWorkspace], {
      运行中: listSession('运行中', emptyWorkspace.id, { running: true }),
      待确认: listSession('待确认', remoteWorkspace.id, { pending: true }),
    });
    const trigger = host.querySelector<HTMLButtonElement>(`button[title="${m.sidebar_machine_switch()}"]`)!;
    trigger.click();
    flushSync();
    const [, local, remote] = document.querySelectorAll<HTMLButtonElement>('[role="menuitemradio"]');
    expect(local.querySelectorAll('.dot-grid-cell')).toHaveLength(9);
    expect(remote.querySelector('[class~="bg-(--color-task-pending)"]')).not.toBeNull();

    local.click();
    flushSync();
    expect(trigger.querySelector('[class~="bg-(--color-task-pending)"]')).not.toBeNull();
    expect(trigger.querySelector('.dot-grid-cell')).toBeNull();
  });

  it('平铺视图同样按所选设备筛选', () => {
    render([emptyWorkspace, remoteWorkspace], {
      local: listSession('本机任务', emptyWorkspace.id),
      remote: listSession('远端任务', remoteWorkspace.id),
    }, null, undefined, SessionListView.Flat);
    host.querySelector<HTMLButtonElement>(`button[title="${m.sidebar_machine_switch()}"]`)!.click();
    flushSync();
    document.querySelectorAll<HTMLButtonElement>('[role="menuitemradio"]')[1].click();
    flushSync();
    expect(host.textContent).toContain('本机任务');
    expect(host.textContent).not.toContain('远端任务');
  });

  it('空工作区展开和收起时都不挂载会话列表容器', () => {
    render();

    const header = emptyWorkspaceHeader();
    const group = header.parentElement;
    expect(group?.childElementCount).toBe(1);

    header.querySelector<HTMLButtonElement>('button')!.click();
    flushSync();

    expect(group?.childElementCount).toBe(1);
  });

  it('当前激活会话所在的无项目分区使用箭头并可手动开合', async () => {
    const session = (id: string, parent: string | null, title: string) =>
      ({
        sessionItem: {
          threadId: id,
          parentThreadId: parent,
          title,
          agentNickname: null,
          lastModified: '2026-09-23',
        },
        agentTurnRunning: false,
        activeBackgroundTasks: [],
        pendingInteractions: [],
      }) as unknown as SessionStatePayload;

    render([], { root: session('root', null, '主任务') }, 'root');

    const groupHeader = host.querySelector<HTMLButtonElement>(
      `button[title="${m.project_unassigned()}"]`,
    )!;
    expect(groupHeader).toBeDefined();
    expect(groupHeader.getAttribute('aria-expanded')).toBe('true');
    const arrow = groupHeader.querySelector('.sidebar-section-chevron svg');
    expect(arrow).not.toBeNull();
    expect(groupHeader.querySelectorAll('svg')).toHaveLength(2);
    expect(groupHeader.querySelector('.sidebar-folder-icon')).toBeNull();
    expect(host.textContent).toContain('主任务');

    groupHeader.click();
    flushSync();
    expect(groupHeader.getAttribute('aria-expanded')).toBe('false');
    expect(groupHeader.querySelector('.sidebar-section-chevron svg')).toBe(arrow);
    await vi.waitFor(() => {
      expect(host.textContent).not.toContain('主任务');
    });

    groupHeader.click();
    flushSync();
    expect(groupHeader.getAttribute('aria-expanded')).toBe('true');
    expect(host.textContent).toContain('主任务');
  });

  it('状态筛选胶囊可按全部、运行中、待处理、未读过滤会话', () => {
    const afterTabLayout = new Set<() => void>();
    vi.stubGlobal('ResizeObserver', class {
      constructor(private readonly callback: () => void) {}
      observe(target: Element) {
        if (target.getAttribute('role') === 'tab') afterTabLayout.add(this.callback);
      }
      unobserve() {}
      disconnect() { afterTabLayout.delete(this.callback); }
    });
    const makeSession = (
      id: string,
      title: string,
      opts: { running?: boolean; pending?: boolean; terminal?: boolean } = {},
    ) =>
      ({
        sessionItem: {
          threadId: id,
          parentThreadId: null,
          title,
          agentNickname: null,
          lastModified: '2026-09-23',
        },
        agentTurnRunning: opts.running ?? false,
        activeBackgroundTasks: opts.terminal ? [{ id: 'terminal-1', command: 'test' }] : [],
        pendingInteractions: opts.pending
          ? [{ type: 'userInput', value: { id: 'req-1', questions: [] } }]
          : [],
      }) as unknown as SessionStatePayload;

    render([], {
      s1: makeSession('s1', '运行中任务', { running: true }),
      s2: makeSession('s2', '待处理任务', { pending: true }),
      s3: makeSession('s3', '普通任务'),
      s4: makeSession('s4', '后台终端任务', { terminal: true }),
    });

    const tabs = [...host.querySelectorAll<HTMLButtonElement>('[role="tab"]')];
    expect(tabs.map((t) => t.textContent?.replace(/\d+/g, '').trim())).toEqual([
      m.sidebar_filter_all(),
      m.sidebar_filter_running(),
      m.sidebar_filter_pending(),
      m.sidebar_filter_unread(),
    ]);

    expect(tabs[1].querySelector('span:last-child')?.classList.contains('opacity-70')).toBe(false);
    expect(tabs[1].textContent).toContain('2');

    // jsdom 没有布局：用不同的按钮宽度覆盖底色移动和缩放。
    tabs.forEach((tab, index) => {
      Object.defineProperties(tab, {
        offsetLeft: { value: [0, 44, 116, 180][index] },
        offsetWidth: { value: [40, 68, 60, 40][index] },
      });
    });
    flushSync(() => afterTabLayout.forEach((callback) => callback()));

    // 切到「运行中」
    tabs[1].click();
    flushSync();
    const indicator = host.querySelector<HTMLElement>('[data-selection-indicator]')!;
    expect(indicator.style.transform).toBe('translateX(44px)');
    expect(indicator.style.width).toBe('68px');
    expect(host.textContent).toContain('运行中任务');
    const terminal = host.querySelector('button[aria-label="后台终端任务"]')!;
    const terminalDescription = m.sidebar_background_terminals_running({ count: 1 });
    expect(document.getElementById(terminal.getAttribute('aria-describedby')!)?.textContent)
      .toBe(terminalDescription);
    const icon = terminal.querySelector<HTMLElement>('[title] > span');
    expect(icon?.style.mask).toContain('terminal-14.svg');
    expect(terminal.querySelector('.dot-grid-cell')).toBeNull();
    expect(host.textContent).not.toContain('待处理任务');
    expect(host.textContent).not.toContain('普通任务');

    // 切到「待处理」
    tabs[2].click();
    flushSync();
    expect(host.querySelector('[data-selection-indicator]')).toBe(indicator);
    expect(indicator.style.transform).toBe('translateX(116px)');
    expect(indicator.style.width).toBe('60px');
    expect(host.textContent).toContain('待处理任务');
    expect(host.textContent).not.toContain('运行中任务');
    expect(host.textContent).not.toContain('后台终端任务');
    expect(host.textContent).not.toContain('普通任务');

    // 切回「全部」
    tabs[0].click();
    flushSync();
    expect(host.textContent).toContain('运行中任务');
    expect(host.textContent).toContain('待处理任务');
    expect(host.textContent).toContain('普通任务');
  });

  it('运行中会话在左侧槽位显示 3x3 点阵加载图标', () => {
    const runningSession = {
      sessionItem: {
        threadId: 'running-1',
        parentThreadId: null,
        title: '正在生成',
        agentNickname: null,
        lastModified: '2026-09-23',
      },
      agentTurnRunning: true,
      activeBackgroundTasks: [],
      pendingInteractions: [],
    } as unknown as SessionStatePayload;

    const { onOpenSession } = render([], { 'running-1': runningSession });

    const row = [...host.querySelectorAll<HTMLElement>('[data-sidebar-row]')].find((el) =>
      el.textContent?.includes('正在生成'),
    )!;
    expect(row.querySelectorAll('.dot-grid-cell')).toHaveLength(9);
    row.querySelector<HTMLButtonElement>('button[aria-label="正在生成"]')!.click();
    expect(onOpenSession).toHaveBeenCalledExactlyOnceWith('running-1');
  });

  it('待处理会话在左侧槽位显示琥珀色圆点', () => {
    const pendingSession = {
      sessionItem: {
        threadId: 'pending-1',
        parentThreadId: null,
        title: '等待确认',
        agentNickname: null,
        lastModified: '2026-09-23',
      },
      agentTurnRunning: false,
      activeBackgroundTasks: [],
      pendingInteractions: [{ type: 'userInput', value: { id: 'req-1', questions: [] } }],
    } as unknown as SessionStatePayload;

    render([], { 'pending-1': pendingSession });

    const row = [...host.querySelectorAll<HTMLElement>('[data-sidebar-row]')].find((el) =>
      el.textContent?.includes('等待确认'),
    )!;
    expect(row.querySelector('[class~="bg-(--color-task-pending)"]')).not.toBeNull();
  });

  it('分栏媒体查询匹配时，侧栏使用 relative 全宽而非 fixed 抽屉定位', () => {
    vi.restoreAllMocks();
    const matchMedia = window.matchMedia.bind(window);
    vi.spyOn(window, 'matchMedia').mockImplementation((query) =>
      Object.defineProperty(matchMedia(query), 'matches', {
        value: query === '(min-width: 768px)' || query === '(prefers-reduced-motion: reduce)',
      }),
    );

    render();

    const aside = host.querySelector('aside')!;
    expect(aside.classList.contains('relative')).toBe(true);
    expect(aside.classList.contains('w-full')).toBe(true);
    expect(aside.classList.contains('fixed')).toBe(false);
  });
});

describe('移动端抽屉', () => {
  it('顶栏收起按钮只用背景响应悬浮，仍可点击收起', () => {
    const { closeSidebar } = render();
    const button = host.querySelector<HTMLButtonElement>(
      `aside button[title="${m.sidebar_collapse()}"]`,
    )!;
    expect(button.classList.contains('hover:bg-surface-hover')).toBe(true);
    expect(button.dataset.foregroundHover).toBeUndefined();
    expect(button.dataset.foregroundPress).toBeUndefined();
    const touch = { pointerType: 'touch', pointerId: 1, isPrimary: true };

    button.dispatchEvent(new PointerEvent('pointerdown', touch));
    expect(button.hasAttribute('data-foreground-pressed')).toBe(false);
    expect(closeSidebar).not.toHaveBeenCalled();
    window.dispatchEvent(new PointerEvent('pointerup', touch));
    button.click();
    expect(closeSidebar).toHaveBeenCalledOnce();
  });

  function drawer() {
    const aside = host.querySelector('aside');
    if (!aside) throw new Error('没有找到侧栏抽屉');
    // jsdom 不做布局，给抽屉一个真实的宽度。
    Object.defineProperty(aside, 'offsetWidth', { configurable: true, value: 256 });
    return aside;
  }

  function scrim() {
    const button = host.querySelector<HTMLButtonElement>(
      `button[aria-label="${m.sidebar_collapse()}"]`,
    );
    if (!button) throw new Error('没有找到遮罩');
    return button;
  }

  function touch(target: Element, type: string, x: number, y: number, time: number) {
    const event = new PointerEvent(type, {
      bubbles: true,
      cancelable: true,
      pointerId: 1,
      pointerType: 'touch',
      isPrimary: true,
      clientX: x,
      clientY: y,
    });
    // 松手速度按时间戳计算，测试里需要可控的时间。
    Object.defineProperty(event, 'timeStamp', { value: time });
    target.dispatchEvent(event);
    flushSync();
  }

  function tapClick(target: Element) {
    target.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, detail: 1 }));
    flushSync();
  }

  function renderRunningSession() {
    const session = createSessionState({
      threadId: 'running-session',
      title: 'Agent 生成中',
      lastModified: '',
      parentThreadId: null,
      agentNickname: null,
      agentRole: null,
      canAcceptDirectInput: true,
    });
    const callbacks = render([], { 'running-session': { ...session, agentTurnRunning: true } });
    return {
      ...callbacks,
      row: host.querySelector<HTMLButtonElement>('button[aria-label="Agent 生成中"]')!,
    };
  }

  function sessionMenuAction(label: string) {
    return Array.from(document.querySelectorAll('button'))
      .find((button) => button.textContent?.trim() === label);
  }

  it('没有悬浮入口时，长按项目也打开统一的操作菜单', () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    render();
    expect(host.querySelector(`button[title="${m.sidebar_workspace_more()}"]`)).toBeNull();
    const project = emptyWorkspaceHeader().querySelector<HTMLButtonElement>(
      `button[aria-label="${emptyWorkspace.name}"]`,
    )!;
    const surface = project.closest<HTMLElement>('[data-sidebar-row]')!;
    const plus = surface.querySelector<HTMLButtonElement>(`button[title="${m.sidebar_new_chat()}"]`)!;
    touch(plus, 'pointerdown', 170, 300, 0);
    vi.advanceTimersByTime(450);
    expect(surface.hasAttribute('data-long-press-feedback')).toBe(false);
    expect(document.querySelector('[role="menu"]')).toBeNull();
    touch(plus, 'pointerup', 170, 300, 500);

    touch(project, 'pointerdown', 120, 300, 0);
    expect(surface.hasAttribute('data-long-press-feedback')).toBe(true);
    expect(project.hasAttribute('data-long-press-feedback')).toBe(false);
    expect(surface.contains(plus)).toBe(true);
    vi.advanceTimersByTime(450);
    expect(surface.hasAttribute('data-long-press-feedback')).toBe(true);
    touch(project, 'pointerup', 120, 300, 500);
    expect(surface.hasAttribute('data-long-press-feedback')).toBe(false);
    tapClick(project);

    const actions = document.querySelectorAll('[role="menu"] [role="menuitem"]');
    expect([...actions].map((action) => action.textContent?.trim()))
      .toEqual([m.project_edit(), m.common_remove()]);
  });

  it('触摸长按会话显示同一份操作菜单，松手不打开会话', () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const { row, onOpenSession, closeSidebar } = renderRunningSession();
    const surface = row.closest<HTMLElement>('[data-sidebar-row]')!;
    expect(host.querySelector(`button[title="${m.sidebar_session_more()}"]`)).toBeNull();

    touch(row, 'pointerdown', 120, 300, 0);
    expect(surface.hasAttribute('data-long-press-feedback')).toBe(true);
    expect(row.hasAttribute('data-long-press-feedback')).toBe(false);
    vi.advanceTimersByTime(449);
    flushSync();
    expect(sessionMenuAction(m.sidebar_archive_session())).toBeUndefined();
    vi.advanceTimersByTime(1);
    flushSync();
    expect(sessionMenuAction(m.chat_header_fork_session())).toBeDefined();
    expect(sessionMenuAction(m.sidebar_rename_session())).toBeDefined();
    expect(sessionMenuAction(m.sidebar_archive_session())).toBeDefined();
    expect(sessionMenuAction(m.sidebar_delete_session())).toBeDefined();
    expect(surface.hasAttribute('data-long-press-feedback')).toBe(true);

    touch(row, 'pointerup', 120, 300, 500);
    expect(surface.hasAttribute('data-long-press-feedback')).toBe(false);
    tapClick(row);
    expect(onOpenSession).not.toHaveBeenCalled();
    expect(closeSidebar).not.toHaveBeenCalled();
    expect(sessionMenuAction(m.sidebar_archive_session())).toBeDefined();

    touch(row, 'pointerdown', 120, 300, 600);
    touch(row, 'pointerup', 120, 300, 640);
    tapClick(row);
    expect(onOpenSession).toHaveBeenCalledExactlyOnceWith('running-session');
    expect(closeSidebar).toHaveBeenCalledOnce();
  });

  it('按住会话后滚动不会打开菜单，键盘菜单键仍可触发', () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const { row, onOpenSession } = renderRunningSession();
    touch(row, 'pointerdown', 120, 300, 0);
    touch(row, 'pointermove', 120, 330, 25);
    vi.advanceTimersByTime(500);
    touch(row, 'pointerup', 120, 330, 500);
    expect(sessionMenuAction(m.sidebar_archive_session())).toBeUndefined();
    expect(onOpenSession).not.toHaveBeenCalled();

    row.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, detail: 0 }));
    flushSync();
    expect(sessionMenuAction(m.sidebar_archive_session())).toBeDefined();
    expect(onOpenSession).not.toHaveBeenCalled();
  });

  it.each(['cancel', 'confirm'] as const)('长按菜单关闭后，删除确认仍指向原会话：%s', async (choice) => {
    const { row, onOpenSession } = renderRunningSession();
    const dialogHost = mount(AppDialogHost, { target: host });
    try {
      vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
      touch(row, 'pointerdown', 120, 300, 0);
      vi.advanceTimersByTime(450);
      touch(row, 'pointerup', 120, 300, 500);
      flushSync();
      sessionMenuAction(m.sidebar_delete_session())!.click();
      flushSync();

      const dialog = host.querySelector('[role="dialog"]')!;
      expect(dialog.textContent).toContain(m.sidebar_delete_session_confirm({ title: 'Agent 生成中' }));
      expect(deleteSession).not.toHaveBeenCalled();
      const button = Array.from(dialog.querySelectorAll('button')).find((button) =>
        button.textContent?.trim() === (choice === 'confirm' ? m.sidebar_delete_session() : m.common_cancel()),
      )!;
      button.click();
      flushSync();
      if (choice === 'confirm') expect(deleteSession).toHaveBeenCalledExactlyOnceWith('running-session');
      else expect(deleteSession).not.toHaveBeenCalled();
      expect(onOpenSession).not.toHaveBeenCalled();
    } finally {
      await unmount(dialogHost);
    }
  });

  it('展开时遮罩接收点按，点一下就收起侧栏', () => {
    const { closeSidebar } = render();
    const button = scrim();

    // 同一属性的两个工具类同时出现时由样式表顺序决定输赢，展开态只能留下 auto。
    expect(button.classList.contains('pointer-events-auto')).toBe(true);
    expect(button.classList.contains('pointer-events-none')).toBe(false);
    expect(button.classList.contains('opacity-0')).toBe(false);

    tapClick(button);
    expect(closeSidebar).toHaveBeenCalledTimes(1);
  });

  it('在会话行上横向拖动，抽屉与遮罩跟手，拖过三分之一松手就收起', () => {
    const { closeSidebar } = render();
    const aside = drawer();
    const row = emptyWorkspaceHeader();

    touch(row, 'pointerdown', 200, 300, 0);
    touch(row, 'pointermove', 185, 302, 16);
    touch(row, 'pointermove', 85, 305, 200);

    expect(aside.style.translate).toBe('-100px');
    expect(aside.style.transitionDuration).toBe('0ms');
    expect(scrim().style.translate).toBe('156px');
    expect(Number(scrim().style.opacity)).toBeCloseTo(156 / 256);

    touch(row, 'pointerup', 85, 305, 600);

    expect(closeSidebar).toHaveBeenCalledTimes(1);
    // 行内位移撤回，由收起态的 class 接着用较短的减速过渡走完。
    expect(aside.style.translate).toBe('');
    expect(aside.style.transitionDuration).toBe('240ms');
    expect(scrim().style.opacity).toBe('');
  });

  it('拖得不够远松手会弹回，不收起侧栏', () => {
    const { closeSidebar } = render();
    const aside = drawer();
    const row = emptyWorkspaceHeader();

    touch(row, 'pointerdown', 200, 300, 0);
    touch(row, 'pointermove', 185, 300, 16);
    touch(row, 'pointermove', 145, 300, 300);
    touch(row, 'pointerup', 145, 300, 700);

    expect(closeSidebar).not.toHaveBeenCalled();
    expect(aside.style.translate).toBe('');
    expect(aside.style.transitionDuration).toBe('240ms');
  });

  it('关闭时从聊天左边缘向右拖动，抽屉跟手并在超过阈值后打开', () => {
    const chat = document.createElement('div');
    host.append(chat);
    const { openSidebar } = render([], {}, null, { showSidebar: false, edgeGestureTarget: chat });
    const aside = drawer();
    vi.spyOn(aside, 'getBoundingClientRect').mockReturnValue(new DOMRect(-256, 0, 256, 760));

    touch(chat, 'pointerdown', 28, 300, 0);
    touch(chat, 'pointermove', 42, 302, 16);
    touch(chat, 'pointermove', 142, 305, 200);
    expect(aside.style.translate).toBe('-156px');
    expect(scrim().style.translate).toBe('100px');
    touch(chat, 'pointerup', 142, 305, 600);

    expect(openSidebar).toHaveBeenCalledOnce();
    expect(aside.style.translate).toBe('');
  });

  it('聊天中间横滑和左侧纵向滚动都不会打开抽屉', () => {
    const chat = document.createElement('div');
    host.append(chat);
    const { openSidebar } = render([], {}, null, { showSidebar: false, edgeGestureTarget: chat });
    const aside = drawer();
    touch(chat, 'pointerdown', 120, 300, 0);
    touch(chat, 'pointermove', 200, 300, 16);
    touch(chat, 'pointerup', 235, 300, 32);
    touch(chat, 'pointerdown', 20, 300, 60);
    touch(chat, 'pointermove', 24, 360, 76);
    touch(chat, 'pointerup', 25, 460, 92);
    expect(aside.style.translate).toBe('');
    expect(openSidebar).not.toHaveBeenCalled();
  });

  it('向左快甩时即使只拖了一小段也收起', () => {
    const { closeSidebar } = render();
    drawer();
    const row = emptyWorkspaceHeader();

    touch(row, 'pointerdown', 200, 300, 0);
    touch(row, 'pointermove', 185, 300, 16);
    touch(row, 'pointermove', 150, 300, 40);
    touch(row, 'pointerup', 130, 300, 60);

    expect(closeSidebar).toHaveBeenCalledTimes(1);
  });

  it('纵向滑动留给列表滚动，抽屉不跟手', () => {
    render();
    const aside = drawer();
    const row = emptyWorkspaceHeader();

    touch(row, 'pointerdown', 200, 300, 0);
    touch(row, 'pointermove', 196, 330, 16);
    touch(row, 'pointermove', 150, 360, 32);

    expect(aside.style.translate).toBe('');
    expect(aside.style.transitionDuration).toBe('');
  });

  it('拖过抽屉之后补发的点击不会误触手指下的按钮，之后的点按照常生效', () => {
    const { onStartNewSession } = render();
    drawer();
    const button = emptyWorkspaceHeader().querySelector<HTMLButtonElement>('button[title]')!;

    touch(button, 'pointerdown', 200, 300, 0);
    touch(button, 'pointermove', 170, 300, 16);
    touch(button, 'pointerup', 170, 300, 400);
    tapClick(button);
    expect(onStartNewSession).not.toHaveBeenCalled();

    touch(button, 'pointerdown', 200, 300, 500);
    touch(button, 'pointerup', 200, 300, 560);
    tapClick(button);
    expect(onStartNewSession).toHaveBeenCalledTimes(1);
  });
});
