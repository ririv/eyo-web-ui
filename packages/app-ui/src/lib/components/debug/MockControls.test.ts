// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';
import { flushSync, mount, unmount } from 'svelte';
import { BRIDGE_CONTEXT_KEY } from '$lib/appServer';
import { MockAction } from '$lib/bridge/mock';
import { appPlatform } from '$lib/stores/appPlatform.svelte';
import { appView, AppViewType } from '$lib/stores/appState.svelte';
import { sharedMessageStore } from '$lib/stores/sharedMessageStore.svelte';
import * as m from '$lib/paraglide/messages.js';
import { androidMockToolGroups } from '$lib/bridge/mock/fixtures/androidTools';
import * as developmentFeatures from '$lib/developmentFeatures';
import MockControls from './MockControls.svelte';
import { mockSidebarDragGuide } from './mockSidebarDragGuide.svelte';

const runtime = vi.hoisted(() => ({
  subscribe: vi.fn(() => vi.fn()),
  getState: () => ({ type: 'inactive' }),
}));

vi.mock('$lib/plugins/pluginRuntimeContext', async (importOriginal) => ({
  ...(await importOriginal<typeof import('$lib/plugins/pluginRuntimeContext')>()),
  useAppPluginRuntime: () => runtime,
}));
vi.mock('$lib/bridge/mockMode', () => ({ isMock: true }));

let mounted: ReturnType<typeof MockControls> | undefined;
const initialUrl = window.location.href;

afterEach(async () => {
  if (mounted) await unmount(mounted);
  mounted = undefined;
  mockSidebarDragGuide.consume();
  appView.switchToChat(true);
  sharedMessageStore.list = [];
  window.history.replaceState(null, '', initialUrl);
  document.body.replaceChildren();
  localStorage.clear();
  sessionStorage.clear();
  vi.clearAllMocks();
  vi.restoreAllMocks();
});

function render(mode: 'scenarios' | 'featuresOnly') {
  const unsubscribe = vi.fn();
  const bridge = {
    subscribe: vi.fn(() => unsubscribe),
    navigation: { activeThreadId: null, subscribe: () => () => {} },
    debugTrigger: vi.fn(),
    rpc: vi.fn().mockResolvedValue(undefined),
  };
  appPlatform.set('android');
  window.history.replaceState(null, '', '?mock');
  mounted = mount(MockControls, {
    target: document.body,
    context: new Map([[BRIDGE_CONTEXT_KEY, bridge]]),
    props: { mode, rightPanelInputMode: 'system' },
  });
  flushSync();
  return { bridge, unsubscribe };
}

function findButton(label: string) {
  return Array.from(document.querySelectorAll('button')).find(
    (button) => button.textContent?.trim() === label,
  );
}

function findPanelControl(label: string) {
  return document.querySelector<HTMLButtonElement>(`button[aria-label="${label}"]`);
}

function searchFor(label: string) {
  const input = document.querySelector<HTMLInputElement>('input[type="search"]')!;
  input.value = label;
  flushSync(() => input.dispatchEvent(new Event('input', { bubbles: true })));
  return input;
}

it('侧栏场景能安排下一次会话操作延迟，不执行删除或创建分支', () => {
  const { bridge } = render('scenarios');
  searchFor(m.mock_sidebar_delay_session_action());
  findButton(m.mock_sidebar_delay_session_action())!.click();
  expect(bridge.rpc).toHaveBeenCalledExactlyOnceWith('i-mock/sessionAction/delayNext');
});

it('保留原场景入口，搜索跨标签显示设置场景并可执行', () => {
  const { bridge } = render('scenarios');
  expect(document.querySelector('[role="switch"]')).toBeNull();
  expect(findButton('Messages')).toBeDefined();
  expect(findButton('Account: API Key')).toBeUndefined();

  const search = document.querySelector<HTMLInputElement>('input[type="search"]');
  expect(search).not.toBeNull();
  search!.value = 'Account: API Key';
  search!.dispatchEvent(new Event('input', { bubbles: true }));
  flushSync();

  expect(findButton('Messages')).toBeUndefined();
  const result = findButton('Account: API Key');
  expect(result).toBeDefined();
  result!.click();
  expect(bridge.debugTrigger).toHaveBeenCalledExactlyOnceWith(MockAction.AccountApiKey, undefined);
});

