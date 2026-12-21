import {
  buildTextInput,
  type AppServerInitializeParams,
  type AppServerInitializeResponse,
  type AppServerThreadLoadedListResponse,
  type AppServerThreadResumeParams,
  type AppServerThreadResumeResponse,
  type AppServerThreadStartParams,
  type AppServerTurnStartParams,
} from '@ririv/codex-api';
import { safeErrorKind } from '@ririv/shared-kit';
import {
  toProtocolElicitationResponse,
  type ElicitationContent,
  type ElicitationMetadata,
} from '@ririv/codex-api-adapter';
import {
  buildJsonRpcRequest,
  buildJsonRpcResponse,
  isJsonRpcMessage,
  normalizeJsonRpcId,
  type JsonRpcId,
  type JsonRpcMessage,
  type JsonRpcNotification,
} from '@ririv/codex-api/jsonrpc';
import { isMock } from '$lib/bridge/mockMode';
import MOBILE_PLATFORM_RPC from '$lib/bridge/mobilePlatformMethods.generated';
import type { SessionSnapshot } from '$lib/types';
import { TransportManager } from '$lib/bridge/transport';
import type { NativeBridge } from '$lib/bridge/types';
import {
  applySystemDirectoryPickerAvailability,
  resetSystemDirectoryPickerAvailability,
  supportsSystemDirectoryPicker,
  SYSTEM_DIRECTORY_PICKER_AVAILABILITY,
} from '$lib/bridge/systemDirectoryPicker';
import { safeParse } from '$lib/bridge/util';
import { ApprovalKind } from '@ririv/agent-ui';
import { routeV2Notification, runWhenRootClientReady } from './notification-router';
import {
  applyHostImeAnimation, startHostImeTransition, type HostImeAnimationDetail, type HostImeTransition,
} from '$lib/viewport/hostIme';
import { agentViewport } from '$lib/viewport/agentViewport.svelte';
import { applyNativeEditorNotification } from '$lib/bridge/nativeEditor.svelte';
import {
  applySystemTextSelectionToolbarNotification,
  TEXT_SELECTION_TOOLBAR_AVAILABLE,
  TEXT_SELECTION_TOOLBAR_FINISHED,
} from '$lib/bridge/systemTextSelectionToolbar.svelte';
import { applyFloatingChatEvent } from '$lib/bridge/nativeFloatingChat';
import { phoneFloating } from '$lib/bridge/phoneFloating.svelte';
import { sharedMessageStore } from '$lib/stores/sharedMessageStore.svelte';
import { BridgeConnectionPhase, bridgeConnection } from '$lib/stores/bridgeConnection.svelte';
import * as m from '$lib/paraglide/messages.js';
import {
  nextJsonRpcId,
  pendingReplies,
  approvalResponse,
  rejectBackendRepliesOnDisconnect,
  respondPendingApproval,
  respondPendingElicitation,
  respondPendingUserInput,
} from './pending';
import { BridgeRpcError } from './rpc-error';
import { WAYLAND_INPUT_MODE_METHOD } from '$lib/android/waylandInput';
import { OPEN_REMOTE_DESKTOP_PICKER, REMOTE_DESKTOP_CAPABILITY, vncFeatureDisabledError } from '$lib/android/remoteDesktop';
import { BuildFeature, isFeatureEnabled } from '$lib/developmentFeatures';
import { openThreadSearchRequest, type ThreadSearchPartial } from './thread-search';
import type { ThreadSearchParams } from '@ririv/codex-api/generated/v2/ThreadSearchParams';
import type { AppServerThreadSearchResponse } from '@ririv/codex-api';
import { handleServerRequest as handleServerRequestByDomain } from './server-requests';
import {
  clearPendingApproval,
  rootClient,
  withRootClient,
  resolveUserInputRequest,
  clearPendingInteraction,
} from './root-client';

export { normalizeJsonRpcId };

function routeMockNotification(method: string, params: Record<string, unknown>) {
  if (method === 'host/agentViewport') {
    agentViewport.applyHostNotification(params);
    return;
  }
  routeV2Notification(method, params);
}

