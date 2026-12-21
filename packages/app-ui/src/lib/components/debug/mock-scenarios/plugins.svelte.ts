import { onMount } from 'svelte';
import type { BridgeClient } from '$lib/appServer';
import type {
  AppServerClientToolCallParams,
  AppServerClientToolCallResponse,
} from '@ririv/codex-api';
import { MockAction } from '$lib/bridge/mock';
import { MOCK_CALL_APP_UI_TOOL } from '$lib/bridge/mock/app-ui-tools';
import { AppPluginCapability, UiSlot } from '@ririv/app-plugin-runtime';
import { useAppPluginRuntime } from '$lib/plugins/pluginRuntimeContext';
import { mcpPluginDetailKey } from '$lib/navigation/mcpPluginPage';
import { invalidateMcpServerCatalog, mcpServerCatalogFor } from '$lib/plugins/mcpServerCatalog.svelte';
import * as m from '$lib/paraglide/messages.js';
import { appView } from '$lib/stores/appState.svelte';
import { BuildFeature, isFeatureEnabled } from '$lib/developmentFeatures';
import {
  createMockSlotPlugin,
  MOCK_SLOT_DEMOS,
  mockSlotPluginId,
  type MockSlotDemoId,
} from '../mockSlotPlugins';
import { mockStartupPreview } from '../mockStartupPreview.svelte';
import { Bug, Bot, X, Webhook } from '@lucide/svelte';
import { only, type MockScenarioActions, type MockSection } from './types';