it('仅实验性功能模式不挂载场景入口，卸载时释放订阅', async () => {
  vi.spyOn(developmentFeatures, 'experimentalFeatureControl')
    .mockReturnValue({ type: 'available', enabled: true });
  const toggle = vi.spyOn(developmentFeatures, 'reloadWithExperimentalFeatures')
    .mockImplementation(() => {});
  const { unsubscribe } = render('featuresOnly');
  expect(document.body.textContent).toContain(m.debug_development_features());
  const control = document.querySelector<HTMLButtonElement>('[role="switch"]')!;
  expect(control.getAttribute('aria-checked')).toBe('true');
  flushSync(() => control.click());
  expect(toggle).toHaveBeenCalledExactlyOnceWith(false);
  expect(document.querySelector('input[type="search"]')).toBeNull();
  expect(findButton('Messages')).toBeUndefined();

  const releasePlugin = runtime.subscribe.mock.results[0]?.value;
  expect(releasePlugin).toBeDefined();
  await unmount(mounted!);
  mounted = undefined;
  expect(unsubscribe).toHaveBeenCalledTimes(1);
  expect(releasePlugin).toHaveBeenCalledTimes(1);
});

it('模拟 Android 时提供各原生工具的场景，切到其他平台后搜索也不可见', () => {
  const { bridge } = render('scenarios');
  expect(findButton(m.mock_android_tools())).toBeUndefined();
  flushSync(() => findButton(m.mock_tab_tools())!.click());
  expect(findButton(m.mock_android_tools())).toBeDefined();
  for (const [namespace, tools] of Object.entries(androidMockToolGroups)) {
    for (const tool of Object.keys(tools)) {
      expect(document.querySelector(`button[title="${namespace}.${tool}"]`)).not.toBeNull();
    }
  }
  const input = document.querySelector<HTMLInputElement>('input[type="search"]')!;
  input.value = 'android_display.screenshot';
  input.dispatchEvent(new Event('input', { bubbles: true }));
  flushSync();
  document.querySelector<HTMLButtonElement>('button[title="android_display.screenshot"]')!.click();
  expect(bridge.debugTrigger).toHaveBeenCalledExactlyOnceWith(
    MockAction.AndroidToolCall, 'android_display.screenshot',
  );
  for (const os of ['ios', 'macos', 'windows', 'linux']) {
    flushSync(() => appPlatform.set(os));
    expect(findButton(m.mock_android_tools())).toBeUndefined();
    expect(document.querySelector('button[title="android_display.screenshot"]')).toBeNull();
  }
});

it('工具调用和子代理放在工具标签，主标签的全局搜索仍能执行场景', () => {
  const { bridge } = render('scenarios');
  expect(findButton(m.mock_tool_calls_section())).toBeUndefined();
  expect(findButton(m.mock_subagent_section())).toBeUndefined();
  flushSync(() => findButton(m.mock_tab_tools())!.click());
  expect(findButton(m.mock_tool_calls_section())).toBeDefined();
  expect(findButton(m.mock_subagent_section())).toBeDefined();
  expect(findButton(m.mock_subagent_live())).toBeDefined();
  expect(findButton('Messages')).toBeUndefined();
  flushSync(() => findButton(m.mock_tab_main())!.click());
  searchFor(m.mock_subagent_states());
  flushSync(() => findButton(m.mock_subagent_states())!.click());
  expect(bridge.debugTrigger).toHaveBeenCalledExactlyOnceWith(MockAction.CollabToolCall, 'mixedStates');
});

it('设置通知不切换页面，侧栏引导切页时也保留面板和搜索内容', () => {
  render('scenarios');
  appView.selectSettingsPage('appearance', true);
  const beforeNotification = window.location.hash;
  const settingsError = m.welcome_model_load_failed();
  const search = searchFor(settingsError);
  flushSync(() => findButton(settingsError)!.click());
  expect(window.location.hash).toBe(beforeNotification);
  expect(sharedMessageStore.list.some(({ text }) => text === settingsError)).toBe(true);
  expect(findPanelControl(m.mock_controls_close())).not.toBeNull();
  expect(search.value).toBe(settingsError);

  const sidebarGuide = m.mock_sidebar_drag_guide();
  searchFor(sidebarGuide);
  flushSync(() => findButton(sidebarGuide)!.click());
  expect(appView.current).toBe(AppViewType.Chat);
  expect(mockSidebarDragGuide.requested).toBe(true);
  expect(findPanelControl(m.mock_controls_close())).not.toBeNull();
  expect(search.value).toBe(sidebarGuide);
});

it('只有点关闭才收起面板，同一标签页重新挂载时保留手动选择', async () => {
  render('scenarios');
  const close = findPanelControl(m.mock_controls_close())!;
  flushSync(() => {
    document.body.click();
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  });
  expect(findPanelControl(m.mock_controls_close())).toBe(close);

  flushSync(() => close.click());
  expect(findPanelControl(m.mock_controls_close())).toBeNull();
  expect(findPanelControl(m.mock_controls_open())).not.toBeNull();

  await unmount(mounted!);
  render('scenarios');
  expect(findPanelControl(m.mock_controls_close())).toBeNull();
  flushSync(() => findPanelControl(m.mock_controls_open())!.click());
  expect(findPanelControl(m.mock_controls_close())).not.toBeNull();
});
