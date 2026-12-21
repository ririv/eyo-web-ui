import type { PluginDetail } from '@ririv/codex-api/generated/v2/PluginDetail';
import type { PluginMarketplaceEntry } from '@ririv/codex-api/generated/v2/PluginMarketplaceEntry';
import type { PluginSearchResult } from '@ririv/codex-api/generated/v2/PluginSearchResult';
import type { PluginSummary } from '@ririv/codex-api/generated/v2/PluginSummary';
import type { HookMetadata } from '@ririv/codex-api/generated/v2/HookMetadata';
import type { PluginInterface } from '@ririv/codex-api/generated/v2/PluginInterface';
import type {
  CuratedSync, PluginMarketCursor, PluginMarketPage, PluginMarketSources,
} from '$lib/plugins/pluginMarketplace';
import { mockRpcRoutes, mockStringParam } from '../rpc';

const pluginName = 'market-workspace-demo';
type ShowcasePlugin = readonly [name: string, displayName: string, shortDescription: string];
/** 只在默认市场出现的展示用插件，用来填满发现页和市场切换。 */
const showcasePlugins: readonly ShowcasePlugin[] = [
  ['release-notes', 'Release Notes', '根据提交记录起草版本说明。'],
  ['design-review', 'Design Review', '按设计规范检查界面截图和组件。'],
  ['db-migrations', 'DB Migrations', '生成并校验数据库迁移脚本。'],
  ['incident-triage', 'Incident Triage', '汇总日志和告警，整理故障时间线。'],
  ['test-writer', 'Test Writer', '为改动补充聚焦的单元测试。'],
  ['i18n-sync', 'i18n Sync', '检查多语言文案缺失并同步键名。'],
];
const defaultMarkets: ReadonlyMap<string, { displayName: string; plugins: readonly ShowcasePlugin[] }> = new Map([
  ['claude-demo', { displayName: 'Claude Market Demo', plugins: showcasePlugins }],
  ['team-tools', { displayName: 'Team Tools', plugins: [
    ['code-owners', 'Code Owners', '按目录查找负责人并建议审阅者。'],
    ['ci-doctor', 'CI Doctor', '分析失败的流水线并给出修复建议。'],
    ...Array.from({ length: 34 }, (_, index): ShowcasePlugin => [
      `team-tool-${index + 1}`, `Team Tool ${index + 1}`, '用于验证市场分页的模拟条目。',
    ]),
  ] }],
  ['anthropic-official', { displayName: 'Anthropic Official', plugins: [
    ['pdf-tools', 'PDF Tools', '提取、合并和标注 PDF 文档。'],
    ['spreadsheet', 'Spreadsheet', '读取并整理表格数据。'],
    ['slides', 'Slides', '根据大纲生成演示文稿。'],
  ] }],
  ['data-science', { displayName: 'Data Science Toolkit', plugins: [
    ['notebook-runner', 'Notebook Runner', '执行 Notebook 并汇总输出。'],
    ['chart-maker', 'Chart Maker', '把查询结果转成图表。'],
  ] }],
  ['security-lab', { displayName: 'Security Lab', plugins: [
    ['secret-scan', 'Secret Scan', '扫描提交中的密钥和令牌。'],
  ] }],
]);
const marketPath = (name: string) => `/mock/marketplaces/${name}/.claude-plugin/marketplace.json`;
const mockHook = { key: 'demo-hook', eventName: 'preToolUse' } as const;

/** 浏览器 Mock 的市场不会下载或运行插件。 */
export class MockPluginMarketplace {
  readonly managed = new Map<string, { source_type: string }>();
  /** 关闭后只剩用户添加的市场，用来查看发现页的“添加市场”引导。 */
  private sync: CuratedSync = { type: 'ready' };

  setScenario(scenario: 'normal' | 'empty' | 'error') {
    this.sync = { type: scenario === 'error' ? 'failed' : scenario === 'empty' ? 'idle' : 'ready' };
  }

  private get defaultMarket() { return this.sync.type === 'ready'; }

  constructor(private readonly installed: Map<string, { enabled: boolean }>) {}

  private summary(market: string, name = pluginName, display?: PluginInterface): PluginSummary {
    const id = `${name}@${market}`;
    const installed = this.installed.get(id);
    return {
      id, name, interface: display ?? null,
      remotePluginId: null, version: '1.0.0', localVersion: installed ? '1.0.0' : null,
      shareContext: null, source: { type: 'local', path: `/mock/marketplaces/${market}/plugins/${name}` },
      installed: installed !== undefined, enabled: installed?.enabled === true, installedAt: null,
      installPolicy: 'AVAILABLE', installPolicySource: null, mustShowInstallationInterstitial: null,
      authPolicy: 'ON_USE', availability: 'AVAILABLE', disabledReason: null, eligiblePlanTypes: null, keywords: [],
    };
  }

