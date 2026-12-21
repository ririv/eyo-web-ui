import type { BridgeClient } from '../appServer';
import { get, readonly, writable } from 'svelte/store';
import {
  type ConnectedExecutionProvider,
  type ExecutionProviderCandidate,
  type SshConnectionAuthentication,
  type SshHostVerificationPlan,
  type VerifySshHostRequest,
} from '../appServer/api/execution-providers';
import {
  type SshConnectionProfile,
  type SshConnectionProfileInput,
  type SshConnectionTarget,
} from './sshConnectionProfile';
import { createSshStorageApi } from './sshStorageApi';
import {
  listExecutionEnvironmentChoices,
  executionEnvironmentSelection,
} from './executionEnvironmentChoices';
import type { ExecutionEnvironmentSelection } from './executionEnvironmentSelectionRepository';
import type { SshConnectionOrder } from './sshConnectionOrder';

export const EXECUTION_ENVIRONMENT_SERVICE_CONTEXT_KEY = Symbol('executionEnvironmentService');

export const SSH_CONNECT_TIMEOUT_MS = 10_000;
export const SSH_KEEPALIVE_INTERVAL_MS = 30_000;
export const SSH_KEEPALIVE_MAX = 3;
export const SSH_DEFAULT_REMOTE_COMMAND =
  'PATH=/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin codex exec-server --listen stdio';

/** 统一设置页和模型工具使用的执行环境；SSH 配置与主机信任是其中的专属部分。 */
export class ExecutionEnvironmentService {
  private readonly storage: ReturnType<typeof createSshStorageApi>;
  private readonly profiles = writable<SshConnectionProfile[]>([]);
  readonly profileSnapshot = readonly(this.profiles);
  private readSequence = 0;

  constructor(
    private readonly bridge: BridgeClient,
    private readonly profileOrder: SshConnectionOrder,
  ) {
    this.storage = createSshStorageApi(bridge);
  }

  async listProfiles(): Promise<SshConnectionProfile[]> {
    const sequence = ++this.readSequence;
    const profiles = this.profileOrder.apply(await this.storage.list());
    if (sequence === this.readSequence) this.profiles.set(profiles);
    return profiles;
  }

  reorderProfiles(orderedIds: readonly string[]) {
    const profiles = this.profileOrder.save(orderedIds, get(this.profiles));
    this.profiles.set(profiles);
  }

  async profile(id: string): Promise<SshConnectionProfile> {
    const profile = (await this.listProfiles()).find((candidate) => candidate.id === id);
    if (!profile) throw new Error(`SSH connection profile does not exist: ${id}`);
    return profile;
  }

  async createProfile(input: SshConnectionProfileInput): Promise<SshConnectionProfile> {
    const profile = await this.storage.create(input);
    this.noteSavedProfile(profile);
    return profile;
  }

  async updateProfile(id: string, input: SshConnectionProfileInput): Promise<SshConnectionProfile> {
    const profile = await this.storage.update(id, input);
    this.noteSavedProfile(profile);
    return profile;
  }

  async removeProfile(id: string): Promise<void> {
    await this.storage.remove(id);
    ++this.readSequence;
    this.profiles.update((profiles) => profiles.filter((profile) => profile.id !== id));
  }

  private noteSavedProfile(profile: SshConnectionProfile) {
    ++this.readSequence;
    this.profiles.update((profiles) =>
      profiles.some((item) => item.id === profile.id)
        ? profiles.map((item) => (item.id === profile.id ? profile : item))
        : [...profiles, profile],
    );
  }

  listConnected(): ConnectedExecutionProvider[] {
    return this.bridge.listConnectedExecutionProviders();
  }

  async listAvailable(): Promise<ExecutionProviderCandidate[]> {
    const discovery = await this.bridge.listExecutionProviders();
    return discovery.availability === 'available' ? discovery.providers : [];
  }

  /** 工作区入口只解析选择意图，不提前连接目标机器。 */
  async selectionFor(environmentId: string | null): Promise<ExecutionEnvironmentSelection | null> {
    if (environmentId === null) return null;
    const sources = {
      profiles: await this.listProfiles(),
      connectedProviders: this.listConnected(),
      availableProviders: [] as ExecutionProviderCandidate[],
    };
    let choice = listExecutionEnvironmentChoices(sources).find(
      (item) => item.environmentId === environmentId,
    );
    if (!choice) {
      sources.availableProviders = await this.listAvailable();
      choice = listExecutionEnvironmentChoices(sources).find(
        (item) => item.environmentId === environmentId,
      );
    }
    if (!choice) throw new Error(`工作区的执行环境不可用：${environmentId}`);
    const selection = executionEnvironmentSelection(choice, sources);
    if (!selection) throw new Error(`工作区的执行环境无法选择：${environmentId}`);
    return selection;
  }

  inspectHost({ host, port, hostKeyVerification, connectTimeoutMs }: VerifySshHostRequest) {
    return this.bridge.verifySshHost({ host, port, hostKeyVerification, connectTimeoutMs });
  }

  connectConfiguredSsh(profileId: string) {
    return this.bridge.connectConfiguredSsh(profileId);
  }

  async connect(
    profile: SshConnectionProfile,
    authentication: SshConnectionAuthentication,
    plan: SshHostVerificationPlan,
  ): Promise<ConnectedExecutionProvider> {
    if (plan.type === 'hostKeyChanged') {
      throw new Error('SSH host identity changed; forget the saved identity before reconnecting');
    }
    const { id, ...saved } = profile;
    return this.bridge.connectSshExecutionProvider({
      profileId: id,
      profile: saved,
      authentication,
      verification: plan,
    });
  }

  forgetHost(host: string, port: number): Promise<void> {
    return this.storage.forgetHost(host, port);
  }

  passwordStatus(id: string | null) {
    return this.storage.passwordStatus(id);
  }

  forgetPassword(id: string) {
    return this.storage.forgetPassword(id);
  }

  /** 审批中的用户名可修改；最终配置必须包含非空用户名，且密钥不进入仓库。 */
  confirmProfile(target: SshConnectionTarget, username: string): Promise<SshConnectionProfile> {
    const { id, ...input } = target.profile;
    const confirmed = { ...input, username: username.trim() };
    return target.type === 'new'
      ? this.createProfile(confirmed)
      : this.updateProfile(id, confirmed);
  }
}
