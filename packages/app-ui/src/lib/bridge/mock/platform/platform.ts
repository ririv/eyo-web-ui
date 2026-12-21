import { interactionId } from '../../../interactions';
import mobileMethods from '$lib/bridge/mobilePlatformMethods.generated';
import type { PickComposerAttachmentResult } from '$lib/bridge/mobilePlatformRpc';
import examplePhoto from '../assets/example-photo.jpg?inline';
import { MOCK_OUTSIDE_PREVIEW_PATH } from '../files/filePreview';
import { parseWaylandInputMode, WAYLAND_INPUT_MODE_METHOD, type WaylandInputMode } from '$lib/android/waylandInput';
import { OPEN_REMOTE_DESKTOP_PICKER, REMOTE_DESKTOP_CAPABILITY, vncFeatureDisabledError } from '$lib/android/remoteDesktop';
import { BuildFeature, isFeatureEnabled } from '$lib/developmentFeatures';
import { BridgeRpcError } from '../../../appServer/runtime/rpc-error';
import { MockPhoneControl } from './phoneControl';
import { createMockPhoneControlHistory } from '../fixtures/phoneControlHistory';
import { MOCK_REMOTE_WORKSPACE } from '../fixtures/remoteWorkspace';
import {
  PHONE_CONTROL_HISTORY_CLEAR_METHOD,
  PHONE_CONTROL_HISTORY_METHOD,
  PHONE_CONTROL_HISTORY_SET_ENABLED_METHOD,
} from '$lib/android/phoneControlHistory';
import { PHONE_CONTROL_APPROVAL_METHOD } from '$lib/android/phoneControlApproval';
import {
  HOST_INTERACTION_CHANGED,
  RESTORE_INTERACTIONS_METHOD,
  type HostInteractionEnvelope,
} from '$lib/hostInteractionSnapshot';
import { MockSystemPermissions } from './systemPermissions';
import { MockFloatingAssistant } from './floatingAssistant';
import { MockTermuxIntegration } from './termuxIntegration';
import {
  HOST_EXECUTION_APPROVAL_METHOD,
  type PendingExecutionApproval,
  type HostExecutionBinding,
} from '../../../executionProviders/sshExecutionApproval';
import { MOCK_PREVIEW_SSH_SYSTEMS, MOCK_SSH_PROFILE, MockSshStorage } from './sshStorage';
import { SSH_STORAGE_METHOD, type SshStorageRequest } from '../../../executionProviders/sshStorageApi';
import {
  PREPARE_EXECUTION_ENVIRONMENT_METHOD,
  SSH_CONNECT_CONFIGURED_METHOD,
  SSH_CONNECT_METHOD,
  SSH_VERIFY_HOST_METHOD,
  type ConnectSshExecutionProviderRequest,
  type PrepareExecutionOutcome,
  type PrepareExecutionTarget,
  type VerifySshHostRequest,
} from '../../../appServer/api/execution-providers';
import { randomId } from '@ririv/shared-kit';
import type { InteractionReference } from '../../../appServer/runtime/reconcile-interactions';
import { sharedMessageStore } from '../../../stores/sharedMessageStore.svelte';
import * as m from '../../../paraglide/messages.js';
import { mockPendingInteractions } from '../interactions/interactions';
import { type SessionStatePayload, type SessionSnapshot } from '../../../types';
import { mockRpcRoutes, mockStringParam, type MockNotify } from '../rpc';
import {
  MOCK_DIRECTORY_TREES,
  MOCK_SSH_DIRECTORY_TREE,
  MOCK_DIRECTORY_DEFAULT_PATHS,
  MOCK_SSH_DEFAULT_PATH,
  MOCK_STANDALONE_ROOT,
  mockDirectoryListing,
} from '../files/files';

export class MockPlatform {
  private waylandInputMode: WaylandInputMode = 'simulatedTouchscreen';

  private phoneControlHistory = createMockPhoneControlHistory(Date.now());

  private phoneControlHistoryEnabled = true;

  private readonly sshStorage = new MockSshStorage([MOCK_SSH_PROFILE]);

  private systemPermissions = new MockSystemPermissions();

  filesAccessGranted() {
    return this.systemPermissions.granted('files');
  }

  private floatingAssistant = new MockFloatingAssistant(() =>
    this.systemPermissions.granted('overlay'),
  );