type HostPlatformRpcMethod =
  | typeof WAYLAND_INPUT_MODE_METHOD
  | typeof OPEN_REMOTE_DESKTOP_PICKER
  | typeof REMOTE_DESKTOP_CAPABILITY
  | 'i-platform/appServer/retryStartup'
  | 'i-platform/editor'
  | 'i-platform/phoneControl/status'
  | 'i-platform/phoneControl/history/list'
  | 'i-platform/phoneControl/approval'
  | 'i-platform/phoneControl/authorize'
  | 'i-platform/phoneControl/select'
  | 'i-platform/phoneControl/accessibility/setEnabled'
  | 'i-platform/phoneControl/adb/pair'
  | 'i-platform/phoneControl/adb/openSettings'
  | 'i-platform/phoneControl/shizuku/connect'
  | 'i-platform/phoneControl/shizuku/disconnect'
  | 'i-platform/systemPermissions/status'
  | 'i-platform/systemPermissions/grant'
  | 'i-platform/floatingAssistant'
  | 'i-platform/termux/status'
  | 'i-platform/termux/prepareSession'
  | 'i-platform/termux/grant'
  | 'i-platform/termux/verify'
  | 'i-platform/termux/open'
  | 'i-platform/termux/install'
  | 'i-platform/workspace/show'
  | 'i-platform/workspace/layout/set'
  | 'i-platform/workspace/panel/set'
  | 'i-platform/workspace/input-regions/set'
  | 'i-platform/workspace/browser/command'
  | 'i-platform/workspace/thread/select'
  | 'i-platform/workspace/thread/remove';

function isHostPlatformRpcMethod(method: string): method is HostPlatformRpcMethod {
  switch (method) {
    case WAYLAND_INPUT_MODE_METHOD:
    case OPEN_REMOTE_DESKTOP_PICKER:
    case REMOTE_DESKTOP_CAPABILITY:
    case 'i-platform/appServer/retryStartup':
    case 'i-platform/editor':
    case 'i-platform/phoneControl/status':
    case 'i-platform/phoneControl/history/list':
    case 'i-platform/phoneControl/approval':
    case 'i-platform/phoneControl/authorize':
    case 'i-platform/phoneControl/select':
    case 'i-platform/phoneControl/accessibility/setEnabled':
    case 'i-platform/phoneControl/adb/pair':
    case 'i-platform/phoneControl/adb/openSettings':
    case 'i-platform/phoneControl/shizuku/connect':
    case 'i-platform/phoneControl/shizuku/disconnect':
    case 'i-platform/systemPermissions/status':
    case 'i-platform/systemPermissions/grant':
    case 'i-platform/floatingAssistant':
    case 'i-platform/termux/status':
    case 'i-platform/termux/prepareSession':
    case 'i-platform/termux/grant':
    case 'i-platform/termux/verify':
    case 'i-platform/termux/open':
    case 'i-platform/termux/install':
      return true;
    case 'i-platform/workspace/show':
    case 'i-platform/workspace/layout/set':
    case 'i-platform/workspace/panel/set':
    case 'i-platform/workspace/input-regions/set':
    case 'i-platform/workspace/browser/command':
    case 'i-platform/workspace/thread/select':
    case 'i-platform/workspace/thread/remove':
      return true;
    default:
      return false;
  }
}

const mobilePlatformMethods: ReadonlySet<string> = new Set(Object.values(MOBILE_PLATFORM_RPC));

export abstract class BaseBridgeImpl implements NativeBridge {
  protected abstract sendPayload(payload: string): void;
  protected abstract sendPayloadWithReply<TResponse>(
    payload: string,
    id: JsonRpcId,
  ): Promise<TResponse>;

  sendMessage(threadId: string, text: string) {
    const params: AppServerTurnStartParams = {
      threadId,
      input: buildTextInput(text),
    };
    this.sendRequestNoReply('turn/start', params);
  }

  approveCommand(
    threadId: string,
    id: string,
    kind: ApprovalKind,
    actionId?: string,
  ) {
    const sent = respondPendingApproval(threadId, id, kind, (entry) =>
      this.sendResponse(
        entry.id,
        approvalResponse(
          entry,
          actionId ?? (kind === ApprovalKind.Permissions ? 'turn' : 'accept'),
        ),
      ),
    );
    if (sent === null) return;
    clearPendingApproval(threadId, id);
  }

  denyCommand(threadId: string, id: string, kind: ApprovalKind) {
    const sent = respondPendingApproval(threadId, id, kind, (entry) =>
      this.sendResponse(entry.id, approvalResponse(entry, 'decline')),
    );
    if (sent === null) return;
    clearPendingApproval(threadId, id);
  }

