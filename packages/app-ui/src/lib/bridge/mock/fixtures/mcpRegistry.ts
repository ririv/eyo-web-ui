type Field = { description?: string; isRequired?: boolean; isSecret?: boolean; default?: string };
type Variable = Field & { name: string; value?: string; variables?: Record<string, Field> };
type Argument = Field & { type: 'named' | 'positional'; name?: string; value?: string; valueHint?: string; variables?: Record<string, Field> };
type Remote = { type: 'streamable-http' | 'sse'; url: string; headers?: Variable[] };
type Package = {
  registryType: 'npm' | 'pypi' | 'oci';
  identifier: string;
  version: string;
  transport: { type: 'stdio' };
  runtimeArguments?: Argument[];
  packageArguments?: Argument[];
  environmentVariables?: Variable[];
};
type MockServer = {
  name: string;
  title?: string;
  description: string;
  version: string;
  websiteUrl?: string;
  repository?: { url: string; source: 'github' };
  icons?: { src: string; mimeType: string }[];
  remotes?: Remote[];
  packages?: Package[];
  githubStars?: number;
};

const avatar = (id: number) => [{ src: `https://avatars.githubusercontent.com/u/${id}?v=4`, mimeType: 'image/png' }];
const stdio = { type: 'stdio' as const };

const GITHUB_SERVERS: MockServer[] = [
  {
    name: 'io.github.github/github-mcp-server', title: 'GitHub',
    description: '读取仓库、Issue 和 Pull Request，在对话中管理 GitHub 工作流。',
    version: '0.24.0', icons: avatar(9919),
    githubStars: 35327,
    repository: { url: 'https://github.com/github/github-mcp-server', source: 'github' },
    remotes: [{ type: 'streamable-http', url: 'https://api.githubcopilot.com/mcp/', headers: [
      { name: 'Authorization', description: 'Authentication token (PAT or App token)', isSecret: true },
    ] }],
    // 与 GitHub 市场的真实条目一致：令牌可选，留空时走本地 OAuth 回调端口。
    packages: [{ registryType: 'oci', identifier: 'ghcr.io/github/github-mcp-server:0.24.0', version: '0.24.0', transport: stdio,
      runtimeArguments: [
        { type: 'named', name: '-p', value: '127.0.0.1:8085:8085', description: 'OAuth callback port' },
        { type: 'named', name: '-e', value: 'GITHUB_OAUTH_CALLBACK_PORT=8085' },
        { type: 'named', name: '-e', value: 'GITHUB_PERSONAL_ACCESS_TOKEN={token}', variables: {
          token: { description: 'GitHub Personal Access Token；留空则通过浏览器授权', isSecret: true },
        } },
      ] }],
  },
  {
    name: 'io.github.upstash/context7', title: 'Context7',
    description: '为 AI 提供最新的库文档和代码示例。',
    version: '4.9.13', websiteUrl: 'https://context7.com', icons: avatar(74989412),
    githubStars: 66516,
    repository: { url: 'https://github.com/upstash/context7', source: 'github' },
    packages: [{ registryType: 'npm', identifier: '@upstash/context7-mcp', version: '4.9.13', transport: stdio,
      environmentVariables: [{ name: 'CONTEXT7_API_KEY', description: '可选，提高调用额度', isSecret: true }] }],
  },
  {
    name: 'microsoft/playwright-mcp', title: 'Playwright',
    description: '用 Playwright 控制浏览器，读取页面结构并完成网页操作。',
    version: '0.0.41', icons: avatar(6154722),
    repository: { url: 'https://github.com/microsoft/playwright-mcp', source: 'github' },
    packages: [{ registryType: 'npm', identifier: '@playwright/mcp', version: '0.0.41', transport: stdio }],
  },
  {
    name: 'com.figma.mcp/mcp', title: 'Figma',
    description: '读取 Figma 设计稿的图层、变量和组件，用于还原界面。',
    version: '1.0.0', websiteUrl: 'https://www.figma.com', icons: avatar(5155369),
    remotes: [{ type: 'streamable-http', url: 'https://mcp.figma.com/mcp' }],
  },
  {
    name: 'microsoft/markitdown', title: 'MarkItDown',
    description: '把 PDF、Word、Excel、图片和音频等文件转换为 Markdown。',
    version: '0.0.1a4', icons: avatar(6154722),
    repository: { url: 'https://github.com/microsoft/markitdown', source: 'github' },
    packages: [{ registryType: 'pypi', identifier: 'markitdown-mcp', version: '0.0.1a4', transport: stdio }],
  },
  {
    name: 'makenotion/notion-mcp-server', title: 'Notion',
    description: 'Notion 官方 MCP 服务，读写页面和数据库。',
    version: '1.0.0', icons: avatar(4792552),
    repository: { url: 'https://github.com/makenotion/notion-mcp-server', source: 'github' },
    remotes: [{ type: 'sse', url: 'https://mcp.notion.com/sse' }],
  },
  {
    name: 'com.stripe/mcp', title: 'Stripe',
    description: '查询和管理 Stripe 的客户、支付与订阅。',
    version: '0.2.4', websiteUrl: 'https://docs.stripe.com/mcp', icons: avatar(856813),
    remotes: [{ type: 'streamable-http', url: 'https://mcp.stripe.com', headers: [
      { name: 'Authorization', description: 'Stripe 密钥，格式为 Bearer <key>', isRequired: true, isSecret: true },
    ] }],
  },
];

