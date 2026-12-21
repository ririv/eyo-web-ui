import { describe, expect, it } from 'vitest';
import { workspaceEnvironmentLabel } from './workspaceEnvironmentLabel';
import type { SshConnectionProfile } from '../executionProviders/sshConnectionProfile';

const profile: SshConnectionProfile = {
  id: 'linux',
  displayName: 'Build host',
  host: 'linux.local',
  username: 'dev',
  port: 22,
  authentication: { type: 'password' },
  hostKeyVerification: { type: 'firstUse' },
  mode: { type: 'direct' },
  connectTimeoutMs: 10000,
  keepaliveIntervalMs: 30000,
  keepaliveMax: 3,
};

describe('工作区环境名称', () => {
  it('本机、Termux 和 SSH 使用各自的名称', () => {
    expect(workspaceEnvironmentLabel(null, [], [])).toBe('This device');
    expect(workspaceEnvironmentLabel('local:termux', [], [])).toBe('Termux');
    expect(workspaceEnvironmentLabel('ssh:linux', [profile], [])).toBe('Build host');
    expect(
      workspaceEnvironmentLabel('ssh:linux', [{ ...profile, displayName: 'Renamed' }], []),
    ).toBe('Renamed');
  });
  it('移除配置或断开运行时明确展示状态，不泄露内部 ID', () => {
    expect(workspaceEnvironmentLabel('ssh:linux', [], [])).toBe('Configuration removed');
    expect(workspaceEnvironmentLabel('runtime:demo', [], [])).toBe(
      'External runtime · Not connected',
    );
  });
});
