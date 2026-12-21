import { randomId } from '@ririv/shared-kit';
import {
  sshConnectionProfileLabel,
  type SshConnectionProfile,
} from '../../../executionProviders/sshConnectionProfile';
import type { SshPasswordStatus, SshStorageRequest, TrustedSshHost } from '../../../executionProviders/sshStorageApi';
import type {
  ConnectedExecutionProvider,
  ConfiguredSshConnection,
  ConnectSshExecutionProviderRequest,
  SshConnectionAuthentication,
  SshHostVerificationPlan,
  VerifySshHostRequest,
} from '../../../appServer/api/execution-providers';

export const MOCK_SSH_PROFILE: SshConnectionProfile = {
  id: '730e27db-7c08-4b06-8ad8-a82f8659ffd9',
  displayName: 'Demo SSH',
  host: 'demo.internal',
  port: 22,
  username: 'demo',
  authentication: { type: 'password' },
  hostKeyVerification: { type: 'firstUse' },
  mode: { type: 'direct' },
  connectTimeoutMs: 10_000,
  keepaliveIntervalMs: 30_000,
  keepaliveMax: 3,
};

export const MOCK_PREVIEW_SSH_SYSTEMS = 'i-mock/sshStorage/previewSystems';

const mockMacRuntime = {
  shellName: 'zsh', shellPath: '/bin/zsh', cwd: 'file:///Users/demo', platformOs: 'macos',
};

const mockSystemProfiles = [
  {
    profile: {
      ...MOCK_SSH_PROFILE,
      id: 'db0352ba-6c21-4f3c-9b61-6809787ca51c',
      displayName: 'Linux',
      host: 'linux.example.invalid',
    },
    runtime: { shellName: 'bash', shellPath: '/bin/bash', cwd: 'file:///home/demo', platformOs: 'linux' },
  },
  {
    profile: { ...MOCK_SSH_PROFILE, displayName: 'macOS' },
    runtime: mockMacRuntime,
  },
  {
    profile: {
      ...MOCK_SSH_PROFILE,
      id: '275172c8-4000-4c29-9bf7-1bbfffb49fbe',
      displayName: 'Windows',
      host: 'windows.example.invalid',
    },
    runtime: {
      shellName: 'powershell',
      shellPath: 'C:/Windows/System32/WindowsPowerShell/v1.0/powershell.exe',
      cwd: 'file:///C:/Users/demo',
      platformOs: 'windows',
    },
  },
];

export class MockSshStorage {
  private readonly profiles: Map<string, SshConnectionProfile>;
  private readonly hosts = new Map<string, TrustedSshHost>();
  private readonly savedPasswords = new Set<string>();
  private passwordPreviewId: string | null = null;

  constructor(profiles: SshConnectionProfile[] = []) {
    this.profiles = new Map(profiles.map((profile) => [profile.id, profile]));
  }

  /** 直接准备已连接的演示状态，不执行网络请求、不存凭据。 */
  previewSystems(): ConnectedExecutionProvider[] {
    return mockSystemProfiles.map(({ profile }) => {
      this.profiles.set(profile.id, profile);
      return this.connectedProvider(profile);
    });
  }

  /** 只准备演示用的配置和保存标记，不创建或保留密码。 */
  previewSavedPassword(): { profileId: string } {
    // 每次打开都是新的演示配置，编辑器按新 ID 重新读取；仓库只保留一个演示。
    if (this.passwordPreviewId !== null) {
      this.profiles.delete(this.passwordPreviewId);
      this.savedPasswords.delete(this.passwordPreviewId);
    }
    const profileId = randomId();
    this.passwordPreviewId = profileId;
    this.profiles.set(profileId, {
      ...MOCK_SSH_PROFILE,
      id: profileId,
      displayName: 'Demo SSH · Password',
    });
    this.savedPasswords.add(profileId);
    return { profileId };
  }

  handle(request: SshStorageRequest): unknown {
    switch (request.type) {
      case 'listProfiles':
        return [...this.profiles.values()];
      case 'createProfile': {
        const profile = this.normalize({ ...request.profile, id: randomId() });
        this.profiles.set(profile.id, profile);
        return profile;
      }
      case 'updateProfile': {
        const previous = this.profiles.get(request.id);
        if (!previous) throw new Error('SSH 连接配置不存在');
        const profile = this.normalize({ ...request.profile, id: request.id });
        if (
          previous.host.toLowerCase() !== profile.host.toLowerCase() ||
          previous.port !== profile.port || previous.username !== profile.username ||
          JSON.stringify(previous.authentication) !== JSON.stringify(profile.authentication) ||
          JSON.stringify(previous.hostKeyVerification) !== JSON.stringify(profile.hostKeyVerification)
        ) this.savedPasswords.delete(request.id);
        this.profiles.set(request.id, profile);
        return profile;
      }
      case 'removeProfile':
        if (!this.profiles.delete(request.id)) throw new Error('SSH 连接配置不存在');
        this.savedPasswords.delete(request.id);
        return {};
      case 'forgetHostTrust':
        this.hosts.delete(this.hostKey(request));
        for (const profile of this.profiles.values()) {
          if (this.hostKey(profile) === this.hostKey(request)) this.savedPasswords.delete(profile.id);
        }
        return {};
      case 'passwordStatus':
        return this.passwordStatus(request.id);
      case 'forgetPassword':
        this.savedPasswords.delete(request.id);
        return {};
    }
  }