export function createMockPluginScenarios(bridge: BridgeClient) {
  const appPluginsEnabled = isFeatureEnabled(BuildFeature.ApplicationPlugins);
  const pluginRuntime = useAppPluginRuntime();
  let pluginRevision = $state(0);
  let dynamicBackground: { pluginId: string; packageId: string } | null = null;

  onMount(() => pluginRuntime.subscribe(() => (pluginRevision += 1)));

  function dynamicToolParams(
    namespace: 'app_plugin',
    tool: string,
    args: Record<string, unknown>,
  ): AppServerClientToolCallParams {
    return {
      threadId: bridge.navigation.activeThreadId ?? 'mock-dynamic-tool-thread',
      turnId: 'mock-dynamic-tool-turn',
      callId: `mock-dynamic-tool-${namespace}-${tool}`,
      namespace,
      tool,
      arguments: args as AppServerClientToolCallParams['arguments'],
    };
  }

  function dynamicToolJson(response: AppServerClientToolCallResponse): Record<string, unknown> {
    const item = response.contentItems[0];
    if (!response.success || !item || item.type !== 'inputText') {
      throw new Error(item?.type === 'inputText' ? item.text : '动态插件工具调用失败');
    }
    return JSON.parse(item.text) as Record<string, unknown>;
  }

  function callAppUiTool(params: AppServerClientToolCallParams) {
    return bridge.rpc<AppServerClientToolCallResponse>(MOCK_CALL_APP_UI_TOOL, params);
  }

  async function runDynamicBackground(): Promise<void> {
    if (dynamicBackground) throw new Error('Mock 动态背景已经定义');
    const defined = dynamicToolJson(
      await callAppUiTool(
        dynamicToolParams('app_plugin', 'define', {
          plugin: { type: 'new', prefix: 'ocean' },
          name: { en: 'Ocean background', zh: '海洋背景' },
          purpose: { en: 'Show an ocean background and matching theme', zh: '显示海洋背景与配套主题' },
          appearance: { type: 'emoji', value: '🌊' },
          capabilities: [AppPluginCapability.Theme, AppPluginCapability.UiSlots],
          code: {
            client: `return {
  apply(ctx) {
    ctx.theme.registerTheme(ctx, {
      id: api.pluginId + ".ocean",
      name: { en: "Ocean", zh: "海洋" },
      tokens: {
        light: { "--color-bg-primary": "#effaff", "--color-bg-secondary": "#f7fcff" },
        dark: { "--color-bg-primary": "#071a2b", "--color-bg-secondary": "#0b2238" },
      },
      autoEnable: true,
    })
    ctx.uiSlots.register(ctx, {
      name: api.UiSlot.ShellBackground,
      id: api.pluginId + ".ocean-background",
      renderer: {
        mount(host) {
          const ocean = document.createElement("div")
          ocean.setAttribute("aria-hidden", "true")
          ocean.style.cssText = "position:absolute;inset:0;background-image:linear-gradient(rgba(255,255,255,.32),rgba(255,255,255,.08)),url(" + JSON.stringify(api.assets.url("./assets/ocean.svg")) + ");background-position:center;background-size:cover"
          host.append(ocean)
          return () => ocean.remove()
        },
      },
    })
  },
}`,
          },
          assets: [
            {
              path: './assets/ocean.svg',
              mediaType: 'image/svg+xml',
              encoding: 'utf8',
              content: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1600 900"><defs><linearGradient id="sky" x2="0" y2="1"><stop stop-color="#dff7ff"/><stop offset="1" stop-color="#b9e7f7"/></linearGradient><linearGradient id="sea" x2="0" y2="1"><stop stop-color="#7dd3fc"/><stop offset="1" stop-color="#0e7490"/></linearGradient></defs><rect width="1600" height="900" fill="url(#sky)"/><circle cx="1260" cy="170" r="92" fill="#fff7c2" opacity=".8"/><path d="M0 470 Q200 410 400 470 T800 470 T1200 470 T1600 470 V900 H0Z" fill="url(#sea)" opacity=".82"/><path d="M0 560 Q180 500 360 560 T720 560 T1080 560 T1440 560 T1800 560" fill="none" stroke="#e0f7ff" stroke-width="18" opacity=".55"/></svg>`,
            },
          ],
        }),
      ),
    );
    dynamicBackground = {
      pluginId: String(defined.pluginId),
      packageId: String(defined.packageId),
    };
    const response = await callAppUiTool(
      dynamicToolParams('app_plugin', 'run', {
        pluginId: dynamicBackground.pluginId,
        packageId: dynamicBackground.packageId,
        mode: 'run',
      }),
    );
    if (!response.success) {
      dynamicBackground = null;
      dynamicToolJson(response);
    }
  }

  async function stopDynamicBackground(): Promise<void> {
    if (!dynamicBackground) throw new Error('Mock 动态背景尚未运行');
    dynamicToolJson(
      await callAppUiTool(
        dynamicToolParams('app_plugin', 'undefine', {
          pluginId: dynamicBackground.pluginId,
        }),
      ),
    );
    dynamicBackground = null;
  }

  function isMockSlotActive(id: MockSlotDemoId): boolean {
    void pluginRevision;
    return pluginRuntime.getState(mockSlotPluginId(id)).type === 'active';
  }

  async function toggleMockSlot(id: MockSlotDemoId): Promise<Record<string, unknown>> {
    const pluginId = mockSlotPluginId(id);
    if (isMockSlotActive(id)) {
      await pluginRuntime.uninstall(pluginId);
      if (id === UiSlot.StartupVisual && mockStartupPreview.mode === 'loading') {
        mockStartupPreview.setMode('idle');
      }
      return { slot: id, active: false };
    }

    await pluginRuntime.install(createMockSlotPlugin(id));
    if (id === UiSlot.RightPanelContent) {
      appView.switchToChat();
      appView.openRightPanel(`${pluginId}.panel`, false);
    } else if (id === UiSlot.StartupVisual) {
      mockStartupPreview.setMode('loading');
    }
    return { slot: id, active: true };
  }

  return function pluginScenarios({ act, api, trigger }: MockScenarioActions): MockSection[] {
    const mcpScenario = (action: typeof MockAction.PluginMcpEmpty | typeof MockAction.PluginMcpError | typeof MockAction.PluginStateReset) => () => {
      trigger(action);
      invalidateMcpServerCatalog(bridge);
    };
    return [
      ...(appPluginsEnabled
        ? [
            {
              id: 'ui-slots',
              tab: 'main' as const,
              title: 'UI Slots',
              entries: MOCK_SLOT_DEMOS.map((demo) => ({
                label: demo.label,
                icon: Webhook,
                iconClass: 'text-text-tertiary',
                title: demo.id,
                pressed: () => isMockSlotActive(demo.id),
                run: api(`UI Slot: ${demo.id}`, () => toggleMockSlot(demo.id)),
              })),
            },
          ]
        : []),
      {
        id: 'plugins',
        tab: 'main',
        title: 'Plugins',
        entries: [
          { label: 'Skills Empty', icon: Bug, run: act(MockAction.PluginSkillsEmpty) },
          {
            label: 'Skills Error',
            icon: Bug,
            iconClass: 'text-red-500',
            run: act(MockAction.PluginSkillsError),
          },
          { label: 'MCP Empty', icon: Bug, run: mcpScenario(MockAction.PluginMcpEmpty) },
          {
            label: m.mock_mcp_tools_slow(), icon: Bug,
            run: () => {
              trigger(MockAction.PluginMcpSlowTools);
              const catalog = mcpServerCatalogFor(bridge);
              catalog.invalidate();
              appView.switchToPlugins('mcp');
              void catalog.refresh();
            },
          },
          { label: m.plugins_tabs_discover(), icon: Bug, run: () => appView.switchToPlugins('discover') },
          {
            label: m.plugins_mcp_registry_title(), icon: Bug,
            run: () => appView.openPluginDetail('discover', mcpPluginDetailKey({ type: 'registry' })),
          },
          ...only(isFeatureEnabled(BuildFeature.PluginMarketplace), [
            { label: 'Market Empty', icon: Bug, run: act(MockAction.PluginMarketEmpty) },
            { label: 'Market Sync Failed', icon: Bug, run: act(MockAction.PluginMarketSyncFailed) },
          ]),
          {
            label: 'MCP Error',
            icon: Bug,
            iconClass: 'text-red-500',
            run: mcpScenario(MockAction.PluginMcpError),
          },
          { label: 'Reset Plugins', icon: Bug, run: mcpScenario(MockAction.PluginStateReset) },
          ...only(appPluginsEnabled, [
            {
              label: 'Ocean Background Run',
              icon: Bot,
              iconClass: 'text-blue-500',
              run: api('app_plugin/run ocean background', runDynamicBackground),
            },
            {
              label: 'Ocean Background Stop',
              icon: X,
              iconClass: 'text-blue-500',
              run: api('app_plugin/undefine ocean background', stopDynamicBackground),
            },
          ]),
        ],
      },
    ];
  };
}