  listLoadedSessions(): Promise<string[]> {
    return this.sendRequest<AppServerThreadLoadedListResponse>('thread/loaded/list', {})
      .then((result) => result.data)
      .catch(() => []);
  }
  loadSession(threadId: string) {
    const params: AppServerThreadResumeParams = { threadId, excludeTurns: true };
    return this.sendRequest<AppServerThreadResumeResponse>('thread/resume', params);
  }
  createNewSession(path?: string) {
    const params: AppServerThreadStartParams = {
      cwd: path ?? null,
    };
    return this.sendRequest('thread/start', params);
  }
  loadUserEnv() {
    return this.sendRequest('ext/loadUserEnv', {}) as Promise<Record<string, string>>;
  }
  respondUserInput(
    threadId: string,
    id: string,
    responseJson: string,
    resolution: 'answered' | 'cancelled',
  ) {
    const parsed = safeParse(responseJson);
    const result = parsed && typeof parsed === 'object' ? parsed : { answers: {} };
    const requestId = respondPendingUserInput(threadId, id, (requestId) =>
      this.sendResponse(requestId, result),
    );
    if (requestId !== null) {
      const answerRecord =
        'answers' in result && result.answers && typeof result.answers === 'object'
          ? Object.fromEntries(
              Object.entries(result.answers).map(([questionId, value]) => {
                const answer =
                  value && typeof value === 'object' && 'answers' in value
                    ? (value as { answers?: unknown }).answers
                    : null;
                return [questionId, Array.isArray(answer) ? answer.map(String) : []];
              }),
            )
          : {};
      resolveUserInputRequest(threadId, id, resolution, answerRecord);
    }
  }
  resolveElicitation(
    threadId: string,
    requestId: string,
    decision: 'accept' | 'decline' | 'cancel',
    content: ElicitationContent = null,
    meta: ElicitationMetadata = null,
  ) {
    const response = toProtocolElicitationResponse(decision, content, meta);
    const localId = respondPendingElicitation(threadId, requestId, (id) =>
      this.sendResponse(id, response),
    );
    if (localId === null) {
      console.error(
        `[Bridge] missing pending MCP elicitation request threadId=${threadId} requestId=${requestId}`,
      );
      return;
    }

    clearPendingInteraction(threadId, 'elicitation', requestId);
  }
  supportsSystemDirectoryPicker() {
    return supportsSystemDirectoryPicker();
  }

  pickDirectory() {
    return this.callV2(MOBILE_PLATFORM_RPC.pickDirectory).then((value) => {
      if (typeof value === 'string') return value;
      if (value && typeof value === 'object' && 'path' in value) {
        const path = (value as { path?: unknown }).path;
        return typeof path === 'string' && path.length > 0 ? path : null;
      }
      return null;
    });
  }
  callV2<TResponse = unknown>(
    method: string,
    params?: Record<string, unknown>,
  ) {
    if ((method === OPEN_REMOTE_DESKTOP_PICKER || method === REMOTE_DESKTOP_CAPABILITY)
      && !isFeatureEnabled(BuildFeature.Vnc)) {
      return Promise.reject<TResponse>(vncFeatureDisabledError());
    }
    if (mobilePlatformMethods.has(method) || isHostPlatformRpcMethod(method)) {
      const id = nextJsonRpcId();
      return sendPlatformPayloadWithReply<TResponse>(
        buildJsonRpcRequest(id, method, params),
        id,
        (payload) => transportManager.sendPlatformRpc(payload),
      );
    }
    return this.sendRequest<TResponse>(method, params);
  }

  startThreadSearch(params: ThreadSearchParams, onPartial: ThreadSearchPartial) {
    const id = nextJsonRpcId();
    return openThreadSearchRequest(
      id,
      onPartial,
      () => this.sendRequest<AppServerThreadSearchResponse>('thread/search/stream', params, id),
      () => this.sendRequest('thread/search/stream/cancel', { requestId: id }),
    );
  }

