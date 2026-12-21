import { fromStore } from 'svelte/store';
import {
  SSH_CONNECT_TIMEOUT_MS,
  SSH_DEFAULT_REMOTE_COMMAND,
  SSH_KEEPALIVE_INTERVAL_MS,
  SSH_KEEPALIVE_MAX,
  type ExecutionEnvironmentService,
} from '$lib/executionProviders/executionEnvironmentService';
import {
  type MacScreenSharingAuth,
  sshConnectionProfileLabel,
  type SshConnectionProfile,
  type SshConnectionProfileInput,
} from '$lib/executionProviders/sshConnectionProfile';
import type { ExecutionEnvironmentSelection } from '$lib/executionProviders/executionEnvironmentSelectionRepository';
import * as m from '$lib/paraglide/messages.js';
import type { BridgeClient } from '$lib/appServer';
import {
  sshExecutionProviderId,
  type ConnectedExecutionProvider,
  type ExecutionProviderCandidate,
  type SshConnectionAuthentication,
  type SshHostVerificationPlan,
} from '$lib/appServer/api/execution-providers';
import type { SshPasswordStatus } from '$lib/executionProviders/sshStorageApi';
import { BuildFeature, isFeatureEnabled } from '$lib/developmentFeatures';

export type AuthenticationMethod = 'password' | 'privateKeyFile';
export type VerificationMethod = 'firstUse' | 'sha256Fingerprint' | 'knownHostsFile';
export type ExecutionMode = 'direct' | 'codexExecServer';

export type SshConnectionState =
  | { type: 'idle' }
  | { type: 'saved' }
  | { type: 'saving' }
  | { type: 'checkingHostKey' }
  | {
      type: 'awaitingHostConfirmation';
      profile: SshConnectionProfile;
      authentication: SshConnectionAuthentication;
      observed: Extract<SshHostVerificationPlan, { type: 'confirmFirstUse' }>['observed'];
    }
  | {
      type: 'hostKeyChanged';
      profile: SshConnectionProfile;
      authentication: SshConnectionAuthentication;
      observed: Extract<SshHostVerificationPlan, { type: 'hostKeyChanged' }>['observed'];
      trusted: Extract<SshHostVerificationPlan, { type: 'hostKeyChanged' }>['trusted'];
    }
  | { type: 'connecting' }
  | { type: 'connected'; info: ConnectedExecutionProvider }
  | { type: 'failed'; message: string };

/**
 * 执行环境设置页在任一时刻只处于一种视图。
 *
 * 这里刻意用和值而不是「列表状态 + 编辑状态」两个字段：后者能表达
 * 「正在编辑某个 SSH，同时又在列表里选中了另一个环境」这种组合，而这两件事
 * 互不相关，同屏出现只会让人以为编辑的是刚选中的那个。
 * 做成互斥视图后，这个组合根本没法被写出来，也就不需要在每个入口记得清理。
 *
 * profileId 为 null 表示新建。
 */
export type ExecutionProvidersView =
  | { type: 'list' }
  | { type: 'editor'; profileId: string | null };

/** 管理 SSH 配置编辑、主机验证和连接测试，不负责选择会话执行环境。 */
export class SshConnectionEditor {
  profileLoad = $state<{ type: 'loading' | 'ready' } | { type: 'failed'; message: string }>({ type: 'loading' });
  connectedProviders = $state<ConnectedExecutionProvider[]>([]);
  availableProviders = $state<ExecutionProviderCandidate[]>([]);
  view = $state<ExecutionProvidersView>({ type: 'list' });
  editorDirty = $state(false);
  displayName = $state('');
  host = $state('');
  port = $state('22');
  remoteDesktop = $state<
    ({ type: 'disabled' } | { type: 'enabled'; port: string }) & { macScreenSharingAuth: MacScreenSharingAuth }
  >({ type: 'disabled', macScreenSharingAuth: 'reuseSshPassword' });
  username = $state('');
  authenticationMethod = $state<AuthenticationMethod>('password');
  password = $state('');
  rememberPassword = $state(false);
  passwordStorage = $state<SshPasswordStatus | { type: 'loading' } | { type: 'failed'; message: string }>({ type: 'loading' });
  privateKeyPath = $state('');
  privateKeyPassphrase = $state('');
  verificationMethod = $state<VerificationMethod>('firstUse');
  fingerprint = $state('');
  knownHostsPath = $state('');
  executionMode = $state<ExecutionMode>('direct');
  remoteCommand = $state(SSH_DEFAULT_REMOTE_COMMAND);
  advancedOpen = $state(false);
  connectionState = $state<SshConnectionState>({ type: 'idle' });

