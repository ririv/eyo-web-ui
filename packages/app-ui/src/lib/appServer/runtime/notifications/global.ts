import { sharedMessageStore } from '$lib/stores/sharedMessageStore.svelte';
import { serverRetryStore } from '$lib/stores/serverRetryStore.svelte';
import { McpServerState, type McpStartupStatus, type SessionStatePayload } from '$lib/types';
import { safeErrorKind } from '@ririv/shared-kit';
import { withRootClient } from '../root-client';
import { resolveServerInteraction } from '../resolved-interactions';
import * as m from '$lib/paraglide/messages.js';

function messageFromError(
  error: { message?: string; additionalDetails?: string | null } | undefined,
  fallback: string,
) {
  const message = error?.message || fallback;
  const details = error?.additionalDetails;
  if (!details) return message;
  return `${message} ${details}`;
}

function mcpStartupStatusFromNotification(params: Record<string, unknown>): McpStartupStatus {
  switch (params.status) {
    case McpServerState.Starting:
      return { state: McpServerState.Starting };
    case McpServerState.Ready:
      return { state: McpServerState.Ready };
    case McpServerState.Cancelled:
      return { state: McpServerState.Cancelled };
    case McpServerState.Failed:
      return {
        state: McpServerState.Failed,
        error: typeof params.error === 'string' ? params.error : '',
      };
    default:
      throw new Error(`未知 MCP 启动状态: ${String(params.status)}`);
  }
}

export function handleGlobalNotification(method: string, params: Record<string, unknown>) {
  const updateThreadSession = (
    threadId: string,
    updater: (
      session: SessionStatePayload,
    ) => SessionStatePayload,
  ) => {
    withRootClient((client) => {
      const state = client.getSessionSnapshot();
      const session = state?.[threadId];
      if (state && session) {
        client.notify({
          ...state,
          [threadId]: updater(session),
        });
      }
    });
  };

  if (method === 'mcpServer/startupStatus/updated') {
    const name = params.name;
    // MCP 服务按线程启动；没有 threadId 的状态无法归属到任何会话，不能落到当前打开的会话上。
    const threadId = params.threadId;
    if (typeof name !== 'string' || typeof threadId !== 'string') return false;
    const status = mcpStartupStatusFromNotification(params);
    updateThreadSession(threadId, (session) => ({
      ...session,
      mcpStartupStatus: {
        ...session.mcpStartupStatus,
        [name]: status,
      },
    }));
  } else if (method === 'thread/reverted') {
    const threadId = params.threadId;
    if (typeof threadId !== 'string') return false;
    withRootClient((client) => {
      void client
        .refreshThreadTurns(threadId)
        .catch((error) =>
          console.error(`刷新回退后的会话失败 threadId=${threadId}`, safeErrorKind(error)),
        );
    });
  } else if (
    [
      'app/list/updated',
      'model/rerouted',
    ].includes(method)
  ) {
    return true;
  } else if (method === 'configWarning') {
    sharedMessageStore.warning(
      (params.message as string) || m.notification_config_warning_fallback(),
    );
  } else if (method === 'deprecationNotice') {
    if (typeof params.message !== 'string') {
      throw new TypeError('deprecationNotice.message 必须是字符串');
    }
    sharedMessageStore.info(m.notification_deprecation({ message: params.message }));
  } else if (method === 'error') {
    const error = params.error as
      | { message?: string; additionalDetails?: string | null }
      | undefined;
    const message = messageFromError(
      error,
      (params.message as string) || m.notification_unknown_server_error(),
    );
    if (params.willRetry === true) {
      const threadId = params.threadId as string | undefined;
      const turnId = params.turnId as string | undefined;
      if (threadId && turnId) {
        serverRetryStore.setTurnRetry({ threadId, turnId, message });
      }
      return true;
    }
    sharedMessageStore.error(message);
  } else if (method === 'serverRequest/resolved') {
    if (
      typeof params.threadId !== 'string' ||
      (typeof params.requestId !== 'string' && typeof params.requestId !== 'number')
    ) {
      throw new TypeError('serverRequest/resolved 参数无效');
    }
    resolveServerInteraction(params.threadId, params.requestId);
  } else if (method === 'windowsSandbox/setupCompleted') {
    sharedMessageStore.success(m.notification_windows_sandbox_ready());
  } else if (
    [
      'windowsWorldWritableWarning',
      'item/commandExecution/terminalInteraction',
      'rawResponseItem/completed',
      'thread/realtime/started',
      'thread/realtime/itemAdded',
      'thread/realtime/transcript/delta',
      'thread/realtime/transcript/done',
      'thread/realtime/outputAudio/delta',
      'thread/realtime/sdp',
      'thread/realtime/error',
      'thread/realtime/closed',
      'command/exec/outputDelta',
    ].includes(method)
  ) {
    // 这些通知可能包含命令输出、对话正文、音频和连接数据；当前没有消费方，不记录原文。
    return true;
  } else {
    return false;
  }

  return true;
}