  private markets(): PluginMarketplaceEntry[] {
    return [...(this.defaultMarket ? defaultMarkets.keys() : []), ...this.managed.keys()].map((name) => {
      const preset = defaultMarkets.get(name);
      return {
        name, path: marketPath(name), interface: { displayName: preset?.displayName ?? name },
        plugins: [
          this.summary(name),
          ...(preset?.plugins ?? []).map(([plugin, displayName, shortDescription]) =>
            this.summary(name, plugin, mockPluginInterface(displayName, shortDescription))),
        ],
      };
    });
  }

  private find(params: Record<string, unknown> | undefined) {
    const path = mockStringParam(params, 'marketplacePath');
    const name = mockStringParam(params, 'pluginName');
    const market = this.markets().find((entry) => entry.path === path);
    const plugin = market?.plugins.find((entry) => entry.name === name);
    if (!market || !plugin) throw new Error('Mock 未找到市场插件');
    return { market, plugin };
  }

  readonly rpc = mockRpcRoutes([
    ['hooks/list', () => {
      const cwd = '/mock';
      const hooks = this.markets().flatMap((market) => market.plugins
        .filter((plugin) => plugin.installed && plugin.enabled)
        .map((plugin): HookMetadata => ({
          key: `${plugin.id}:${mockHook.key}`, eventName: mockHook.eventName,
          matcher: null, timeoutSec: 10n, statusMessage: null, additionalContextLimit: null,
          sourcePath: `/mock/plugins/${plugin.id}/hooks/hooks.json`, source: 'plugin',
          pluginId: plugin.id, environmentId: null, displayOrder: 0n, enabled: true,
          isManaged: false, currentHash: 'mock', trustStatus: 'untrusted', handlerType: 'command',
          command: `echo ${market.name}`, async: false,
        })));
      return { data: [{ cwd, hooks, warnings: [], errors: [] }] };
    }],
    ['ext/pluginMarketplace/retrySync', () => {
      if (this.sync.type === 'failed') {
        this.sync = { type: 'checking' };
        void this.simulateSync(this.sync);
      }
      return this.sync;
    }],
    ['ext/pluginMarketplace/syncStatus', () => this.sync],
    ['ext/pluginMarketplace/sources', (): PluginMarketSources => ({
      curatedSync: this.sync,
      sources: this.markets().map((source) => ({
        id: marketPath(source.name),
        name: source.name,
        displayName: source.interface?.displayName ?? null,
        curated: source.name === 'claude-demo',
        managed: this.managed.has(source.name)
          ? this.managed.get(source.name)?.source_type === 'git' ? 'git' : 'local'
          : null,
      })),
      marketplaceLoadErrors: [],
    })],
    ['ext/pluginMarketplace/page', (params): PluginMarketPage => {
      const marketplaceId = mockStringParam(params, 'marketplaceId');
      const filter = params?.filter;
      const limit = params?.limit;
      if (filter !== 'all' && filter !== 'uninstalled') throw new Error('Mock 市场筛选无效');
      if (typeof limit !== 'number' || !Number.isInteger(limit) || limit < 1 || limit > 100) {
        throw new Error('Mock 每页插件数无效');
      }
      const source = this.markets().find(({ path }) => path === marketplaceId);
      if (!source) throw new Error('Mock 未找到市场');
      const candidates = source.plugins.filter((plugin) => filter === 'all' || !plugin.installed);
      const cursor = params?.cursor as PluginMarketCursor | null;
      let start = 0;
      if (cursor) {
        if (cursor.marketplaceId !== marketplaceId || cursor.filter !== filter) throw new Error('Mock 市场游标不匹配');
        const index = candidates.findIndex(({ id }) => id === cursor.after);
        if (index < 0) throw new Error('Mock 市场游标已失效');
        start = index + 1;
      }
      const items = candidates.slice(start, start + limit).map((plugin) => ({
        id: plugin.id,
        name: plugin.name,
        displayName: plugin.interface?.displayName ?? null,
        shortDescription: plugin.interface?.shortDescription ?? null,
        installed: plugin.installed,
      }));
      return {
        items,
        nextCursor: start + items.length < candidates.length
          ? { marketplaceId, filter, after: items[items.length - 1]!.id }
          : null,
      };
    }],
    ['plugin/search', (params) => {
      const term = normalizeSearchText(mockStringParam(params, 'searchTerm'));
      if (!term) return { data: [], nextCursor: null };
      const data = this.markets().flatMap((market) => market.plugins.map((plugin) => ({
        rank: searchRank(plugin, term),
        result: { plugin: { ...plugin, enabled: false }, marketplaceName: market.name, marketplacePath: market.path },
      }))).filter((entry): entry is { rank: number; result: PluginSearchResult } => entry.rank !== null)
        .sort((a, b) => a.rank - b.rank)
        .map(({ result }) => result);
      return { data, nextCursor: null };
    }],
    ['plugin/installed', () => ({
      marketplaces: this.markets().map((entry) => ({ ...entry, plugins: entry.plugins.filter(({ installed }) => installed) })),
      marketplaceLoadErrors: [],
    })],
    ['marketplace/add', async (params) => {
      const source = mockStringParam(params, 'source');
      if (source === 'openai/plugins' || source === 'slow/market') {
        await new Promise((resolve) => setTimeout(resolve, 2000));
      }
      if (source === 'openai/plugins') {
        throw new Error('marketplace `openai-curated` is reserved and cannot be added from this source');
      }
      if (source.includes('unreachable')) throw new Error('Mock 无法连接市场仓库');
      const marketplaceName = 'added-market';
      const alreadyAdded = this.managed.has(marketplaceName);
      this.managed.set(marketplaceName, { source_type: source.startsWith('/') ? 'local' : 'git' });
      return { marketplaceName, installedRoot: `/mock/marketplaces/${marketplaceName}`, alreadyAdded };
    }],
    ['marketplace/remove', (params) => {
      const name = mockStringParam(params, 'marketplaceName');
      this.managed.delete(name);
      return { marketplaceName: name, installedRoot: `/mock/marketplaces/${name}` };
    }],
    ['marketplace/upgrade', (params) => ({
      selectedMarketplaces: [mockStringParam(params, 'marketplaceName')], upgradedRoots: [], errors: [],
    })],
    ['plugin/read', (params) => {
      const { market, plugin: summary } = this.find(params);
      const plugin: PluginDetail = {
        marketplaceName: market.name, marketplacePath: market.path, summary,
        shareUrl: null, description: '展示旧格式插件包的 Skills、MCP 和 Hooks；不会执行示例命令。',
        skills: [{ name: 'workspace-overview', description: '展示工作区概况。', shortDescription: null, interface: null, path: null, enabled: true }],
        onboardingSkill: null, hooks: [mockHook],
        apps: [], appTemplates: [], mcpServers: ['workspace-demo'], scheduledTasks: null,
      };
      return { plugin };
    }],
    ['plugin/install', (params) => {
      this.installed.set(this.find(params).plugin.id, { enabled: true });
      return { authPolicy: 'ON_USE', appsNeedingAuth: [] };
    }],
  ]);

