import * as m from '$lib/paraglide/messages.js';
import { createTermuxSessionPreparation } from '$lib/android/termuxIntegration';
import type {
  SshConnectionProfile,
  SshConnectionProfileInput,
} from '$lib/executionProviders/sshConnectionProfile';
import type { SshPasswordStatus, TrustedSshHost } from '$lib/executionProviders/sshStorageApi';
import type { ThreadExecutionWorkspaceRepository } from '$lib/executionProviders/threadExecutionWorkspaceRepository';
import type { BaseClient } from '../base-client';
import type { DirectoryListing } from './config';
import type {
  ExecutionEnvironmentDestination,
  ExecutionEnvironmentSelections,
} from '../runtime/execution-environments.svelte';
import type {
  ExecutionEnvironmentReconnect,
  ExecutionEnvironmentSelection,
} from '$lib/executionProviders/executionEnvironmentSelectionRepository';

/**
 * 一次可用连接的运行时快照：选择意图加上只有连上才知道的工作目录。
 *
 * 与 ExecutionEnvironmentSelection 的区别是它不持久化——每次发起会话或提交输入时
 * 由 prepareExecutionEnvironment 重新解析出来。
 */
export type PreparedExecutionWorkspace = {
  environmentId: string;
  cwd: string;
  runtimeWorkspaceRoots: [string];
};

export type ExecutionEnvironmentBinding = ExecutionEnvironmentSelection &
  PreparedExecutionWorkspace;

/** 与上游 codex_exec_server::LOCAL_ENVIRONMENT_ID 一致。 */
export const LOCAL_EXECUTION_ENVIRONMENT_ID = 'local';
export const PREPARE_EXECUTION_ENVIRONMENT_METHOD = 'ext/executionEnvironment/prepare';

type WorkspaceRequest =
  | { type: 'default' }
  | { type: 'path'; path: string }
  | { type: 'browse'; path: string | null };

export type PrepareExecutionTarget =
  | { type: 'local'; workspace: WorkspaceRequest }
  | { type: 'localStandalone' }
  | { type: 'localThread'; threadId: string }
  | { type: 'ssh'; environmentId: string; workspace: WorkspaceRequest }
  | {
      type: 'platformProvider';
      environmentId: string;
      providerId: string;
      workspace: WorkspaceRequest;
    };

type PreparedResult =
  | ({ type: 'ready' } & PreparedExecutionWorkspace)
  | { type: 'directory'; environmentId: string; listing: DirectoryListing };

export type PrepareExecutionOutcome =
  | PreparedResult
  | { type: 'needsSshCredentials' }
  | { type: 'unavailable'; reason: string }
  | { type: 'directoryUnavailable'; path: string; reason: string };

/**
 * 恢复一个无法自动重连的执行环境（当前是 SSH）。
 *
 * bridge 层不认识 SSH 配置，也不该直接驱动凭据界面，所以这一步由外部注入：
 * 实现方负责取出配置、向用户索要凭据并完成连接。
 */
export type ManualExecutionEnvironmentResolver = (
  selection: ExecutionEnvironmentSelection,
) => Promise<ConnectedExecutionProvider>;

export type SshAuthentication =
  | { type: 'password'; password: string }
  | { type: 'privateKeyFile'; path: string; passphrase?: string };

export type SshConnectionAuthentication =
  | Extract<SshAuthentication, { type: 'privateKeyFile' }>
  | { type: 'password'; password: string; remember?: boolean }
  | { type: 'savedPassword' };

export type SshHostKeyVerification =
  | { type: 'sha256Fingerprint'; fingerprint: string }
  | { type: 'knownHostsFile'; path: string };

export type ConnectSshExecutionProviderRequest = {
  profileId: string;
  profile: SshConnectionProfileInput;
  authentication: SshConnectionAuthentication;
  verification: Exclude<SshHostVerificationPlan, { type: 'hostKeyChanged' }>;
};