  passwordStatus(id: string | null): SshPasswordStatus {
    return { type: id !== null && this.savedPasswords.has(id) ? 'saved' : 'notSaved' };
  }

  previewProfile(id: string) {
    return this.profiles.get(id);
  }

  recordSuccessfulPassword(id: string, authentication: SshConnectionAuthentication) {
    if (authentication.type === 'password' && !authentication.password) {
      throw new Error('SSH 密码不能为空');
    }
    if (authentication.type === 'savedPassword' && !this.savedPasswords.has(id)) {
      throw new Error('没有已保存的 SSH 密码');
    }
    // Mock 只记住是否保存成功，不保留输入的密码文本。
    if (authentication.type === 'password' && authentication.remember) this.savedPasswords.add(id);
  }

  async connectConfigured(profileId: string): Promise<ConfiguredSshConnection> {
    const saved = this.profiles.get(profileId);
    if (!saved) throw new Error('SSH 连接配置不存在');
    const { id, ...profile } = saved;
    const verification = await this.verifyHost(saved);
    const passwordStatus: SshPasswordStatus = profile.authentication.type === 'password'
      ? this.passwordStatus(id)
      : { type: 'unsupported' };
    if (verification.type === 'ready') {
      const authentication: SshConnectionAuthentication | null = profile.authentication.type === 'privateKeyFile'
        ? profile.authentication
        : passwordStatus.type === 'saved' ? { type: 'savedPassword' } : null;
      if (authentication) {
        return { type: 'connected', provider: await this.connectSaved({ profileId, profile, authentication, verification }) };
      }
    }
    return { type: 'inputRequired', profile, verification, passwordStatus };
  }

  async connectSaved(request: ConnectSshExecutionProviderRequest): Promise<ConnectedExecutionProvider> {
    const profile = this.profiles.get(request.profileId);
    if (!profile) throw new Error('SSH 连接配置不存在');
    // 先验证本次选择，再模拟连接和写入。Mock 不会建立真实 SSH 连接。
    const current = await this.verifyHost(profile);
    const confirmed = request.verification;
    if (confirmed.type === 'ready') {
      if (
        current.type !== 'ready' ||
        JSON.stringify(confirmed.verification) !== JSON.stringify(current.verification)
      ) throw new Error('SSH 主机验证已变化，请重新确认');
    } else if (profile.hostKeyVerification.type !== 'firstUse') {
      throw new Error('SSH 主机验证方式已变化，请重新确认');
    } else if (current.type === 'confirmFirstUse') {
      if (
        current.observed.host !== confirmed.observed.host ||
        current.observed.port !== confirmed.observed.port ||
        current.observed.algorithm !== confirmed.observed.algorithm ||
        current.observed.sha256Fingerprint !== confirmed.observed.sha256Fingerprint
      ) throw new Error('SSH 主机身份已变化，请重新确认');
      this.hosts.set(this.hostKey(confirmed.observed), confirmed.observed);
    } else if (
      current.type !== 'ready' || current.verification.type !== 'sha256Fingerprint' ||
      current.verification.fingerprint !== confirmed.observed.sha256Fingerprint ||
      confirmed.observed.host !== profile.host || confirmed.observed.port !== profile.port
    ) {
      throw new Error('SSH 主机信任记录已变化，请重新确认');
    }
    this.recordSuccessfulPassword(profile.id, request.authentication);
    return this.connectedProvider(profile);
  }

  private connectedProvider(profile: SshConnectionProfile): ConnectedExecutionProvider {
    const id = `ssh:${profile.id}`;
    const example = mockSystemProfiles.find((item) => item.profile.id === profile.id);
    return {
      id,
      displayName: sshConnectionProfileLabel(profile),
      environmentId: id,
      ...(example ? example.runtime : mockMacRuntime),
      executorVersion: '0.0.0-mock',
      reconnect: { type: 'manual' },
    };
  }

  async verifyHost(request: VerifySshHostRequest): Promise<SshHostVerificationPlan> {
    const { host, port, hostKeyVerification } = request;
    if (hostKeyVerification.type !== 'firstUse') {
      return { type: 'ready', verification: hostKeyVerification };
    }
    if (host === 'fail.invalid') throw new Error('SSH 主机不可达');
    await new Promise((resolve) => setTimeout(resolve, 250));
    const observed = {
      host,
      port,
      algorithm: 'ssh-ed25519',
      sha256Fingerprint: 'SHA256:V1NFbW9ja1NzaEhvc3RLZXlGaW5nZXJwcmludA',
    };
    const trusted = this.hosts.get(this.hostKey(observed));
    if (!trusted) return { type: 'confirmFirstUse', observed };
    if (
      trusted.algorithm !== observed.algorithm ||
      trusted.sha256Fingerprint !== observed.sha256Fingerprint
    ) {
      return { type: 'hostKeyChanged', observed, trusted };
    }
    return {
      type: 'ready',
      verification: { type: 'sha256Fingerprint', fingerprint: trusted.sha256Fingerprint },
    };
  }

  private hostKey({ host, port }: { host: string; port: number }) {
    return `${host.trim().toLowerCase()}:${port}`;
  }

  private normalize(profile: SshConnectionProfile): SshConnectionProfile {
    return {
      ...profile,
      host: profile.host.trim(),
      username: profile.username.trim(),
      displayName: profile.displayName?.trim() || undefined,
    };
  }
}
