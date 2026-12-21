import { describe, expect, it } from 'vitest';
import {
  executionEnvironmentSelection,
  listConversationEnvironmentChoices,
  listExecutionEnvironmentChoices,
  type ExecutionEnvironmentSources,
} from './executionEnvironmentChoices';
import type { SshConnectionProfile } from './sshConnectionProfile';

const profile: SshConnectionProfile = {
  id: 'profile-1',
  displayName: '开发机',
  host: 'mac.local',
  port: 22,
  username: 'demo',
  authentication: { type: 'password' },
  hostKeyVerification: { type: 'firstUse' },
  mode: { type: 'direct' },
  connectTimeoutMs: 10_000,
  keepaliveIntervalMs: 30_000,
  keepaliveMax: 3,
};

const termux = {
  id: 'termux',
  displayName: 'Termux',
  environmentId: 'local:termux',
};

function sources(
  overrides: Partial<ExecutionEnvironmentSources> = {},
): ExecutionEnvironmentSources {
  return { profiles: [], connectedProviders: [], availableProviders: [], ...overrides };
}

describe('执行环境候选列表', () => {
  it('新会话只选择本机和 SSH，不把同机执行器作为环境', () => {
    const runtime = { id: 'runtime', displayName: 'Android Runtime', environmentId: 'local:runtime:test' };
    const choices = listConversationEnvironmentChoices(sources({
      profiles: [profile],
      availableProviders: [termux, runtime],
    }));
    expect(choices.map((choice) => choice.environmentId)).toEqual(['local', 'ssh:profile-1']);
  });

  it('始终把本机排在第一位，并视为无需连接', () => {
    const [first] = listExecutionEnvironmentChoices(sources());

    expect(first.environmentId).toBe('local');
    expect(first.environment).toEqual({ type: 'local' });
    expect(first.connected).toBe(true);
  });

  it('并入本地保存的 SSH 配置，它不会出现在环境发现结果里', () => {
    const choices = listExecutionEnvironmentChoices(sources({ profiles: [profile] }));

    const ssh = choices.find((choice) => choice.environment.type === 'ssh');
    expect(ssh).toMatchObject({
      environmentId: 'ssh:profile-1',
      displayName: '开发机',
      connected: false,
    });
    expect(ssh?.profile).toBe(profile);
  });

  it('已连接的 SSH 执行器沿用配置名并标记为已连接', () => {
    const connected = {
      id: 'ssh:profile-1', environmentId: 'ssh:profile-1', displayName: 'Linux',
      shellName: 'bash', shellPath: '/bin/bash', executorVersion: '1',
      platformOs: 'linux', reconnect: { type: 'manual' },
    } as const;
    const [, ssh] = listExecutionEnvironmentChoices(sources({ profiles: [profile], connectedProviders: [connected] }));
    expect(ssh).toMatchObject({ connected: true, displayName: '开发机' });
  });

  it('同一个环境同时出现在已连接和可用列表时只保留一项', () => {
    const connected = {
      ...termux,
      shellName: 'bash',
      shellPath: '/bin/bash',
      executorVersion: '1',
      reconnect: { type: 'platformProvider', providerId: 'termux' },
    } as const;
    const choices = listExecutionEnvironmentChoices(
      sources({ connectedProviders: [connected], availableProviders: [termux] }),
    );

    expect(choices.filter((choice) => choice.environmentId === 'local:termux')).toHaveLength(1);
    expect(choices.find((choice) => choice.environmentId === 'local:termux')?.connected).toBe(
      true,
    );
  });
});

describe('执行环境选择意图', () => {
  it('本机没有选择意图可存', () => {
    const [local] = listExecutionEnvironmentChoices(sources());

    expect(executionEnvironmentSelection(local, sources())).toBeNull();
  });

  it('SSH 只能手动重连，因为凭据不持久化', () => {
    const input = sources({ profiles: [profile] });
    const ssh = listExecutionEnvironmentChoices(input)[1];

    expect(executionEnvironmentSelection(ssh, input)).toEqual({
      environmentId: 'ssh:profile-1',
      displayName: '开发机',
      reconnect: { type: 'manual' },
    });
  });

  it('未连接的平台环境也能选中，重连信息取自发现结果', () => {
    const input = sources({ availableProviders: [termux] });
    const choice = listExecutionEnvironmentChoices(input)[1];

    expect(executionEnvironmentSelection(choice, input)).toEqual({
      environmentId: 'local:termux',
      displayName: 'Termux',
      reconnect: { type: 'platformProvider', providerId: 'termux' },
    });
  });
});
