import { McpServerState } from '$lib/types';
import { sharedMessageStore } from '$lib/stores/sharedMessageStore.svelte';
import { MockAction } from '../actions';
import { mockPatchFromRenderItems } from '../fixtures';
import { type MockScenarioContext, type MockScenarioEntry } from './scenarioContext';

export const diagnosticScenarios = [
  [
    MockAction.NotifyInfo,
    (ctx, _active) => {
      sharedMessageStore.info(
        'Multi-line alignment test: This message is used to check if the width, padding, font size, line height, and icon alignment match perfectly in the SharedKit notification component.',
      );
    },
  ],
  [
    MockAction.NotifySuccess,
    (ctx, _active) => {
      sharedMessageStore.success('Your changes have been saved successfully!');
    },
  ],
  [
    MockAction.NotifyWarning,
    (ctx, _active) => {
      sharedMessageStore.warning('Your session is about to expire in 5 minutes.');
    },
  ],
  [
    MockAction.NotifyError,
    (ctx, _active) => {
      sharedMessageStore.error('Failed to connect to the model server. Please try again.');
    },
  ],
  [
    MockAction.ToggleAuth,
    (ctx, _active) => ctx.toggleAccountScenario(),
  ],
  [
    MockAction.ToggleMcpStatus,
    (ctx, { activeId }) => {
      {
        const currentStatus = ctx.getState().sessions[activeId]?.mcpStartupStatus;
        const next = currentStatus
          ? null
          : {
              filesystem: { state: McpServerState.Ready },
              github: { state: McpServerState.Starting },
              search: { state: McpServerState.Ready },
              postgres: { state: McpServerState.Starting },
              memory: { state: McpServerState.Ready },
              weather: { state: McpServerState.Starting },
              docker: { state: McpServerState.Cancelled },
            };
        console.log(
          `[MockBridge] toggling MCP status. Current: ${!!currentStatus} -> Next: ${!!next}`,
        );
        ctx.updateSession({ mcpStartupStatus: next });
        return;
      }
    },
  ],
  [
    MockAction.McpStatusStarting,
    (ctx, _active) => {
      {
        ctx.updateSession({
          mcpStartupStatus: {
            filesystem: { state: McpServerState.Ready },
            github: { state: McpServerState.Starting },
            search: { state: McpServerState.Starting },
            postgres: { state: McpServerState.Starting },
            memory: { state: McpServerState.Ready },
            weather: { state: McpServerState.Ready },
            docker: { state: McpServerState.Cancelled },
          },
        });
        return;
      }
    },
  ],
  [
    MockAction.McpStatusFailed,
    (ctx, _active) => {
      {
        ctx.updateSession({
          mcpStartupStatus: {
            filesystem: { state: McpServerState.Ready },
            github: { state: McpServerState.Failed, error: 'Connection timeout after 10s' },
            search: { state: McpServerState.Ready },
            postgres: { state: McpServerState.Failed, error: 'Database authentication failed' },
            memory: { state: McpServerState.Ready },
            weather: { state: McpServerState.Ready },
            docker: { state: McpServerState.Cancelled },
          },
        });
        return;
      }
    },
  ],
  [
    MockAction.McpStatusReady,
    (ctx, _active) => {
      {
        ctx.updateSession({
          mcpStartupStatus: {
            filesystem: { state: McpServerState.Ready },
            github: { state: McpServerState.Ready },
            search: { state: McpServerState.Ready },
            postgres: { state: McpServerState.Ready },
            memory: { state: McpServerState.Ready },
            weather: { state: McpServerState.Ready },
            docker: { state: McpServerState.Ready },
          },
        });
        return;
      }
    },
  ],
  [
    MockAction.McpStatusClear,
    (ctx, _active) => {
      {
        ctx.updateSession({ mcpStartupStatus: null });
        return;
      }
    },
  ],
  [
    MockAction.EnvironmentConnecting,
    (ctx, _active) => ctx.updateSession({ environmentConnection: { state: 'connecting', environmentId: 'ssh:mac-mini', name: 'mac-mini' } }),
  ],
  [
    MockAction.EnvironmentFailed,
    (ctx, _active) =>
      ctx.updateSession({
        environmentConnection: { state: 'failed', environmentId: 'ssh:mac-mini', name: 'mac-mini', error: 'ssh: connect to host mac-mini port 22: Connection refused' },
      }),
  ],
  [
    MockAction.EnvironmentClear,
    (ctx, _active) => ctx.updateSession({ environmentConnection: null }),
  ],
  [
    MockAction.AccountNeedsLogin,
    (ctx, _active) => {
      ctx.setAccountScenario('needsLogin');
    },
  ],
  [
    MockAction.AccountSignedIn,
    (ctx, _active) => {
      ctx.setAccountScenario('signedIn');
    },
  ],
  [
    MockAction.AccountNoAuthRequired,
    (ctx, _active) => {
      ctx.setAccountScenario('noAuthRequired');
    },
  ],
  [
    MockAction.AccountApiKey,
    (ctx, _active) => {
      ctx.setAccountScenario('apiKey');
    },
  ],
  [
    MockAction.PluginSkillsEmpty,
    (ctx, _active) => {
      ctx.setPluginScenario('skills', 'empty');
      sharedMessageStore.info('Skills mock 已切换为空列表，重新打开插件页或切换 tab 查看');
    },
  ],
  [
    MockAction.PluginSkillsError,
    (ctx, _active) => {
      ctx.setPluginScenario('skills', 'error');
      sharedMessageStore.info('Skills mock 已切换为加载失败，重新打开插件页或切换 tab 查看');
    },
  ],
  [
    MockAction.PluginMcpEmpty,
    (ctx, _active) => {
      ctx.setPluginScenario('mcp', 'empty');
      sharedMessageStore.info('MCP mock 已切换为空列表，重新打开插件页或切换 tab 查看');
    },
  ],
  [
    MockAction.PluginMcpError,
    (ctx, _active) => {
      ctx.setPluginScenario('mcp', 'error');
      sharedMessageStore.info('MCP mock 已切换为加载失败，重新打开插件页或切换 tab 查看');
    },
  ],
  [
    MockAction.PluginMcpSlowTools,
    (ctx, _active) => {
      ctx.setPluginScenario('mcp', 'slow-tools');
    },
  ],
  [
    MockAction.PluginMarketEmpty,
    (ctx, _active) => {
      ctx.setPluginScenario('market', 'empty');
      sharedMessageStore.info('插件市场 mock 已清空，重新打开插件页查看发现页引导');
    },
  ],
  [
    MockAction.PluginMarketSyncFailed,
    (ctx, _active) => {
      ctx.setPluginScenario('market', 'error');
      sharedMessageStore.info('重新打开插件页，点击重试查看官方市场同步过程');
    },
  ],
  [
    MockAction.PluginStateReset,
    (ctx, _active) => {
      ctx.setPluginScenario('all', 'normal');
      sharedMessageStore.info('插件 mock 已恢复默认状态，重新打开插件页或切换 tab 查看');
    },
  ],
  [
    MockAction.ModelLoading,
    (ctx, _active) => {
      ctx.setModelLoadingDelay(true);
    },
  ],
  [
    MockAction.ModelLoadingClear,
    (ctx, _active) => {
      ctx.setModelLoadingDelay(false);
    },
  ],
  [
    MockAction.Clear,
    (ctx, _active) => {
      ctx.updateSession(mockPatchFromRenderItems([]));
    },
  ],
] satisfies readonly MockScenarioEntry[];
