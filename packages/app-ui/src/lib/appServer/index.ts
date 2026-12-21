import * as m from '../paraglide/messages.js';
import { ExecutionEnvironmentUnavailableError } from './api/execution-providers';
import { randomId } from '@ririv/shared-kit';
import { createThreadExecutionWorkspaceRepository } from '../executionProviders/threadExecutionWorkspaceRepository';
import { createAccountApi, type AccountApi } from './api/account';
import { createConfigApi, type ConfigApi, type DirectoryListing } from './api/config';
import { createExecutionProvidersApi, type ExecutionProvidersApi } from './api/execution-providers';
import { createThreadApi, type ThreadApi } from './api/thread';
import { createProjectsApi, type ProjectItem, type ProjectsApi } from './api/projects';
import { BaseClient } from './base-client';
import { rootClient, setRootClient } from './runtime/root-client';
import { createSteeringMessages } from './runtime/steering-messages';
import {
  toProtocolThreadStart,
  toProtocolTurnStart,
  toProtocolUserInputs,
  toQueuedConversationTurn,
  type ConversationStart,
  type ComposerInput,
  type ConversationTurnSteer,
  type ConversationTurnSubmission,
  type QueuedConversationTurn,
  type ElicitationContent,
  type ElicitationMetadata,
} from '@ririv/codex-api-adapter';
import type { ApprovalKind } from '@ririv/agent-ui';
import {
  createExecutionEnvironmentSelections,
  type ExecutionEnvironmentDestination,
} from './runtime/execution-environments.svelte';
import { createExecutionEnvironmentSelectionRepository } from '../executionProviders/executionEnvironmentSelectionRepository';
import type {
  ExecutionEnvironmentBinding,
  PreparedExecutionWorkspace,
} from './api/execution-providers';

export { BRIDGE_CONTEXT_KEY } from './base-client';

type ConversationUiApi = ReturnType<typeof createConversationUiApi>;
type DirectoryBrowsingApi = ReturnType<typeof createDirectoryBrowsingApi>;
type TurnStartParams = Parameters<ThreadApi['turnStart']>[0];

export type BridgeClient = BridgeClientImpl &
  AccountApi &
  ThreadApi &
  ConfigApi &
  ProjectsApi &
  ExecutionProvidersApi &
  ConversationUiApi &
  DirectoryBrowsingApi;

type PrepareExecutionEnvironment = (
  destination: ExecutionEnvironmentDestination,
  cwd?: string | null,
) => Promise<ExecutionEnvironmentBinding | null>;

export type PreparedConversationTarget =
  | { type: 'local'; workspace: PreparedExecutionWorkspace }
  | { type: 'external'; binding: ExecutionEnvironmentBinding };

function environmentOverride(target: PreparedConversationTarget) {
  // 空数组关闭所有执行环境；缺省会保留服务端选择。两者都不表示选中本机。
  const { environmentId, cwd, runtimeWorkspaceRoots } =
    target.type === 'local' ? target.workspace : target.binding;
  return { environments: [{ environmentId, cwd, runtimeWorkspaceRoots }] };
}

