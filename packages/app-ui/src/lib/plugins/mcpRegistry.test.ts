import { describe, expect, it } from 'vitest';
import {
  isMcpRegistryServerConfigured,
  mcpRegistryConfigName,
  mcpRegistryBuildConfig,
  mcpRegistryMissingInputs,
  parseMcpRegistryPage,
  type McpRegistryConnection,
} from './mcpRegistry';

const page = parseMcpRegistryPage({
  servers: [
    {
      server: {
        name: 'io.github.example/Demo.Server',
        description: 'Demo',
        remotes: [
          { type: 'sse', url: 'https://example.com/sse' },
          {
            type: 'streamable-http',
            url: 'https://example.com/mcp',
            headers: [{ name: 'Authorization', isSecret: true }],
          },
        ],
        packages: [
          {
            registryType: 'oci', identifier: 'ghcr.io/example/demo:1', transport: { type: 'stdio' },
            runtimeArguments: [
              { type: 'named', name: '-p', value: '8085:8085' },
              { type: 'named', name: '-e', value: 'PAT={token}', variables: { token: { isSecret: true } } },
            ],
            packageArguments: [{ type: 'positional', valueHint: 'dir', isRequired: true }],
            environmentVariables: [{ name: 'REGION', isRequired: true }],
          },
          { registryType: 'npm', identifier: '@example/demo', version: '1.0.0', transport: { type: 'sse' } },
        ],
        _meta: {
          'io.modelcontextprotocol.registry/publisher-provided': {
            github: { displayName: 'Demo', preferredImage: 'https://example.com/icon.png' },
          },
        },
      },
    },
    { server: { description: 'missing name' } },
  ],
  metadata: { nextCursor: 'next' },
});
const server = page.servers[0]!;

describe('mcpRegistry', () => {
  it('只保留可直接配置的连接方式并读取 GitHub 元数据', () => {
    expect(page.servers).toHaveLength(1);
    expect(page.nextCursor).toBe('next');
    expect(server.title).toBe('Demo');
    expect(server.iconUrl).toBe('https://example.com/icon.png');
    expect(server.connections.map((connection) => connection.type === 'remote'
      ? connection.url : connection.identifier)).toEqual(['https://example.com/mcp', 'ghcr.io/example/demo:1']);
  });

  it.each([0, 35_327])('从 GitHub 仓库元数据读取 %i 个 Star', (githubStars) => {
    const [entry] = parseMcpRegistryPage({
      servers: [{
        server: { name: 'test/demo', _meta: { 'io.modelcontextprotocol.registry/publisher-provided': {
          github: { stargazerCount: githubStars },
        } } },
      }],
    }).servers;
    expect(entry.githubStars).toBe(githubStars);
  });

  it.each([undefined, -1, 1.5, '12'])('不把 %s 作为有效 Star 数', (stargazerCount) => {
    const [entry] = parseMcpRegistryPage({
      servers: [{
        server: { name: 'test/demo', _meta: { 'io.modelcontextprotocol.registry/publisher-provided': {
          github: { stargazerCount },
        } } },
      }],
    }).servers;
    expect(entry.githubStars).toBeNull();
  });

  it('生成不含点号且不冲突的配置名', () => {
    expect(mcpRegistryConfigName(server, [])).toBe('demo-server');
    expect(mcpRegistryConfigName(server, ['demo-server', 'demo-server-2'])).toBe('demo-server-3');
  });

  it('只把模板变量作为输入项，并按填写情况生成完整配置', () => {
    const [remote, docker] = server.connections as [McpRegistryConnection, McpRegistryConnection];
    expect(remote.inputs.map(({ key, required, secret }) => ({ key, required, secret })))
      .toEqual([{ key: 'token', required: false, secret: true }]);
    expect(mcpRegistryBuildConfig(remote, 'demo', {})).toMatchObject({ httpHeaders: {} });
    expect(mcpRegistryBuildConfig(remote, 'demo', { token: 'abc' }))
      .toMatchObject({ httpHeaders: { Authorization: 'Bearer abc' } });

    expect(docker.inputs.map(({ key }) => key)).toEqual(['token', 'dir', 'REGION']);
    expect(mcpRegistryMissingInputs(docker, { token: '' })).toEqual(['dir', 'REGION']);
    expect(mcpRegistryBuildConfig(docker, 'demo', { dir: '/data', REGION: 'cn' })).toMatchObject({
      command: 'docker',
      args: ['run', '-i', '--rm', '-p', '8085:8085', '-e', 'REGION', 'ghcr.io/example/demo:1', '/data'],
      env: { REGION: 'cn' },
    });
    expect(mcpRegistryBuildConfig(docker, 'demo', { token: 't', dir: '/data', REGION: 'cn' }))
      .toMatchObject({ args: expect.arrayContaining(['-e', 'PAT=t']) });
  });

  it('按远程地址或包名识别已添加的服务', () => {
    const remote = mcpRegistryBuildConfig(server.connections[0]!, 'a', {});
    const docker = mcpRegistryBuildConfig(server.connections[1]!, 'b', {});
    expect(isMcpRegistryServerConfigured(server, [remote])).toBe(true);
    expect(isMcpRegistryServerConfigured(server, [docker])).toBe(true);
    expect(isMcpRegistryServerConfigured(server, [{ ...remote, url: 'https://other.example' } as typeof remote]))
      .toBe(false);
  });
});