  private operationSequence = 0;
  private passwordReadSequence = 0;
  private readonly profileSnapshot: { readonly current: SshConnectionProfile[] };

  constructor(
    private readonly bridge: BridgeClient,
    private readonly service: ExecutionEnvironmentService,
  ) {
    this.profileSnapshot = fromStore(service.profileSnapshot);
    this.connectedProviders = this.service.listConnected();
    void this.refreshProfiles();
    void this.refreshAvailableProviders();
  }

  get profiles() {
    return this.profileSnapshot.current;
  }

  /** 表单是否打开。由 view 派生，不单独保存，避免两者不同步。 */
  get sshFormOpen() {
    return this.view.type === 'editor';
  }

  /** 正在编辑的已保存配置；新建时为 null。 */
  get editingProfileId() {
    return this.view.type === 'editor' ? this.view.profileId : null;
  }

  async refreshAvailableProviders() {
    this.availableProviders = await this.service.listAvailable();
  }

  /** 退出编辑器回到列表。凭据是页面内存态，离开即丢弃。 */
  closeEditor() {
    this.operationSequence += 1;
    this.view = { type: 'list' };
    this.editorDirty = false;
    this.connectionState = { type: 'idle' };
    this.password = '';
    this.rememberPassword = false;
    ++this.passwordReadSequence;
    this.privateKeyPassphrase = '';
  }

  get parsedPort() {
    return Number(this.port);
  }

  get validPort() {
    return Number.isInteger(this.parsedPort) && this.parsedPort >= 1 && this.parsedPort <= 65_535;
  }

  get validRemoteDesktopPort() {
    if (this.remoteDesktop.type === 'disabled') return true;
    const port = Number(this.remoteDesktop.port);
    return Number.isInteger(port) && port >= 1 && port <= 65_535;
  }

  setAutoRemoteDesktop(enabled: boolean) {
    const { macScreenSharingAuth } = this.remoteDesktop;
    this.remoteDesktop = enabled
      ? { type: 'enabled', port: '5900', macScreenSharingAuth }
      : { type: 'disabled', macScreenSharingAuth };
    this.resetConnectionState();
  }

  setRemoteDesktopPort(port: string) {
    if (this.remoteDesktop.type !== 'enabled') return;
    this.remoteDesktop.port = port;
    this.resetConnectionState();
  }

  setReuseSshPasswordForMac(enabled: boolean) {
    if (this.remoteDesktop.type !== 'enabled') return;
    this.remoteDesktop.macScreenSharingAuth = enabled ? 'reuseSshPassword' : 'prompt';
    this.resetConnectionState();
  }

  get authenticationReady() {
    return this.authenticationMethod === 'password'
      ? this.password.length > 0 || this.canUseSavedPassword
      : this.privateKeyPath.trim().length > 0;
  }

  get verificationReady() {
    if (this.verificationMethod === 'firstUse') return true;
    if (this.verificationMethod === 'sha256Fingerprint') {
      const fingerprint = this.fingerprint.trim();
      return fingerprint.startsWith('SHA256:') && fingerprint.length > 'SHA256:'.length;
    }
    return this.knownHostsPath.trim().length > 0;
  }

  get connectionCanStart() {
    return (
      this.connectionState.type === 'idle' ||
      this.connectionState.type === 'saved' ||
      this.connectionState.type === 'connected' ||
      this.connectionState.type === 'failed'
    );
  }

  get isAndroid() {
    return this.bridge.getPlatformOs() === 'android';
  }

  get supportsSsh() {
    return ['android', 'ios', 'macos', 'linux', 'windows'].includes(this.bridge.getPlatformOs());
  }

  get remoteCodexSshEnabled() {
    return isFeatureEnabled(BuildFeature.RemoteCodexSsh);
  }

  get executionModeEnabled() {
    return this.executionMode === 'direct' || this.remoteCodexSshEnabled;
  }

  get canUseSavedPassword() {
    return this.passwordStorage.type === 'saved' && !this.editorDirty;
  }