export type ConfiguredSshConnection =
  | { type: 'connected'; provider: ConnectedExecutionProvider }
  | {
      type: 'inputRequired';
      profile: SshConnectionProfileInput;
      verification: SshHostVerificationPlan;
      passwordStatus: SshPasswordStatus;
    };

export type ExecutionProviderCandidate = {
  id: string;
  displayName: string;
  environmentId: string;
};

export type ConnectedExecutionProvider = ExecutionProviderCandidate & {
  shellName: string;
  shellPath: string;
  cwd?: string;
  platformOs?: string;
  executorVersion: string;
  reconnect: ExecutionEnvironmentReconnect;
};

export type ExecutionProviderDiscovery =
  | { availability: 'unsupported' }
  | { availability: 'available'; providers: ExecutionProviderCandidate[] };

export const SSH_VERIFY_HOST_METHOD = 'ext/ssh/verifyHost';
export const SSH_CONNECT_METHOD = 'ext/ssh/connect';
export const SSH_CONNECT_CONFIGURED_METHOD = 'ext/ssh/connectConfigured';

export type VerifySshHostRequest = Pick<
  SshConnectionProfile,
  'host' | 'port' | 'hostKeyVerification' | 'connectTimeoutMs'
>;

export type SshHostVerificationPlan =
  | Readonly<{ type: 'ready'; verification: SshHostKeyVerification }>
  | Readonly<{ type: 'confirmFirstUse'; observed: TrustedSshHost }>
  | Readonly<{ type: 'hostKeyChanged'; observed: TrustedSshHost; trusted: TrustedSshHost }>;

export class ExecutionEnvironmentUnavailableError extends Error {
  override readonly name = 'ExecutionEnvironmentUnavailableError';
}

/** 使用持久化配置 ID 生成稳定环境 ID，允许同一地址保存多个独立连接。 */
export function sshExecutionProviderId(profileId: string): string {
  if (!profileId.trim()) throw new TypeError('SSH 连接配置 ID 不能为空');
  return `ssh:${encodeURIComponent(profileId)}`;
}