  private phoneControl = new MockPhoneControl(() =>
    this.systemPermissions.granted('accessibility'),
  );

  private termuxIntegration = new MockTermuxIntegration();

  private executionTurnPreviews = new Map<
    string,
    { pending: PendingExecutionApproval; running: boolean; previousTurnId: string | null }
  >();

  private executionBindingPreviews = new Map<string, HostExecutionBinding>();

  private connectedEnvironmentIds = new Set<string>([MOCK_REMOTE_WORKSPACE.environmentId]);

  constructor(
    private readonly getSessions: () => SessionSnapshot,
    private readonly updateSession: (
      patch: Partial<SessionStatePayload>,
      threadId?: string | null,
    ) => void,
    private readonly notifyV2Listeners: MockNotify,
    private readonly threadCwd: (session: SessionStatePayload) => string,
  ) {}

  readonly rpc = mockRpcRoutes([
    [mobileMethods.openBrowser, (params) => {
      const url = new URL(mockStringParam(params, 'url'));
      if (url.protocol !== 'https:' && url.protocol !== 'http:') throw new TypeError('仅支持 HTTP(S) 链接');
      window.open(url.href, '_blank', 'noopener,noreferrer');
      return null;
    }],
    [mobileMethods.pickComposerAttachments, (params): PickComposerAttachmentResult => {
      switch (params?.source) {
        case 'photos':
        case 'capture':
          return { type: 'picked', attachments: [{ type: 'image', name: 'example-photo.jpg', url: examplePhoto }] };
        case 'file':
          return { type: 'picked', attachments: [{ type: 'file', name: 'preview.pdf', path: MOCK_OUTSIDE_PREVIEW_PATH }] };
        default: throw new TypeError('无效的附件来源');
      }
    }],
    [OPEN_REMOTE_DESKTOP_PICKER, () => {
      if (!isFeatureEnabled(BuildFeature.Vnc)) throw vncFeatureDisabledError();
      return {};
    }],
    [REMOTE_DESKTOP_CAPABILITY, () => {
      if (!isFeatureEnabled(BuildFeature.Vnc)) throw vncFeatureDisabledError();
      return { enabled: true };
    }],
    [WAYLAND_INPUT_MODE_METHOD, (params) => {
      switch (params?.action) {
        case 'read':
          return { mode: this.waylandInputMode };
        case 'set':
          this.waylandInputMode = parseWaylandInputMode(params.mode);
          return { mode: this.waylandInputMode };
        default:
          throw new TypeError('未知的 Wayland 输入设置操作');
      }
    }],
    [
      RESTORE_INTERACTIONS_METHOD,
      (params) => {
        const threadIds = [...new Set(params?.threadIds as string[])];
        const hostRequests: HostInteractionEnvelope[] = [];
        const executionBindings: Array<HostExecutionBinding & { threadId: string }> = [];
        for (const threadId of threadIds) {
          const execution = this.executionTurnPreviews.get(threadId)?.pending;
          const phone = this.phoneControl.pendingApproval(threadId);
          const binding = this.executionBindingPreviews.get(threadId);
          if (execution)
            hostRequests.push({
              kind: 'executionApproval',
              threadId,
              requestId: execution.requestId,
              payload: execution,
            });
          if (phone)
            hostRequests.push({
              kind: 'phoneControlApproval',
              threadId,
              requestId: phone.requestId,
              payload: phone,
            });
          if (binding) executionBindings.push({ threadId, ...binding });
        }
        return {
          requests: mockPendingInteractions(this.getSessions(), threadIds),
          hostRequests,
          executionBindings,
        };
      },
    ],
    [
      'ext/interaction/check',
      (params) => {
        // Mock 不分配额外的 JSON-RPC 请求编号，以卡片 ID 表示请求身份。
        const requests = params?.requests as InteractionReference[];
        return {
          resolved: requests.filter(({ threadId, requestId }) => {
            const session = this.getSessions()[threadId];
            return (
              !session ||
              !session.pendingInteractions.map(interactionId).includes(requestId as string)
            );
          }),
        };
      },
    ],
    [
      'i-mock/executionEnvironment/requestApproval',
      (params) => {
        const threadId = mockStringParam(params, 'threadId');
        const target = mockStringParam(params, 'target');
        if (target !== 'ssh' && target !== 'verifiedSsh')
          throw new Error('未知的 Mock SSH 连接场景');
        const session = this.getSessions()[threadId];
        if (!session || this.executionTurnPreviews.has(threadId))
          throw new Error('Mock 会话不可用于 SSH 连接预览');
        const turnId = randomId();
        const requestId = randomId();
        const passwordStatus = this.sshStorage.passwordStatus(MOCK_SSH_PROFILE.id);
        const profile = this.sshStorage.previewProfile(MOCK_SSH_PROFILE.id) ?? MOCK_SSH_PROFILE;
        const fingerprint = 'SHA256:V1NFbW9ja1NzaEhvc3RLZXlGaW5nZXJwcmludA';
        this.executionTurnPreviews.set(threadId, {
          pending: {
            requestId,
            threadId,
            turnId,
            request: {
              type: 'connect',
              bindCurrentThread: true,
              profile: {
                ...profile,
                username: passwordStatus.type === 'saved' ? profile.username : null,
              },
              passwordStatus,
              verification:
                target === 'verifiedSsh'
                  ? { type: 'ready', verification: { type: 'sha256Fingerprint', fingerprint } }
                  : {
                      type: 'confirmFirstUse',
                      observed: {
                        host: MOCK_SSH_PROFILE.host,
                        port: MOCK_SSH_PROFILE.port,
                        algorithm: 'ssh-ed25519',
                        sha256Fingerprint: fingerprint,
                      },
                    },
            },
          },
          running: session.agentTurnRunning,
          previousTurnId: session.currentTurnId,
        });
        this.updateSession({ agentTurnRunning: true, currentTurnId: turnId }, threadId);
        this.notifyV2Listeners(HOST_INTERACTION_CHANGED, { threadId });
        return { requestId };
      },
    ],
    [
      HOST_EXECUTION_APPROVAL_METHOD,
      (params) => {
        const threadId = mockStringParam(params, 'threadId');
        const preview = this.executionTurnPreviews.get(threadId);
        const binding = this.executionBindingPreviews.get(threadId);
        if (params?.type === 'acknowledgeBinding') {
          if (params.revision === binding?.revision) this.executionBindingPreviews.delete(threadId);
          return {};
        }
        if (params?.type !== 'decide' || !preview || preview.pending.requestId !== params.requestId)
          throw new Error('执行环境确认已结束');
        if (this.getSessions()[threadId]?.currentTurnId !== preview.pending.turnId)
          throw new Error('发起确认的轮次已结束');
        const decision =
          params.decision as import('../../../executionProviders/sshExecutionApproval').SshExecutionApprovalDecision;
        const prompt = preview.pending.request;
        if (decision.type === 'connect' && decision.username?.trim()) {
          if (
            decision.authentication.type === 'savedPassword' &&
            decision.username.trim() !== prompt.profile.username
          )
            throw new Error('SSH 认证目标已变化，请重新输入密码');
          const { id, ...profile } = prompt.profile;
          if (this.sshStorage.previewProfile(id))
            this.sshStorage.handle({
              type: 'updateProfile',
              id,
              profile: { ...profile, username: decision.username.trim() },
            });
          this.sshStorage.recordSuccessfulPassword(id, decision.authentication);
          const environmentId = `ssh:${MOCK_SSH_PROFILE.id}`;
          const cwd = '/Users/demo';
          this.connectedEnvironmentIds.add(environmentId);
          this.executionBindingPreviews.set(threadId, {
            revision: randomId(),
            cwd: 'file:///Users/demo',
            provider: {
              environmentId,
              id: environmentId,
              displayName: 'Demo SSH',
              cwd,
              shellName: 'zsh',
              shellPath: '/bin/zsh',
              executorVersion: '0.0.0-mock',
              platformOs: 'macos',
              reconnect: { type: 'manual' },
            },
          });
        } else if (decision.type !== 'decline') {
          throw new Error('确认答复不匹配');
        }
        this.updateSession(
          { agentTurnRunning: preview.running, currentTurnId: preview.previousTurnId },
          threadId,
        );
        this.executionTurnPreviews.delete(threadId);
        this.notifyV2Listeners(HOST_INTERACTION_CHANGED, { threadId });
        return {};
      },
    ],
    [
      MOCK_PREVIEW_SSH_SYSTEMS,
      () => {
        const providers = this.sshStorage.previewSystems();
        for (const provider of providers) this.connectedEnvironmentIds.add(provider.environmentId);
        return providers;
      },
    ],
    [
      'i-mock/sshStorage/previewSavedPassword',
      () => {
        return this.sshStorage.previewSavedPassword();
      },
    ],
    [
      SSH_STORAGE_METHOD,
      (params) => {
        return this.sshStorage.handle(params as SshStorageRequest);
      },
    ],
    [
      PREPARE_EXECUTION_ENVIRONMENT_METHOD,
      async (params) => {
        const target = params as PrepareExecutionTarget;
        const environmentId = 'environmentId' in target ? target.environmentId : 'local';
        let result: PrepareExecutionOutcome;
        if (target.type === 'localStandalone') {
          const cwd = `${MOCK_STANDALONE_ROOT}/${randomId()}`;
          result = { type: 'ready', environmentId, cwd, runtimeWorkspaceRoots: [cwd] };
        } else if (target.type === 'ssh' && !this.connectedEnvironmentIds.has(environmentId)) {
          result = { type: 'needsSshCredentials' };
        } else if (
          target.type === 'platformProvider' &&
          (!this.termuxIntegration.installed ||
            target.providerId !== 'local:termux' ||
            environmentId !== 'local:termux')
        ) {
          result = { type: 'unavailable', reason: '模拟平台执行环境不可用' };
        } else {
          const key = environmentId === 'local' ? '' : environmentId;
          const tree = target.type === 'ssh' ? MOCK_SSH_DIRECTORY_TREE : MOCK_DIRECTORY_TREES[key];
          const defaultPath =
            target.type === 'ssh' ? MOCK_SSH_DEFAULT_PATH : MOCK_DIRECTORY_DEFAULT_PATHS[key];
          const session =
            target.type === 'localThread' ? this.getSessions()[target.threadId] : null;
          const cwd =
            target.type === 'localThread'
              ? session && this.threadCwd(session)
              : target.workspace.type === 'default'
                ? defaultPath
                : (target.workspace.path ?? defaultPath);
          if (!cwd) {
            result = { type: 'unavailable', reason: '模拟环境没有工作目录' };
          } else if (!cwd.startsWith('/') || cwd.includes('\0')) {
            result = {
              type: 'directoryUnavailable',
              path: cwd,
              reason: '模拟工作目录必须是绝对路径',
            };
          } else {
            if (
              target.type === 'platformProvider' &&
              !this.connectedEnvironmentIds.has(environmentId)
            ) {
              await new Promise((resolve) => setTimeout(resolve, 350));
              this.connectedEnvironmentIds.add(environmentId);
            }
            if (target.type !== 'localThread' && target.workspace.type === 'browse') {
              result =
                tree && Object.hasOwn(tree, cwd)
                  ? { type: 'directory', environmentId, listing: mockDirectoryListing(tree, cwd) }
                  : { type: 'directoryUnavailable', path: cwd, reason: '模拟目录不存在' };
            } else {
              result = { type: 'ready', environmentId, cwd, runtimeWorkspaceRoots: [cwd] };
            }
          }
        }
        return result;
      },
    ],
    [
      'i-mock/phoneControl/requestApproval',
      (params) => {
        const threadId = mockStringParam(params, 'threadId');
        if (!this.getSessions()[threadId]) throw new Error('请先打开一个 Mock 会话');
        const result = this.phoneControl.requestApproval(
          threadId,
          params?.source,
          mockStringParam(params, 'scenario'),
        );
        this.notifyV2Listeners(HOST_INTERACTION_CHANGED, { threadId });
        return result;
      },
    ],
    [
      PHONE_CONTROL_APPROVAL_METHOD,
      (params) => {
        const threadId = mockStringParam(params, 'threadId');
        const result = this.phoneControl.approval(threadId, params);
        if (params?.type === 'decide') {
          this.notifyV2Listeners(HOST_INTERACTION_CHANGED, { threadId });
          const choice =
            params.decision === 'accept' ? m.phone_control_approval_allow() : m.common_cancel();
          sharedMessageStore.info(m.mock_approval_result({ choice }));
        }
        return result;
      },
    ],
    [
      [
        PHONE_CONTROL_HISTORY_METHOD,
        PHONE_CONTROL_HISTORY_SET_ENABLED_METHOD,
        PHONE_CONTROL_HISTORY_CLEAR_METHOD,
      ],
      (params, method) => {
        if (method === PHONE_CONTROL_HISTORY_SET_ENABLED_METHOD) {
          if (typeof params?.enabled !== 'boolean') throw new Error('缺少记录开关值');
          this.phoneControlHistoryEnabled = params.enabled;
        } else if (method === PHONE_CONTROL_HISTORY_CLEAR_METHOD) {
          this.phoneControlHistory = [];
        }
        const beforeId = method === PHONE_CONTROL_HISTORY_METHOD ? params?.beforeId : null;
        if (
          beforeId !== null &&
          (typeof beforeId !== 'number' || !Number.isSafeInteger(beforeId) || beforeId <= 0)
        )
          throw new Error('手机操控记录游标无效');
        const rows = this.phoneControlHistory.filter(
          ({ id }) => beforeId === null || id < beforeId,
        );
        const entries = rows.slice(0, 50);
        return {
          enabled: this.phoneControlHistoryEnabled,
          entries,
          nextCursor: rows.length > entries.length ? entries.at(-1)!.id : null,
        };
      },
    ],
    [
      { prefix: 'i-platform/phoneControl/' },
      (params, method) => {
        return this.phoneControl.handle(method.slice('i-platform/phoneControl/'.length), params);
      },
    ],
    [
      'i-platform/floatingAssistant',
      (params) => {
        return this.floatingAssistant.handle(params);
      },
    ],
    [
      { prefix: 'i-platform/systemPermissions/' },
      (params, method) => {
        return this.systemPermissions.handle(
          method.slice('i-platform/systemPermissions/'.length),
          params,
        );
      },
    ],
    [
      { prefix: 'i-platform/termux/' },
      async (_params, method) => {
        return await this.termuxIntegration.handle(method.slice('i-platform/termux/'.length));
      },
    ],
    [
      'i-mock/termuxIntegration/set',
      (params) => {
        this.termuxIntegration.setScenario(mockStringParam(params, 'scenario'));
        return null;
      },
    ],
    [
      'i-mock/systemPermissions/set',
      (params) => {
        this.systemPermissions.setScenario(mockStringParam(params, 'scenario'));
        return null;
      },
    ],
    [
      'i-mock/phoneControl/set',
      (params) => {
        this.phoneControl.setScenario(mockStringParam(params, 'scenario'));
        return null;
      },
    ],
    [
      'ext/executionEnvironment/platformProviders',
      () => {
        return {
          availability: 'available',
          // 与 Android 宿主一致：未安装 Termux 时不报告这个执行环境。
          providers: this.termuxIntegration.installed
            ? [
                {
                  id: 'local:termux',
                  displayName: 'Termux',
                  environmentId: 'local:termux',
                },
              ]
            : [],
        };
      },
    ],
    [
      SSH_CONNECT_CONFIGURED_METHOD,
      async (params) => {
        const result = await this.sshStorage.connectConfigured(
          mockStringParam(params, 'profileId'),
        );
        if (result.type === 'connected')
          this.connectedEnvironmentIds.add(result.provider.environmentId);
        return result;
      },
    ],
    [
      SSH_CONNECT_METHOD,
      async (params) => {
        const provider = await this.sshStorage.connectSaved(
          params as ConnectSshExecutionProviderRequest,
        );
        this.connectedEnvironmentIds.add(provider.environmentId);
        return provider;
      },
    ],
    [
      SSH_VERIFY_HOST_METHOD,
      async (params) => {
        return await this.sshStorage.verifyHost(params as VerifySshHostRequest);
      },
    ],
    [
      'environment/info',
      (params) => {
        const environmentId = mockStringParam(params, 'environmentId');
        if (environmentId !== 'local') {
          throw new BridgeRpcError({
            code: -32602,
            message: `unknown environment id \`${environmentId}\``,
          });
        }
        return {
          shell: { name: 'sh', path: '/system/bin/sh' },
          cwd: `file://${MOCK_DIRECTORY_DEFAULT_PATHS['']}`,
        };
      },
    ],
  ]);
}