  async refreshPasswordStatus() {
    const sequence = ++this.passwordReadSequence;
    const id = this.editingProfileId;
    this.passwordStorage = { type: 'loading' };
    if (!this.supportsSsh) {
      this.passwordStorage = { type: 'unsupported' };
      return;
    }
    try {
      const status = await this.service.passwordStatus(id);
      if (sequence === this.passwordReadSequence) this.passwordStorage = status;
    } catch (error) {
      if (sequence === this.passwordReadSequence)
        this.passwordStorage = { type: 'failed', message: this.rpcErrorMessage(error) };
    }
  }

  async forgetPassword() {
    const id = this.editingProfileId;
    const sequence = ++this.passwordReadSequence;
    if (!id || this.passwordStorage.type !== 'saved') return;
    this.passwordStorage = { type: 'loading' };
    try {
      await this.service.forgetPassword(id);
      if (sequence !== this.passwordReadSequence) return;
      this.passwordStorage = { type: 'notSaved' };
      this.rememberPassword = false;
    } catch (error) {
      if (sequence === this.passwordReadSequence)
        this.passwordStorage = { type: 'failed', message: this.rpcErrorMessage(error) };
    }
  }

  get profileCanSave() {
    return (
      this.supportsSsh &&
      this.host.trim().length > 0 &&
      this.validPort &&
      this.validRemoteDesktopPort &&
      this.username.trim().length > 0 &&
      this.verificationReady &&
      (this.executionMode === 'direct' || this.remoteCommand.trim().length > 0) &&
      this.connectionCanStart
    );
  }

  get canTestConnection() {
    return (
      this.supportsSsh &&
      this.executionModeEnabled &&
      this.editingProfileId !== null &&
      !this.editorDirty &&
      this.authenticationReady &&
      this.connectionCanStart
    );
  }

  resetConnectionState(profileChanged = true) {
    this.operationSequence += 1;
    if (profileChanged) this.editorDirty = true;
    if (this.connectionState.type !== 'idle') this.connectionState = { type: 'idle' };
  }

  isProfileConnected(profile: SshConnectionProfile) {
    const environmentId = sshExecutionProviderId(profile.id);
    return this.connectedProviders.some((provider) => provider.environmentId === environmentId);
  }

  loadProfile(profile: SshConnectionProfile) {
    this.operationSequence += 1;
    this.view = { type: 'editor', profileId: profile.id };
    this.displayName = profile.displayName ?? '';
    this.host = profile.host;
    this.port = String(profile.port);
    const macScreenSharingAuth = profile.macScreenSharingAuth ?? 'reuseSshPassword';
    this.remoteDesktop = profile.remoteDesktopPort === undefined
      ? { type: 'disabled', macScreenSharingAuth }
      : { type: 'enabled', port: String(profile.remoteDesktopPort), macScreenSharingAuth };
    this.username = profile.username;
    this.authenticationMethod = profile.authentication.type;
    this.password = '';
    this.rememberPassword = false;
    this.privateKeyPath =
      profile.authentication.type === 'privateKeyFile' ? profile.authentication.path : '';
    this.privateKeyPassphrase = '';
    this.verificationMethod = profile.hostKeyVerification.type;
    this.fingerprint =
      profile.hostKeyVerification.type === 'sha256Fingerprint'
        ? profile.hostKeyVerification.fingerprint
        : '';
    this.knownHostsPath =
      profile.hostKeyVerification.type === 'knownHostsFile' ? profile.hostKeyVerification.path : '';
    this.executionMode = profile.mode.type;
    this.remoteCommand =
      profile.mode.type === 'codexExecServer'
        ? profile.mode.remoteCommand
        : SSH_DEFAULT_REMOTE_COMMAND;
    this.advancedOpen =
      profile.hostKeyVerification.type !== 'firstUse' || profile.mode.type === 'codexExecServer';
    this.editorDirty = false;
    this.connectionState = { type: 'idle' };
  }

  createProfile() {
    this.operationSequence += 1;
    this.view = { type: 'editor', profileId: null };
    this.displayName = '';
    this.host = '';
    this.port = '22';
    this.remoteDesktop = { type: 'disabled', macScreenSharingAuth: 'reuseSshPassword' };
    this.username = '';
    this.authenticationMethod = 'password';
    this.password = '';
    this.rememberPassword = false;
    this.privateKeyPath = '';
    this.privateKeyPassphrase = '';
    this.verificationMethod = 'firstUse';
    this.fingerprint = '';
    this.knownHostsPath = '';
    this.executionMode = 'direct';
    this.remoteCommand = SSH_DEFAULT_REMOTE_COMMAND;
    this.advancedOpen = false;
    this.editorDirty = false;
    this.connectionState = { type: 'idle' };
  }