export function createConversationUiApi(
  thread: ThreadApi,
  executionEnvironments: ReturnType<typeof createExecutionEnvironmentSelections>,
  prepareExecutionEnvironment: PrepareExecutionEnvironment,
  retainThreadExecutionWorkspace: (threadId: string, binding: ExecutionEnvironmentBinding) => void,
  localWorkspaces: Pick<
    ExecutionProvidersApi,
    'prepareLocalExecutionWorkspace' | 'retainLocalExecutionWorkspace'
  >,
) {
  const steeringMessages = createSteeringMessages();

  async function prepareTurnEnvironment(
    threadId: string,
  ): Promise<PreparedConversationTarget | { type: 'inherit' }> {
    const state = executionEnvironments.threadState(threadId);
    // 前端没有选择记录不等于本机。只在此分支让服务端继承。
    if (state.type === 'unknown') return { type: 'inherit' };
    if (state.selection === null) {
      const workspace = await localWorkspaces.prepareLocalExecutionWorkspace({
        type: state.type === 'pending' ? 'switchToLocal' : 'localThread',
        threadId,
      });
      return { type: 'local', workspace };
    }
    const binding = await prepareExecutionEnvironment({ type: 'thread', threadId });
    if (!binding) throw new Error('已选择外部环境，但没有准备好的绑定');
    return { type: 'external', binding };
  }

  async function startTurnWithEnvironment(
    threadId: string,
    buildParams: () => TurnStartParams | Promise<TurnStartParams>,
  ) {
    const target = await prepareTurnEnvironment(threadId);
    const params = await buildParams();
    if (target.type === 'inherit') {
      await thread.turnStart(params);
      return;
    }
    await thread.turnStart({ ...params, ...environmentOverride(target) });
    if (target.type === 'local') {
      localWorkspaces.retainLocalExecutionWorkspace(params.threadId, target.workspace.cwd);
    } else {
      retainThreadExecutionWorkspace(params.threadId, target.binding);
    }
    executionEnvironments.applied(
      params.threadId,
      target.type === 'external' ? target.binding : null,
    );
  }

  function assertNoPendingEnvironment(threadId: string) {
    if (executionEnvironments.threadState(threadId).type === 'pending') {
      throw new ExecutionEnvironmentUnavailableError(m.execution_environment_pending_send());
    }
  }

  async function listQueuedConversationTurns(threadId: string) {
    const queued: QueuedConversationTurn[] = [];
    let cursor: string | null = null;
    do {
      const response = await thread.threadQueueList({ threadId, cursor, limit: 100 });
      queued.push(...response.data.map(toQueuedConversationTurn));
      cursor = response.nextCursor;
    } while (cursor !== null);
    return queued;
  }

  return {
    steeringMessages,

    /** 点击发送时立即捕获环境和目录，后续异步准备不再读取草稿选择。 */
    async prepareConversationTarget(
      cwd: string | null,
      project?: ProjectItem,
    ): Promise<PreparedConversationTarget> {
      const destination = { type: 'nextThread' } as const;
      const binding = await prepareExecutionEnvironment(destination, cwd);
      if (project && (binding?.environmentId ?? null) !== project.environmentId) {
        throw new ExecutionEnvironmentUnavailableError(m.workspace_environment_unavailable());
      }
      if (binding) return { type: 'external', binding };
      return {
        type: 'local',
        workspace: await localWorkspaces.prepareLocalExecutionWorkspace(
          cwd === null ? { type: 'newStandalone' } : { type: 'newProject', cwd },
        ),
      };
    },

    /** 创建界面会话，协议默认项由适配器统一补齐。 */
    async startConversation(
      input: Omit<ConversationStart, 'cwd'>,
      target: PreparedConversationTarget,
      project?: ProjectItem,
    ) {
      const binding = target.type === 'external' ? target.binding : null;
      /**
       * 选了非本机环境时，顶层 cwd 必须让位给 environments[0].cwd。
       *
       * 顶层 cwd 描述的是本进程的目录，而会话实际跑在 binding 指向的机器上；
       * 两者同时出现会让本机路径被当成远端路径解释。
       */
      const threadStart = toProtocolThreadStart({
        ...input,
        cwd: target.type === 'local' ? target.workspace.cwd : null,
      });
      const response = await thread.threadStart({
        ...threadStart,
        ...environmentOverride(target),
        ...(project ? { projectId: project.id } : {}),
      });
      if (binding) {
        executionEnvironments.bindNextThread(response.thread.id, binding);
        retainThreadExecutionWorkspace(response.thread.id, binding);
      }
      if (target.type === 'local') {
        localWorkspaces.retainLocalExecutionWorkspace(response.thread.id, target.workspace.cwd);
      }
      executionEnvironments.applied(response.thread.id, binding);
      return { threadId: response.thread.id };
    },

    /** 提交一轮界面输入，不向组件暴露 turn/start 参数。 */
    submitConversationTurn(
      submission: ConversationTurnSubmission,
    ): Promise<void> {
      return startTurnWithEnvironment(submission.threadId, async () => {
        const context = await thread.threadModelContext(submission.threadId);
        const params = toProtocolTurnStart(submission, context.collaborationMode);
        // 正在替换线程模型时，不能把上一模型写进协作模式覆盖。
        if (params.collaborationMode && context.next) throw new Error('请先完成下一轮模型切换');
        return params;
      });
    },

    steerConversationTurn(
      submission: ConversationTurnSteer,
    ): Promise<void> {
      assertNoPendingEnvironment(submission.threadId);
      const clientId = submission.clientUserMessageId ?? randomId();
      const input = toProtocolUserInputs(submission.input);
      return thread.turnSteer(
        submission.threadId, submission.expectedTurnId, input, clientId,
      ).then(({ turnId }) => {
        steeringMessages.accept(submission.threadId, turnId, clientId, input);
      });
    },

    queueConversationTurn(threadId: string, input: ComposerInput[], clientUserMessageId = randomId()) {
      assertNoPendingEnvironment(threadId);
      return thread
        .threadQueueAdd({
          threadId,
          input: toProtocolUserInputs(input),
          clientUserMessageId,
        })
        .then((response) => toQueuedConversationTurn(response.queuedSubmission));
    },

    listQueuedConversationTurns,

    updateQueuedConversationTurn(
      threadId: string,
      queuedSubmissionId: string,
      input: ComposerInput[],
    ) {
      return thread
        .threadQueueUpdate({
          threadId,
          queuedSubmissionId,
          input: toProtocolUserInputs(input),
        })
        .then((response) => toQueuedConversationTurn(response.queuedSubmission));
    },

    deleteQueuedConversationTurn(threadId: string, queuedSubmissionId: string) {
      return thread.threadQueueDelete({ threadId, queuedSubmissionId });
    },

    reorderQueuedConversationTurns(threadId: string, queuedSubmissionIds: string[]) {
      return thread.threadQueueReorder({ threadId, queuedSubmissionIds });
    },

    continueConversationTurn(threadId: string): Promise<void> {
      return startTurnWithEnvironment(threadId, () => ({ threadId, input: [] }));
    },
  };
}

