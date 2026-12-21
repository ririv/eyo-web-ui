import { mockRpcRoutes } from '../rpc';
import { mockWorkspaceDemoPlugin } from '../fixtures/workspaceDemoPlugin';
import { mockMcpServerIcons } from '../fixtures/mcpServerIcons';
import { mockMcpRegistryList } from '../fixtures/mcpRegistry';
import { MockPluginMarketplace } from '../fixtures/pluginMarketplace';
import type { AppServerListMcpServerStatusParams } from '@ririv/codex-api';

export type MockPluginScenario = 'normal' | 'empty' | 'error';
export type MockPluginScenarioArgs =
  | [target: 'skills' | 'all', scenario: MockPluginScenario]
  | [target: 'mcp', scenario: MockPluginScenario | 'slow-tools']
  | [target: 'market', scenario: MockPluginScenario];

type MockNotify = (method: string, params: Record<string, unknown>) => void;

export class MockMcp {
  constructor(private readonly notify: MockNotify = () => {}) {}

  private readonly oauthLoggedIn = new Set<string>();
  private mcpScenario: MockPluginScenario | 'slow-tools' = 'normal';
  readonly installedAgentPlugins = new Map<string, { enabled: boolean }>();
  readonly pluginMarketplace = new MockPluginMarketplace(this.installedAgentPlugins);

  private mcpServerConfigs: Record<string, Record<string, unknown>> = {
    filesystem: {
      command: 'npx',
      args: ['-y', '@modelcontextprotocol/server-filesystem', '/sdcard/Folders/MyFolder'],
      env: {},
      enabled: true,
    },
    search: {
      url: 'https://mcp.example.com/search',
      http_headers: {},
      env_http_headers: {},
      enabled: false,
    },
  };

  setScenario(scenario: MockPluginScenario | 'slow-tools') {
    this.mcpScenario = scenario;
  }

  readConfig() {
    return this.mcpScenario === 'empty' ? {} : structuredClone(this.mcpServerConfigs);
  }

  applyMcpConfigEdit(edit: { keyPath?: string; value?: unknown }) {
    if (typeof edit.value === 'boolean') {
      for (const id of this.installedAgentPlugins.keys()) {
        if (edit.keyPath === `plugins.${JSON.stringify(id)}.enabled`) {
          this.installedAgentPlugins.set(id, { enabled: edit.value });
          return;
        }
      }
    }
    const prefix = 'mcp_servers.';
    if (!edit.keyPath?.startsWith(prefix)) return;
    const name = edit.keyPath.slice(prefix.length);
    if (!name || name.includes('.')) return;
    if (edit.value === null) {
      delete this.mcpServerConfigs[name];
      return;
    }
    if (typeof edit.value === 'object' && edit.value !== null && !Array.isArray(edit.value)) {
      this.mcpServerConfigs[name] = JSON.parse(JSON.stringify(edit.value)) as Record<
        string,
        unknown
      >;
    }
  }