  async removeProfile(profile: SshConnectionProfile): Promise<
    { type: 'removed' } | { type: 'failed'; message: string }
  > {
    try {
      await this.service.removeProfile(profile.id);
    } catch (error) {
      return { type: 'failed', message: this.rpcErrorMessage(error) };
    }
    this.connectedProviders = this.connectedProviders.filter(
      (provider) => provider.environmentId !== sshExecutionProviderId(profile.id),
    );
    // 被删掉的配置可能正是新会话记住的执行环境。不回落的话下一个会话会连向
    // 一条用户以为已经删掉的配置。
    const nextThread = { type: 'nextThread' } as const;
    if (
      this.bridge.selectedExecutionEnvironment(nextThread)?.environmentId ===
      sshExecutionProviderId(profile.id)
    ) {
      this.bridge.selectLocalExecutionEnvironment(nextThread);
    }
    // 删除不等于「接着编辑下一条」。原实现会顺手载入另一条或打开空白新建表单，
    // 用户刚点完删除却看到一个表单，容易误以为没删掉。
    if (this.editingProfileId === profile.id) this.closeEditor();
    return { type: 'removed' };
  }

  setAuthenticationMethod(value: string) {
    if (value !== 'password' && value !== 'privateKeyFile') {
      throw new Error(`未知 SSH 认证方式：${value}`);
    }
    this.authenticationMethod = value;
    this.resetConnectionState();
  }

  setVerificationMethod(value: string) {
    if (value !== 'firstUse' && value !== 'sha256Fingerprint' && value !== 'knownHostsFile') {
      throw new Error(`未知 SSH 主机验证方式：${value}`);
    }
    this.verificationMethod = value;
    this.resetConnectionState();
  }

  setExecutionMode(value: string) {
    if (value !== 'direct' && value !== 'codexExecServer') {
      throw new Error(`未知 SSH 执行模式：${value}`);
    }
    if (value === 'codexExecServer' && !this.remoteCodexSshEnabled) {
      throw new Error(m.execution_provider_mode_codex_disabled());
    }
    this.executionMode = value;
    this.resetConnectionState();
  }

  async saveProfile() {
    if (this.connectionState.type === 'saving') return;
    if (!this.profileCanSave) throw new Error('SSH 连接配置尚未填写完整');
    const input = this.createProfileInput();
    const id = this.editingProfileId;
    const operation = ++this.operationSequence;
    this.connectionState = { type: 'saving' };
    try {
      const profile = await (id ? this.service.updateProfile(id, input) : this.service.createProfile(input));
      if (operation !== this.operationSequence) return;
      this.view = { type: 'editor', profileId: profile.id };
      this.editorDirty = false;
      this.connectionState = { type: 'saved' };
      void this.refreshPasswordStatus();
    } catch (error) {
      if (operation !== this.operationSequence) return;
      this.connectionState = { type: 'failed', message: this.rpcErrorMessage(error) };
    }
  }

  async testConnection() {
    if (!this.canTestConnection || !this.editingProfileId) return;

    const profile = this.profiles.find((candidate) => candidate.id === this.editingProfileId);
    if (!profile) throw new Error('找不到待测试的 SSH 连接配置');
    const authentication = this.createAuthentication();
    const operation = ++this.operationSequence;
    this.connectionState = { type: 'checkingHostKey' };
    try {
      const plan = await this.service.inspectHost(profile);
      if (operation !== this.operationSequence) return;
      switch (plan.type) {
        case 'ready':
          await this.connectVerified(profile, authentication, plan, operation);
          return;
        case 'confirmFirstUse':
          this.connectionState = {
            type: 'awaitingHostConfirmation',
            profile,
            authentication,
            observed: plan.observed,
          };
          return;
        case 'hostKeyChanged':
          this.connectionState = {
            type: 'hostKeyChanged',
            profile,
            authentication,
            observed: plan.observed,
            trusted: plan.trusted,
          };
          return;
      }
    } catch (error) {
      if (operation !== this.operationSequence) return;
      this.connectionState = { type: 'failed', message: this.rpcErrorMessage(error) };
    }
  }

  async confirmObservedHost() {
    if (this.connectionState.type !== 'awaitingHostConfirmation') return;
    const { profile, authentication, observed } = this.connectionState;
    const operation = ++this.operationSequence;
    await this.connectVerified(
      profile,
      authentication,
      { type: 'confirmFirstUse', observed },
      operation,
    );
  }