  protected sendRequest<TResponse = unknown>(
    method: string,
    params?: Record<string, unknown>,
    id = nextJsonRpcId(),
  ) {
    const payload = buildJsonRpcRequest(id, method, params);
    return this.sendPayloadWithReply<TResponse>(payload, id);
  }
  protected sendRequestNoReply(method: string, params?: Record<string, unknown>) {
    const payload = buildJsonRpcRequest(nextJsonRpcId(), method, params);
    this.sendPayload(payload);
  }
  protected sendResponse(
    id: JsonRpcId,
    result?: unknown,
    error?: { code: number; message: string; data?: unknown },
  ) {
    const payload = buildJsonRpcResponse(id, result, error);
    transportManager.sendInteractionResponse(payload);
  }
}

class PortBridgeImpl extends BaseBridgeImpl {
  protected sendPayload(payload: string) {
    transportManager.sendBackendPort(payload);
  }
  protected sendPayloadWithReply<TResponse>(payload: string, id: JsonRpcId) {
    const key = normalizeJsonRpcId(id);
    const promise = new Promise<TResponse>((resolve, reject) => {
      pendingReplies.set(key, {
        channel: 'backendPort',
        resolve: (v) => resolve(v as TResponse),
        reject,
      });
    });
    try {
      transportManager.sendBackendPort(payload);
    } catch (error) {
      pendingReplies.get(key)?.reject(error);
      pendingReplies.delete(key);
    }
    return promise;
  }
}

class WsBridgeImpl extends BaseBridgeImpl {
  protected sendPayload(payload: string) {
    transportManager.sendWs(payload);
  }
  protected sendPayloadWithReply<TResponse>(payload: string, id: JsonRpcId) {
    const key = normalizeJsonRpcId(id);
    const promise = new Promise<TResponse>((resolve, reject) => {
      pendingReplies.set(key, {
        channel: 'backendWs',
        resolve: (v) => resolve(v as TResponse),
        reject,
      });
    });
    try {
      transportManager.sendWsNow(payload);
    } catch (error) {
      pendingReplies.get(key)?.reject(error);
      pendingReplies.delete(key);
    }
    return promise;
  }
}

/** 原生编辑器与会话数据是否使用 Mock 无关，始终访问已协商的宿主能力。 */
export function callNativeUiHost<TResponse>(
  method:
    | 'i-platform/editor'
    | 'i-platform/textSelectionToolbar'
    | 'i-platform/floatingChat'
    | 'i-platform/workspace/browser/toolbar/configure'
    | 'i-platform/workspace/header'
    | 'i-platform/floatingAssistant'
    | 'i-platform/appTheme/update',
  params: Record<string, unknown>,
) {
  const id = nextJsonRpcId();
  const send = method === 'i-platform/appTheme/update'
    ? (payload: string) => transportManager.sendPlatformRpc(payload)
    : undefined;
  return sendPlatformPayloadWithReply<TResponse>(buildJsonRpcRequest(id, method, params), id, send);
}

function sendPlatformPayloadWithReply<TResponse>(
  payload: string,
  id: JsonRpcId,
  send = (message: string) => transportManager.sendPort(message),
) {
  const key = normalizeJsonRpcId(id);
  const promise = new Promise<TResponse>((resolve, reject) => {
    pendingReplies.set(key, { channel: 'port', resolve: (v) => resolve(v as TResponse), reject });
  });
  try {
    send(payload);
  } catch (error) {
    pendingReplies.get(key)?.reject(error);
    pendingReplies.delete(key);
  }
  return promise;
}

function isDesktopPlatformBridge() {
  const bridge = (window as Window & { codexBridge?: { platform: string } }).codexBridge;
  return bridge?.platform === 'desktop';
}

/** The browser can talk to a remote mobile backend without being a mobile WebView. */
export function isMobileWebView() {
  return window.codexBridge?.platform === 'ios' ||
    window.location.origin === 'https://appassets.androidplatform.net' ||
    (!isDesktopPlatformBridge() && transportManager.hasPlatformPort);
}

export const transportManager = new TransportManager({
  onMessage: (message, reply) => {
    if (typeof message === 'string') {
      const parsed = safeParse(message);
      if (isJsonRpcMessage(parsed)) handleInboundJsonRpcMessage(parsed, reply);
      return;
    }
    if (isJsonRpcMessage(message)) {
      handleInboundJsonRpcMessage(message, reply);
    }
  },
  onPortReady: () => {
    if (isMock) return;
    resetSystemDirectoryPickerAvailability();
    transport = new PortBridgeImpl();
    withRootClient((client) => {
      void client
        .bootstrap()
        .catch((error) => console.error('端口初始化失败', safeErrorKind(error)));
    });
  },
  onWsOpen: () => {
    transport = new WsBridgeImpl();
    withRootClient((client) => {
      void client
        .bootstrap()
        .catch((error) => console.error('后端连接初始化失败', safeErrorKind(error)));
    });
  },
  onWsClose: () => {
    rejectBackendRepliesOnDisconnect('backendWs');
    // 后端断线不改变平台路由；后续后端 RPC 显式失败，不能借道平台端口。
  },
  isDesktop: isDesktopPlatformBridge,
});