  private async simulateSync(current: CuratedSync) {
    for (const type of ['downloading', 'updating', 'ready'] as const) {
      await new Promise((resolve) => setTimeout(resolve, 1100));
      if (this.sync !== current) return;
      current = this.sync = { type };
    }
  }
}

function normalizeSearchText(value: string) {
  return value.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean).join(' ');
}

/** 与 app-server plugin/search 相同：只匹配显示名、内部名和关键词，数值越小越靠前。 */
function searchRank(plugin: PluginSummary, term: string) {
  const visible = normalizeSearchText(plugin.interface?.displayName ?? '');
  const internal = normalizeSearchText(plugin.name);
  const keywords = plugin.keywords.map(normalizeSearchText);
  const rank = [
    visible === term,
    internal === term,
    [visible, internal].some((name) => name.startsWith(term)),
    [visible, internal].some((name) => name.includes(term)),
    keywords.includes(term),
    keywords.some((keyword) => keyword.includes(term))
      || normalizeSearchText(`${internal} ${visible} ${keywords.join(' ')}`).includes(term),
  ].indexOf(true);
  return rank < 0 ? null : rank;
}

function mockPluginInterface(displayName: string, shortDescription: string): PluginInterface {
  return {
    displayName, shortDescription, longDescription: null, developerName: null, category: null, capabilities: [],
    websiteUrl: null, privacyPolicyUrl: null, termsOfServiceUrl: null, defaultPrompt: null, brandColor: null,
    composerIcon: null, composerIconUrl: null, logo: null, logoDark: null, logoUrl: null, logoUrlDark: null,
    screenshots: [], screenshotUrls: [],
  };
}
