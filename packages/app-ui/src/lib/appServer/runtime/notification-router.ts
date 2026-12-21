import { rootClient, withRootClient } from './root-client';
import { flushConversationFrame, handleConversationNotification } from './notifications/conversation';
import { conversationPresentation } from './conversationPresentation.svelte';
import { handleGlobalNotification } from './notifications/global';
import { publishModelSelectionChanged } from './model-selection';
import { publishHostExecutionEvent } from '$lib/executionProviders/sshExecutionApproval';
import { publishHostInteractionEvent } from '$lib/hostInteractionSnapshot';
import { safeErrorKind } from '@ririv/shared-kit';
import { dispatchThreadSearchPartial } from './thread-search';
import type { AppServerThreadSearchPartialNotification } from '@ririv/codex-api';
import type { ThreadSettingsUpdatedNotification } from '@ririv/codex-api/generated/v2/ThreadSettingsUpdatedNotification';
import { conversationPermissionFromHost } from '@ririv/codex-api-adapter';
import { applyThreadPermissions } from './conversation-permissions';
import { chatGptLoginFor } from '../api/chatGptLogin.svelte';
import { invalidateOpenAiCredentials } from '$lib/settings/openAiCredentials.svelte';
import { readUpdatedOpenAiCatalog } from '$lib/settings/providerModelCatalogs';
import { invalidateSkillsCatalog } from '$lib/plugins/skillsCatalog.svelte';
import { finishMcpOauthLogin } from '$lib/plugins/mcpOauthLogin.svelte';
import { refreshMcpServer } from '$lib/plugins/mcpServerCatalog.svelte';
import { sharedMessageStore } from '$lib/stores/sharedMessageStore.svelte';
import * as m from '$lib/paraglide/messages.js';

const bufferedEffects: Array<() => void> = [];

function rootClientIsReady() {
  return rootClient !== null && rootClient.getSessionSnapshot() !== null;
}

function dispatchV2Notification(method: string, params: Record<string, unknown>) {
  if (method === 'host/appServerBackgrounded') {
    conversationPresentation.background();
    flushConversationFrame();
    return;
  }
  if (method === 'host/appServerResumed') {
    withRootClient((client) => {
      void conversationPresentation.resume(() => {
        flushConversationFrame();
        publishHostInteractionEvent(method, params);
        return client.reconcileOnForeground();
      }).catch((error) =>
        console.error('前台会话状态核对失败', safeErrorKind(error)),
      );
    });
    return;
  }
  if (publishHostInteractionEvent(method, params) || publishHostExecutionEvent(method, params)) return;
  if (method === 'ext/thread/modelSelection/changed') {
    if (typeof params.threadId === 'string') publishModelSelectionChanged(params.threadId);
    return;
  }
  if (method === 'thread/settings/updated') {
    const { threadId, threadSettings } = params as ThreadSettingsUpdatedNotification;
    const mode = conversationPermissionFromHost({ ...threadSettings, sandbox: threadSettings.sandboxPolicy });
    withRootClient((client) => applyThreadPermissions(client, threadId, mode));
    return;
  }
  if (handleConversationNotification(method, params)) return;
  handleGlobalNotification(method, params);
}

/** 在初始 SessionSnapshot 建立前保留通知，避免 initialize 并发阶段丢失实时状态。 */
export function routeV2Notification(method: string, params: Record<string, unknown>) {
  // 技能根目录可在 initialize 期间注册；列表刷新不依赖会话快照。
  if (method === 'skills/changed') {
    withRootClient(invalidateSkillsCatalog);
    return;
  }
  // 额度由账号设置页主动读取，不缓存增量，也不将无人消费的通知放入启动缓冲。
  if (method === 'account/rateLimits/updated') return;
  if (method === 'ext/modelCatalog/changed') {
    if (params.providerId === 'openai') withRootClient((client) => { void readUpdatedOpenAiCatalog(client); });
    return;
  }
  // 凭据和登录不依赖会话快照，也不等待聊天初始化。
  if (method === 'account/updated' || method === 'account/login/completed') {
    withRootClient((client) => {
      if (method === 'account/login/completed' && typeof params.loginId === 'string') {
        const wasActive = chatGptLoginFor(client).finish(params.loginId);
        if (wasActive && params.success === false) {
          sharedMessageStore.error(m.settings_codex_account_authorize_failed());
        }
      }
      if (method === 'account/updated' || params.success === true) invalidateOpenAiCredentials(client);
    });
    return;
  }
  if (method === 'mcpServer/oauthLogin/completed') {
    const { name, loginId, success, error } = params;
    if (typeof name !== 'string' || typeof success !== 'boolean') return;
    withRootClient((client) => {
      finishMcpOauthLogin(client, {
        name, success,
        loginId: typeof loginId === 'string' ? loginId : null,
        error: typeof error === 'string' ? error : null,
      });
      if (success) void refreshMcpServer(client, name);
    });
    return;
  }
  if (method === 'thread/search/partial') {
    dispatchThreadSearchPartial(params as AppServerThreadSearchPartialNotification);
    return;
  }
  runWhenRootClientReady(() => dispatchV2Notification(method, params));
}

/** 服务端请求同样必须等待会话容器就绪，否则审批或询问状态会永久丢失。 */
export function runWhenRootClientReady(effect: () => void) {
  if (rootClientIsReady()) {
    effect();
    return;
  }
  bufferedEffects.push(effect);
}

/** 根客户端完成初始化后，严格按照接收顺序重放通知。 */
export function flushBufferedV2Notifications() {
  if (!rootClientIsReady() || bufferedEffects.length === 0) return;
  const pending = bufferedEffects.splice(0, bufferedEffects.length);
  for (const effect of pending) {
    effect();
  }
}

export function resetBufferedV2NotificationsForTests() {
  bufferedEffects.splice(0, bufferedEffects.length);
}