const OFFICIAL_SERVERS: MockServer[] = [
  GITHUB_SERVERS[0],
  {
    // 与 GitHub 样例同名但元数据和连接不同，用于验证切源与详情隔离。
    ...GITHUB_SERVERS[1],
    title: 'Context7 (MCP Registry)',
    description: '同名服务的官方市场示例，连接地址与 GitHub 市场示例不同。',
    version: '4.9.12',
    packages: [],
    remotes: [{ type: 'streamable-http', url: 'https://context7-registry.example.invalid/mcp' }],
  },
  GITHUB_SERVERS[2],
  {
    name: 'io.github.modelcontextprotocol/filesystem', title: 'Filesystem',
    description: '在指定目录内读写文件。',
    version: '2026.1.14',
    packages: [{ registryType: 'npm', identifier: '@modelcontextprotocol/server-filesystem', version: '2026.1.14', transport: stdio,
      packageArguments: [{ type: 'positional', valueHint: 'directory', description: '允许访问的目录', isRequired: true }] }],
  },
  {
    name: 'ac.compare/air-conditioners',
    description: 'US air conditioners, heat pumps and space heaters in stock, with dated store prices.',
    version: '1.2.0',
    remotes: [{ type: 'streamable-http', url: 'https://compare.ac/api/mcp' }],
  },
  ...Array.from({ length: 40 }, (_, index): MockServer => ({
    name: `io.github.example/sample-${index + 1}`,
    description: `示例 MCP 服务 ${index + 1}，用于预览分页加载。`,
    version: '1.0.0',
    packages: [{ registryType: 'npm', identifier: `@example/mcp-sample-${index + 1}`, version: '1.0.0', transport: stdio }],
  })),
];

const MIRROR_SERVERS: MockServer[] = [
  {
    name: 'cn.example.mirror/amap', title: '高德地图',
    description: '地理编码、路线规划和周边搜索。',
    version: '1.0.0',
    remotes: [{ type: 'streamable-http', url: 'https://mcp.example.cn/amap/mcp', headers: [
      { name: 'Authorization', description: '高德开放平台 Key', isRequired: true, isSecret: true },
    ] }],
  },
  GITHUB_SERVERS[1]!,
];

function serversFor(baseUrl: string): MockServer[] {
  const host = new URL(baseUrl).host;
  if (host === 'api.mcp.github.com') return GITHUB_SERVERS;
  if (host === 'registry.modelcontextprotocol.io') return OFFICIAL_SERVERS;
  if (host.includes('fail') || host.includes('invalid')) throw new Error(`无法连接 ${host}`);
  return MIRROR_SERVERS;
}

/** 按 `/v0.1/servers` 格式返回模拟市场数据，不发起真实网络请求。 */
export async function mockMcpRegistryList(params: Record<string, unknown> | undefined) {
  const baseUrl = typeof params?.baseUrl === 'string' ? params.baseUrl : '';
  const search = typeof params?.search === 'string' ? params.search.toLowerCase() : '';
  const limit = typeof params?.limit === 'number' ? params.limit : 30;
  const offset = typeof params?.cursor === 'string' ? Number(params.cursor) : 0;
  await new Promise((resolve) => setTimeout(resolve, 450));
  const matched = serversFor(baseUrl).filter((server) => !search
    || [server.name, server.title, server.description].some((field) => field?.toLowerCase().includes(search)));
  const page = matched.slice(offset, offset + limit);
  const next = offset + limit < matched.length ? String(offset + limit) : null;
  const github = new URL(baseUrl).host === 'api.mcp.github.com';
  return {
    servers: page.map(({ githubStars, ...server }) => ({
      server: {
        $schema: 'https://static.modelcontextprotocol.io/schemas/2025-12-11/server.schema.json', ...server,
        ...(github && githubStars !== undefined ? {
          _meta: { 'io.modelcontextprotocol.registry/publisher-provided': {
            github: { stargazerCount: githubStars },
          } },
        } : {}),
      },
      _meta: { 'io.modelcontextprotocol.registry/official': { status: 'active', isLatest: true } },
    })),
    metadata: { nextCursor: next, count: page.length },
  };
}
