import { mockViewportUi } from '../agent-viewport/mockViewportUi.svelte';
import type { BridgeClient } from '$lib/appServer';
import { MockAction } from '$lib/bridge/mock';
import * as m from '$lib/paraglide/messages.js';
import { Bot, Play, Terminal, CircleAlert } from '@lucide/svelte';
import type { MockScenarioActions, MockSection } from './types';

export function viewportScenarios(
  { act, api, trigger }: MockScenarioActions,
  bridge: BridgeClient,
): MockSection[] {
  async function openAndroidViewportMock() {
    mockViewportUi.mode = { type: 'preview' };
    const threadId = bridge.navigation.activeThreadId;
    if (!threadId) throw new Error('打开副屏 Mock 前必须先选择会话');
    await bridge.rpc('i-mock/workspace/android', { threadId, panel: 'currentTurn' });
  }

  async function openFailingAgentViewportMock() {
    await openAgentViewportMock(bridge);
    await bridge.rpc('i-mock/workspace/failNext');
  }

  async function runMinimizedViewportMock() {
    const threadId = bridge.navigation.activeThreadId;
    if (!threadId) throw new Error('打开副屏 Mock 前必须先选择会话');
    await bridge.rpc('i-platform/workspace/panel/set', { threadId, panel: 'icon' });
    trigger(MockAction.StreamRichContent);
  }

  async function showViewportSmallWindowMock() {
    const threadId = bridge.navigation.activeThreadId;
    if (!threadId) throw new Error('打开副屏 Mock 前必须选择会话');
    await openAgentViewportMock(bridge);
    await bridge.rpc('i-platform/workspace/layout/set', { threadId, layout: 'windowed' });
  }

  return [
    {
      id: 'dock',
      tab: 'main',
      title: 'Dock',
      entries: [
        {
          label: m.mock_background_terminal_live(),
          icon: Terminal,
          title: m.mock_background_terminal_live_hint(),
          run: act(MockAction.ToggleBackgroundTerminalActivity),
        },
        {
          label: m.mock_background_terminal_long(),
          icon: Terminal,
          title: m.mock_background_terminal_long_hint(),
          run: act(MockAction.ToggleBackgroundTerminalActivity, 'long'),
        },
        { label: 'Plan', icon: Play, iconClass: 'text-teal-500', run: act(MockAction.PlanUpdate) },
        {
          label: 'BG Task',
          icon: Play,
          iconClass: 'text-purple-500',
          run: act(MockAction.ToggleBackgroundTask),
        },
        {
          label: 'BG Clean',
          icon: Terminal,
          iconClass: 'text-purple-500',
          run: act(MockAction.ShowBackgroundTerminals),
        },
        {
          label: 'Task Track',
          icon: Terminal,
          iconClass: 'text-purple-500',
          title: 'Plan + 5 个后台任务，查看胶囊轨道折叠与横滑',
          run: act(MockAction.ShowTaskTrack),
        },
      ],
    },
    {
      id: 'viewport',
      tab: 'main',
      title: 'Viewport',
      entries: [
        {
          label: 'Agent Viewport',
          icon: Bot,
          iconClass: 'text-cyan-500',
          run: api('open agent viewport', () => openAgentViewportMock(bridge)),
        },
        {
          label: m.mock_viewport_ui_unavailable(),
          icon: CircleAlert,
          run: api('unsupported viewport UI', async () => {
            await openAgentViewportMock(bridge);
            mockViewportUi.mode = { type: 'unsupported' };
          }),
        },
        {
          label: m.mock_android_viewport(),
          icon: Bot,
          iconClass: 'text-cyan-500',
          run: api('Android viewport', openAndroidViewportMock),
        },
        {
          label: m.mock_viewport_completion(),
          icon: Bot,
          iconClass: 'text-cyan-500',
          run: api('minimized viewport completion', runMinimizedViewportMock),
        },
        {
          label: m.mock_viewport_failure(),
          icon: Bot,
          iconClass: 'text-cyan-500',
          run: api('workspace failure', openFailingAgentViewportMock),
        },
        {
          label: m.mock_viewport_small_window(),
          icon: Bot,
          iconClass: 'text-cyan-500',
          run: api('windowed workspace', showViewportSmallWindowMock),
        },
      ],
    },
  ];
}

export async function openAgentViewportMock(bridge: BridgeClient) {
  mockViewportUi.mode = { type: 'preview' };
  const threadId = bridge.navigation.activeThreadId;
  if (!threadId) throw new Error('打开副屏 Mock 前必须先选择会话');
  await bridge.rpc('i-platform/workspace/panel/set', {
    threadId,
    panel: 'currentTurn',
  });
}