/**
 * 浏览目录横跨「文件系统」和「执行环境」两块能力，所以单独组合在这里。
 *
 * 它存在的理由是：列目录必须发生在目标机器上，而那台机器可能还没连上。
 * 把「按需连接」藏在这一层，调用方只需要说明要浏览哪个 destination 的目录。
 */
export function createDirectoryBrowsingApi(
  config: ConfigApi,
  executionProviders: ExecutionProvidersApi,
) {
  return {
    /**
     * 列出目标执行环境上的目录，必要时先把那个环境连上。
     *
     * `path` 为空时由环境自己决定从哪开始——本机是进程 cwd，远端是登录目录。
     */
    async browseWorkingDirectory(
      destination: ExecutionEnvironmentDestination,
      path?: string,
    ): Promise<DirectoryListing> {
      const selection = executionProviders.selectedExecutionEnvironment(destination);
      if (!selection) return config.readDirectory(null, path);
      return executionProviders.browseExternalWorkingDirectory(selection, path ?? null);
    },
  };
}

/**
 * 业务 API 是组合到根客户端实例上的；开发态热更新会保留实例，因此安装过程必须可重复执行。
 */
const metadataSubscriptions = new WeakMap<BaseClient, () => void>();

function installBridgeApis(client: BridgeClientImpl): BridgeClient {
  const thread = createThreadApi(client);
  const executionEnvironments = createExecutionEnvironmentSelections(
    createExecutionEnvironmentSelectionRepository(localStorage),
  );
  const config = createConfigApi(client);
  const executionProviders = createExecutionProvidersApi(
    client,
    executionEnvironments,
    createThreadExecutionWorkspaceRepository(localStorage),
  );
  metadataSubscriptions.get(client)?.();
  metadataSubscriptions.set(
    client,
    client.onSessionDeleted((threadId) => {
      executionProviders.forgetThreadExecutionWorkspace(threadId);
      executionEnvironments.forget(threadId);
    }),
  );
  Object.assign(
    client,
    createAccountApi(client),
    createProjectsApi(client),
    thread,
    config,
    executionProviders,
    createConversationUiApi(
      thread,
      executionEnvironments,
      (destination, cwd) => executionProviders.prepareExecutionEnvironment(destination, cwd),
      (threadId, binding) => executionProviders.retainThreadExecutionWorkspace(threadId, binding),
      executionProviders,
    ),
    createDirectoryBrowsingApi(config, executionProviders),
  );
  return client as BridgeClient;
}

/**
 * 最终聚合而成的 Bridge 客户端类。
 * 业务能力通过 api/* 组合进来，避免把无关领域串成继承链。
 */
class BridgeClientImpl extends BaseClient {
  // --- 状态与便利方法 ---

  refreshState() {
    if (this.sessionSnapshot) this.notify(this.sessionSnapshot);
  }
  getSessionSnapshot() {
    return this.sessionSnapshot;
  }

  thread(threadId: string) {
    return new ThreadHandle(this as unknown as BridgeClient, threadId);
  }
}

/**
 * 便利类：处理单个会话的操作
 */
export class ThreadHandle {
  constructor(
    private readonly bridge: BridgeClient,
    public readonly threadId: string,
  ) {}

  sendMessage(text: string) {
    this.bridge.sendMessage(this.threadId, text);
  }
  approveCommand(id: string, kind: ApprovalKind, scope?: 'turn' | 'session') {
    this.bridge.approveCommand(this.threadId, id, kind, scope);
  }
  denyCommand(id: string, kind: ApprovalKind) {
    this.bridge.denyCommand(this.threadId, id, kind);
  }
  respondUserInput(id: string, responseJson: string, resolution: 'answered' | 'cancelled') {
    this.bridge.respondUserInput(this.threadId, id, responseJson, resolution);
  }
  resolveElicitation(
    requestId: string,
    decision: 'accept' | 'decline' | 'cancel',
    content?: ElicitationContent,
    meta?: ElicitationMetadata,
  ) {
    this.bridge.resolveElicitation(this.threadId, requestId, decision, content, meta);
  }
  loadHistory(beforeCursor: string, limit?: number) {
    return this.bridge.loadHistory(this.threadId, beforeCursor, limit);
  }
  archive() {
    return this.bridge.threadArchive(this.threadId);
  }
  compact() {
    return this.bridge.threadCompactStart(this.threadId);
  }
  revert(beforeTurnId: string) {
    return this.bridge.threadRevert(this.threadId, beforeTurnId);
  }
  backgroundTerminalsClean() {
    return this.bridge.threadBackgroundTerminalsClean(this.threadId);
  }
  backgroundTerminalsTerminate(processId: string) {
    return this.bridge.threadBackgroundTerminalsTerminate(this.threadId, processId);
  }
}

/**
 * 创建根客户端的快捷工厂方法
 */
export function createRootBridgeClient(): BridgeClient {
  if (rootClient) return installBridgeApis(rootClient as BridgeClientImpl);
  const client = installBridgeApis(new BridgeClientImpl());
  setRootClient(client);
  return client;
}