function hostBindingPath(cwd: string): string {
  const uri = new URL(cwd);
  const path = decodeURIComponent(uri.pathname);
  if (
    uri.protocol !== 'file:' ||
    !path.startsWith('/') ||
    path.includes('\0') ||
    uri.search ||
    uri.hash
  ) {
    throw new Error('本机执行环境未返回可用的文件路径');
  }
  // 宿主的绑定通知使用 file URI，界面目录与发送协议使用目标侧原生路径。
  if (uri.hostname) return `\\\\${uri.hostname}${path.replaceAll('/', '\\')}`;
  if (/^\/[A-Za-z]:\//.test(path)) return path.slice(1).replaceAll('/', '\\');
  return path;
}

export function createExecutionProvidersApi(
  client: BaseClient,
  selections: ExecutionEnvironmentSelections,
  workspaceRepository: ThreadExecutionWorkspaceRepository,
) {
  const connectedProviders = new Map<string, ConnectedExecutionProvider>();

  function clearThreadWorkspace(
    destination: ExecutionEnvironmentDestination,
    environmentId: string | null,
  ) {
    if (destination.type === 'thread') {
      const { threadId } = destination;
      const previous = selections.threadState(threadId);
      const item = client.sessionSnapshot?.[threadId]?.sessionItem;
      if (
        previous.type === 'applied' &&
        item && item.primaryEnvironmentId === undefined
      ) {
        client.updateSessionExecutionEnvironment(
          threadId,
          previous.selection?.environmentId ?? LOCAL_EXECUTION_ENVIRONMENT_ID,
        );
      }
      if (workspaceRepository.get(destination.threadId)?.environmentId === environmentId) return;
      workspaceRepository.remove(destination.threadId);
    }
  }

  function retainLocalExecutionWorkspace(threadId: string, cwd: string) {
    workspaceRepository.set(threadId, { environmentId: LOCAL_EXECUTION_ENVIRONMENT_ID, cwd });
    client.updateSessionExecutionEnvironment(threadId, LOCAL_EXECUTION_ENVIRONMENT_ID);
  }
  let resolveManualEnvironment: ManualExecutionEnvironmentResolver = (selection) => {
    throw new ExecutionEnvironmentUnavailableError(
      m.execution_environment_manual_reconnect_required({ name: selection.displayName }),
    );
  };

  function workspaceRequest(path: string | null): WorkspaceRequest {
    return path === null ? { type: 'default' } : { type: 'path', path };
  }

  async function prepareWorkspace(
    target: PrepareExecutionTarget,
    name: string,
    resolveCredentials?: () => Promise<ConnectedExecutionProvider>,
  ): Promise<PreparedResult> {
    try {
      const prepare = () =>
        client.rpc<PrepareExecutionOutcome>(PREPARE_EXECUTION_ENVIRONMENT_METHOD, target);
      let result = await prepare();
      if (result.type === 'needsSshCredentials' && resolveCredentials) {
        const provider = await resolveCredentials();
        if (target.type !== 'ssh' || provider.environmentId !== target.environmentId) {
          throw new Error('SSH 连接没有注册选定的执行环境');
        }
        // 宿主确认连接并解析路径；不会为同一次操作反复打开确认窗。
        result = await prepare();
      }
      switch (result.type) {
        case 'ready':
        case 'directory': {
          const expected =
            'environmentId' in target ? target.environmentId : LOCAL_EXECUTION_ENVIRONMENT_ID;
          if (result.environmentId !== expected) throw new Error('宿主返回了不同的执行环境');
          return result;
        }
        case 'needsSshCredentials':
          throw new Error(m.execution_environment_manual_reconnect_required({ name }));
        case 'unavailable':
          throw new Error(result.reason);
        case 'directoryUnavailable':
          throw new ExecutionEnvironmentUnavailableError(
            m.execution_environment_directory_unavailable({
              path: result.path,
              detail: result.reason,
            }),
          );
      }
    } catch (error) {
      if (error instanceof ExecutionEnvironmentUnavailableError) throw error;
      const detail = error instanceof Error ? error.message : String(error);
      throw new ExecutionEnvironmentUnavailableError(
        m.execution_environment_restore_failed({ name, detail }),
        { cause: error },
      );
    }
  }

  function prepareExternal(selection: ExecutionEnvironmentSelection, workspace: WorkspaceRequest) {
    const { reconnect, environmentId, displayName } = selection;
    return reconnect.type === 'platformProvider'
      ? prepareWorkspace(
          { type: 'platformProvider', environmentId, providerId: reconnect.providerId, workspace },
          displayName,
        )
      : prepareWorkspace({ type: 'ssh', environmentId, workspace }, displayName, () => {
          connectedProviders.delete(environmentId);
          return resolveManualEnvironment(selection);
        });
  }

  function preparedWorkspace(result: PreparedResult): PreparedExecutionWorkspace {
    if (result.type !== 'ready') throw new Error('宿主没有返回准备好的执行目录');
    const { environmentId, cwd, runtimeWorkspaceRoots } = result;
    return { environmentId, cwd, runtimeWorkspaceRoots };
  }

  /**
   * 把选择意图解析成本次可用的连接。
   *
   * `cwd` 是用户为这个环境选定的目录，会同时作为工作目录和 workspace root。
   */
  async function prepareExecutionEnvironment(
    destination: ExecutionEnvironmentDestination,
    cwd?: string | null,
  ) {
    const selection = selections.selected(destination);
    if (!selection) return null;
    const saved =
      destination.type === 'thread' ? workspaceRepository.get(destination.threadId) : null;
    const requestedPath =
      cwd ?? (saved?.environmentId === selection.environmentId ? saved.cwd : null);
    // 新会话还没有 threadId，连接结果由发送反馈承担；已有会话才在会话状态里留痕。
    const threadId = destination.type === 'thread' ? destination.threadId : null;
    const target = { environmentId: selection.environmentId, name: selection.displayName };
    if (threadId) client.updateSessionEnvironmentConnection(threadId, { state: 'connecting', ...target });
    try {
      const prepared = preparedWorkspace(
        await prepareExternal(selection, workspaceRequest(requestedPath)),
      );
      if (threadId) client.updateSessionEnvironmentConnection(threadId, null);
      return { ...selection, ...prepared };
    } catch (error) {
      if (threadId) {
        const message = error instanceof Error ? error.message : String(error);
        client.updateSessionEnvironmentConnection(threadId, { state: 'failed', ...target, error: message });
      }
      throw error;
    }
  }

  /** 登记同机执行器，不创建或切换会话。 */
  async function prepareOnDeviceExecutor(candidate: ExecutionProviderCandidate): Promise<void> {
    preparedWorkspace(await prepareWorkspace({
      type: 'platformProvider',
      environmentId: candidate.environmentId,
      providerId: candidate.id,
      workspace: { type: 'default' },
    }, candidate.displayName));
  }

  const prepareTermux = createTermuxSessionPreparation(client, prepareOnDeviceExecutor);

  return {
    listExecutionProviders() {
      return client.rpc<ExecutionProviderDiscovery>('ext/executionEnvironment/platformProviders');
    },
    prepareOnDeviceExecutor,
    verifySshHost(request: VerifySshHostRequest) {
      return client.rpc<SshHostVerificationPlan>(SSH_VERIFY_HOST_METHOD, request);
    },
    async connectConfiguredSsh(profileId: string) {
      const result = await client.rpc<ConfiguredSshConnection>(SSH_CONNECT_CONFIGURED_METHOD, { profileId });
      if (result.type === 'connected') {
        connectedProviders.set(result.provider.environmentId, result.provider);
      }
      return result;
    },
    async connectSshExecutionProvider(request: ConnectSshExecutionProviderRequest) {
      const provider = await client.rpc<ConnectedExecutionProvider>(SSH_CONNECT_METHOD, request);
      connectedProviders.set(provider.environmentId, provider);
      return provider;
    },
    listConnectedExecutionProviders() {
      return Array.from(connectedProviders.values());
    },
    /** 注册 SSH 等需要用户凭据的环境如何在使用前恢复连接。 */
    setManualExecutionEnvironmentResolver(resolver: ManualExecutionEnvironmentResolver) {
      resolveManualEnvironment = resolver;
    },
    selectExecutionProvider(
      destination: ExecutionEnvironmentDestination,
      provider: ConnectedExecutionProvider,
    ) {
      clearThreadWorkspace(destination, provider.environmentId);
      selections.select(destination, {
        environmentId: provider.environmentId,
        displayName: provider.displayName,
        reconnect: provider.reconnect,
      });
    },
    /** 记录选择意图，不要求此刻已经连上。 */
    selectExecutionEnvironment(
      destination: ExecutionEnvironmentDestination,
      selection: ExecutionEnvironmentSelection,
    ) {
      clearThreadWorkspace(destination, selection.environmentId);
      selections.select(destination, selection);
    },
    selectLocalExecutionEnvironment(destination: ExecutionEnvironmentDestination) {
      clearThreadWorkspace(destination, LOCAL_EXECUTION_ENVIRONMENT_ID);
      selections.clear(destination);
    },
    rememberHostExecutionProvider(provider: ConnectedExecutionProvider) {
      connectedProviders.set(provider.environmentId, provider);
    },
    /** 只投影宿主已发布的环境，不再由页面发起绑定。 */
    applyHostExecutionBinding(
      threadId: string,
      cwd: string,
      provider: ConnectedExecutionProvider | null,
    ) {
      const nativeCwd = hostBindingPath(cwd);
      const destination = { type: 'thread', threadId } as const;
      clearThreadWorkspace(destination, provider?.environmentId ?? LOCAL_EXECUTION_ENVIRONMENT_ID);
      if (provider) {
        const { environmentId, displayName, reconnect } = provider;
        const selection = { environmentId, displayName, reconnect };
        connectedProviders.set(provider.environmentId, provider);
        workspaceRepository.set(threadId, { environmentId, cwd: nativeCwd });
        client.updateSessionExecutionEnvironment(threadId, environmentId);
        selections.select(destination, selection);
        selections.applied(threadId, selection);
      } else {
        retainLocalExecutionWorkspace(threadId, nativeCwd);
        selections.clear(destination);
        selections.applied(threadId, null);
      }
    },
    selectedExecutionEnvironment(destination: ExecutionEnvironmentDestination) {
      return selections.selected(destination);
    },
    usesLocalExecutionEnvironment(destination: ExecutionEnvironmentDestination): boolean {
      if (destination.type === 'nextThread') return selections.forNextThread() === null;
      const state = selections.threadState(destination.threadId);
      // 没有选择记录时，下一轮会继承服务端环境，不能把未知环境当成本机。
      if (state.type !== 'unknown') return state.selection === null;
      return client.sessionSnapshot?.[destination.threadId]?.sessionItem.primaryEnvironmentId === LOCAL_EXECUTION_ENVIRONMENT_ID;
    },
    /** 未加载会话可使用此页面曾确认过的环境，不读取待执行的选择。 */
    appliedExecutionEnvironmentId(threadId: string): string | undefined {
      const state = selections.threadState(threadId);
      return state.type === 'applied'
        ? (state.selection?.environmentId ?? LOCAL_EXECUTION_ENVIRONMENT_ID)
        : undefined;
    },
    async browseExternalWorkingDirectory(
      selection: ExecutionEnvironmentSelection,
      path: string | null,
    ) {
      const result = await prepareExternal(selection, { type: 'browse', path });
      if (result.type !== 'directory') throw new Error('宿主没有返回目录列表');
      return result.listing;
    },
    /** 只由已确认是本机的调用方使用。切换时不能沿用另一台机器的路径。 */
    async prepareLocalExecutionWorkspace(
      source:
        | { type: 'newProject'; cwd: string }
        | { type: 'newStandalone' }
        | { type: 'localThread' | 'switchToLocal'; threadId: string },
    ): Promise<PreparedExecutionWorkspace> {
      let target: PrepareExecutionTarget;
      switch (source.type) {
        case 'newStandalone':
          target = { type: 'localStandalone' };
          break;
        case 'newProject':
          target = { type: 'local', workspace: { type: 'path', path: source.cwd } };
          break;
        case 'localThread':
          // 已有本机会话以宿主当前目录为准，不能用客户端持久化的旧绝对路径覆盖它。
          target = { type: 'localThread', threadId: source.threadId };
          break;
        case 'switchToLocal': {
          const saved = workspaceRepository.get(source.threadId);
          const cwd = saved?.environmentId === LOCAL_EXECUTION_ENVIRONMENT_ID ? saved.cwd : null;
          target = { type: 'local', workspace: workspaceRequest(cwd) };
          break;
        }
      }
      const workspace = preparedWorkspace(await prepareWorkspace(target, m.execution_environment_local()));
      if (source.type === 'newStandalone' || source.type === 'newProject') await prepareTermux();
      return workspace;
    },
    retainLocalExecutionWorkspace,
    /** 持久化目录选择，不把它当作连接仍可用的证明。 */
    retainThreadExecutionWorkspace(threadId: string, binding: ExecutionEnvironmentBinding) {
      workspaceRepository.set(threadId, { environmentId: binding.environmentId, cwd: binding.cwd });
      client.updateSessionExecutionEnvironment(threadId, binding.environmentId);
    },
    forgetThreadExecutionWorkspace(threadId: string) {
      workspaceRepository.remove(threadId);
    },
    prepareExecutionEnvironment,
    /** 用户手动重连：结果只写回会话状态，失败不再向调用方抛出。 */
    async reconnectThreadExecutionEnvironment(threadId: string) {
      const destination = { type: 'thread', threadId } as const;
      // 会话已不再使用外部环境时，残留的连接状态没有可重连的对象。
      if (!selections.selected(destination)) {
        client.updateSessionEnvironmentConnection(threadId, null);
        return;
      }
      await prepareExecutionEnvironment(destination).catch(() => undefined);
    },
  };
}

export type ExecutionProvidersApi = ReturnType<typeof createExecutionProvidersApi>;