  async forgetChangedHost() {
    if (this.connectionState.type !== 'hostKeyChanged') return;
    const { profile, authentication, observed } = this.connectionState;
    const operation = ++this.operationSequence;
    this.connectionState = { type: 'checkingHostKey' };
    try {
      await this.service.forgetHost(profile.host, profile.port);
      if (operation !== this.operationSequence) return;
      void this.refreshPasswordStatus();
      if (authentication.type === 'savedPassword') {
        this.connectionState = { type: 'idle' };
        return;
      }
      this.connectionState = { type: 'awaitingHostConfirmation', profile, authentication, observed };
    } catch (error) {
      if (operation !== this.operationSequence) return;
      this.connectionState = { type: 'failed', message: this.rpcErrorMessage(error) };
    }
  }

  cancelHostConfirmation() {
    this.operationSequence += 1;
    this.connectionState = { type: 'idle' };
  }

  async refreshProfiles() {
    this.profileLoad = { type: 'loading' };
    try {
      await this.service.listProfiles();
      this.profileLoad = { type: 'ready' };
    } catch (error) {
      this.profileLoad = { type: 'failed', message: this.rpcErrorMessage(error) };
    }
  }

  private createProfileInput(): SshConnectionProfileInput {
    return {
      ...(this.remoteDesktop.type === 'enabled'
        ? { remoteDesktopPort: Number(this.remoteDesktop.port) }
        : {}),
      macScreenSharingAuth: this.remoteDesktop.macScreenSharingAuth,
      displayName: this.displayName.trim() || undefined,
      host: this.host.trim(),
      port: this.parsedPort,
      username: this.username.trim(),
      authentication:
        this.authenticationMethod === 'password'
          ? { type: 'password' }
          : { type: 'privateKeyFile', path: this.privateKeyPath.trim() },
      hostKeyVerification:
        this.verificationMethod === 'firstUse'
          ? { type: 'firstUse' }
          : this.verificationMethod === 'sha256Fingerprint'
            ? { type: 'sha256Fingerprint', fingerprint: this.fingerprint.trim() }
            : { type: 'knownHostsFile', path: this.knownHostsPath.trim() },
      mode:
        this.executionMode === 'direct'
          ? { type: 'direct' }
          : { type: 'codexExecServer', remoteCommand: this.remoteCommand.trim() },
      connectTimeoutMs: SSH_CONNECT_TIMEOUT_MS,
      keepaliveIntervalMs: SSH_KEEPALIVE_INTERVAL_MS,
      keepaliveMax: SSH_KEEPALIVE_MAX,
    };
  }

  private createAuthentication(): SshConnectionAuthentication {
    if (this.authenticationMethod === 'password') {
      return this.password
        ? { type: 'password', password: this.password, ...(this.rememberPassword ? { remember: true } : {}) }
        : { type: 'savedPassword' };
    }
    return {
      type: 'privateKeyFile',
      path: this.privateKeyPath.trim(),
      passphrase: this.privateKeyPassphrase || undefined,
    };
  }

  private async connectVerified(
    profile: SshConnectionProfile,
    authentication: SshConnectionAuthentication,
    plan: SshHostVerificationPlan,
    operation: number,
  ) {
    this.connectionState = { type: 'connecting' };
    try {
      const info = await this.service.connect(profile, authentication, plan);
      if (operation !== this.operationSequence) return;
      this.connectedProviders = [
        ...this.connectedProviders.filter(
          (provider) => provider.environmentId !== info.environmentId,
        ),
        info,
      ];
      this.password = '';
      this.rememberPassword = false;
      this.privateKeyPassphrase = '';
      this.connectionState = { type: 'connected', info };
      if (authentication.type === 'password' && authentication.remember) {
        this.passwordStorage = { type: 'saved' };
      }
      // 测试只验证连接，不改变用户选定的执行目标。
    } catch (error) {
      if (operation !== this.operationSequence) return;
      this.connectionState = { type: 'failed', message: this.rpcErrorMessage(error) };
    }
  }

  private rpcErrorMessage(error: unknown): string {
    if (error instanceof Error) return error.message;
    if (
      typeof error === 'object' &&
      error !== null &&
      'message' in error &&
      typeof error.message === 'string'
    ) {
      return error.message;
    }
    throw error;
  }
}