  async mcpServerStatusList({ serverName, detail }: AppServerListMcpServerStatusParams = {}) {
    if (this.mcpScenario === 'error') {
      throw new Error('Mock MCP server status failure');
    }
    if (this.mcpScenario === 'empty') {
      return { data: [], nextCursor: null };
    }
    const slow = this.mcpScenario === 'slow-tools';
    if (slow) await new Promise((resolve) => setTimeout(resolve, serverName ? 650 : 3500));
    const configured = Object.entries(this.mcpServerConfigs)
      .filter(([, config]) => config.enabled !== false)
      .map(([name]) => {
        const toolError = slow && !serverName && name === 'filesystem';
        return {
          name,
          authStatus: this.mockAuthStatus(name),
          serverInfo: name === 'filesystem' ? {
            name: 'filesystem',
            title: 'Filesystem',
            version: '1.0.0',
            description: 'Access files in the selected workspace.',
            icons: [mockMcpServerIcons.filesystem],
            websiteUrl: null,
          } : null,
          toolsError: toolError ? 'MCP startup timed out' : null,
          tools: toolError ? {} : this.mockMcpTools(name),
          resources: detail !== 'toolsAndAuthOnly' && name === 'filesystem'
            ? [{ name: 'Workspace overview', uri: 'file:///workspace/README.md' }] : [],
          resourceTemplates: detail !== 'toolsAndAuthOnly' && name === 'filesystem'
            ? [{ name: 'Workspace file', uriTemplate: 'file:///workspace/{path}' }] : [],
        };
      });
    const pluginServers = this.installedAgentPlugins.get(mockWorkspaceDemoPlugin.id)?.enabled
      ? mockWorkspaceDemoPlugin.contents.mcpServers.map((name) => {
        const tips = name === 'workspace-tips';
        const tool = tips ? 'get_demo_setup_tips' : 'get_demo_workspace';
        const description = tips ? '返回固定的工作区准备建议。' : '返回固定的工作区示例信息。';
        return {
          name,
          authStatus: 'unsupported',
          serverInfo: {
            name,
            title: tips ? 'Workspace Tips' : 'Workspace Demo',
            version: mockWorkspaceDemoPlugin.manifest.version,
            description,
            icons: tips ? [mockMcpServerIcons.workspaceTips] : null,
            websiteUrl: null,
          },
          toolsError: null,
          tools: {
            [tool]: {
              name: tool,
              title: tips ? '工作区准备建议' : '工作区速览',
              description,
              inputSchema: { type: 'object', properties: {}, additionalProperties: false },
            },
          },
          resources: [],
          resourceTemplates: [],
        };
      })
      : [];
    return {
      data: [...configured, ...pluginServers].filter((server) => !serverName || server.name === serverName),
      nextCursor: null,
    };
  }

  private mockAuthStatus(name: string) {
    const config = this.mcpServerConfigs[name];
    if (typeof config?.url !== 'string') return 'unsupported';
    if (this.oauthLoggedIn.has(name)) return 'oAuth';
    const headers = config.http_headers;
    const hasAuthorization = typeof headers === 'object' && headers !== null && 'Authorization' in headers;
    return name === 'search' || hasAuthorization ? 'bearerToken' : 'notLoggedIn';
  }

  /** 模拟用户在浏览器完成授权后，由 app-server 推送完成通知。 */
  async mcpServerOauthLogin(name: string) {
    if (typeof this.mcpServerConfigs[name]?.url !== 'string') throw new Error(`MCP server ${name} does not support OAuth`);
    const loginId = `mock-mcp-oauth-${name}-${Date.now()}`;
    setTimeout(() => {
      this.oauthLoggedIn.add(name);
      this.notify('mcpServer/oauthLogin/completed', { name, threadId: null, loginId, success: true });
    }, 1500);
    return { authorizationUrl: `https://example.com/oauth/authorize?server=${encodeURIComponent(name)}`, loginId };
  }

  async mcpServerReload() {
    return {};
  }

  private mockMcpTools(name: string) {
    if (name === 'search') {
      return {
        web_search: {
          name: 'web_search',
          title: 'Web Search',
          description: 'Search the web for current information.',
          inputSchema: { type: 'object' },
        },
      };
    }
    return {
      read_file: {
        name: 'read_file',
        title: 'Read File',
        description: 'Read a file from the selected folder.',
        inputSchema: { type: 'object' },
      },
      list_directory: {
        name: 'list_directory',
        title: 'List Directory',
        description: 'List files under a folder.',
        inputSchema: { type: 'object' },
      },
    };
  }

  readonly rpc = mockRpcRoutes([
    [
      'mcpServerStatus/list',
      async (params) => {
        const serverName = params?.serverName;
        return this.mcpServerStatusList({
          serverName: typeof serverName === 'string' ? serverName : null,
          detail: params?.detail === 'toolsAndAuthOnly' ? 'toolsAndAuthOnly' : 'full',
        });
      },
    ],
    [
      'mcpServer/oauth/login',
      async (params) => {
        if (typeof params?.name !== 'string') throw new Error('MCP OAuth login requires a server name');
        return this.mcpServerOauthLogin(params.name);
      },
    ],
    ['ext/mcpRegistry/list', async (params) => mockMcpRegistryList(params)],
    [
      'config/mcpServer/reload',
      async () => {
        return await this.mcpServerReload();
      },
    ],
  ]);
}