export let transport: NativeBridge = new PortBridgeImpl();

/** Mock 由入口装配；传输层不在模块初始化时反向加载 Mock 场景。 */
export function installMockTransport(
  create: (
    publish: (state: SessionSnapshot) => void,
    notify: typeof routeMockNotification,
    readSelection: () => string | null,
  ) => NativeBridge,
) {
  if (!isMock) throw new Error('只有 Mock 页面可以安装 Mock 传输');
  transport = create(
    (state) => rootClient?.notify(state),
    routeMockNotification,
    () => rootClient?.navigation.activeThreadId ?? null,
  );
}

function handleInboundJsonRpcMessage(message: JsonRpcMessage, reply: (payload: string) => void) {
  if ('id' in message && !('method' in message)) {
    const key = normalizeJsonRpcId(message.id);
    const pending = pendingReplies.get(key);
    if (pending) {
      pendingReplies.delete(key);
      if (message.error) {
        pending.reject(new BridgeRpcError(message.error));
      } else {
        pending.resolve(message.result);
      }
    }
    return;
  }

  if ('id' in message && 'method' in message) {
    runWhenRootClientReady(() => {
      if (bridgeConnection.phase === BridgeConnectionPhase.EmbeddedBackendDisconnected) return;
      handleServerRequestByDomain(message, reply);
    });
    return;
  }
  if ('method' in message) {
    handleJsonRpcNotification(message);
  }
}

function handleJsonRpcNotification(message: JsonRpcNotification) {
  const method = message.method;
  const params = message.params as Record<string, unknown>;
  if (method === 'host/appServerStartupFailed') {
    if (isMock) return;
    bridgeConnection.setPhase(BridgeConnectionPhase.EmbeddedBackendStartupFailed);
  } else if (method === 'host/appServerDisconnected') {
    if (isMock) return;
    bridgeConnection.setPhase(BridgeConnectionPhase.EmbeddedBackendDisconnected);
    rejectBackendRepliesOnDisconnect('backendPort');
  } else if (method === 'host/nativeEditorFailure') {
    sharedMessageStore.error(m.input_draft_save_failed());
  } else if (method === 'host/nativeEditorAvailable' || method === 'host/nativeEditorChanged') {
    applyNativeEditorNotification(method, params);
  } else if (method === SYSTEM_DIRECTORY_PICKER_AVAILABILITY) {
    applySystemDirectoryPickerAvailability(params);
  } else if (method === TEXT_SELECTION_TOOLBAR_AVAILABLE || method === TEXT_SELECTION_TOOLBAR_FINISHED) {
    applySystemTextSelectionToolbarNotification(method, params);
  } else if (method === 'host/floatingChatEvent') {
    applyFloatingChatEvent(params);
  } else if (method === 'host/phoneFloating') {
    phoneFloating.apply(params);
  } else if (method === 'host/imeTransition') {
    startHostImeTransition(params as HostImeTransition);
  } else if (method === 'host/imeAnimation') {
    applyHostImeAnimation(params as HostImeAnimationDetail);
  } else if (method === 'host/agentViewport') {
    // 模拟会话只消费 MockBridge 的副屏通知；IME 与原生编辑能力仍来自真实宿主。
    if (!isMock) agentViewport.applyHostNotification(params);
  } else {
    routeV2Notification(method, params);
  }
}

if (typeof window !== 'undefined') {
  // 原因: 访问非标准宿主注入对象 codexBridge。
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const codexBridge = (window as any).codexBridge;
  if (codexBridge?.onAgentPort) {
    codexBridge.onAgentPort((incoming?: MessagePort) => {
      if (incoming) transportManager.setPort(incoming);
    });
  }
  window.addEventListener('message', (event) => {
    if (event.data === 'agent-port' && event.ports?.[0]) transportManager.setPort(event.ports[0]);
  });
}
