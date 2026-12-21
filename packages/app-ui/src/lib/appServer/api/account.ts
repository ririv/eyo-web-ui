import type { BaseClient } from '../base-client';
import { chatGptLoginFor, requestDeviceCodeWithDeadline } from './chatGptLogin.svelte';
import { safeErrorKind } from '@ririv/shared-kit';
import { invalidateOpenAiCredentials } from '$lib/settings/openAiCredentials.svelte';
import {
  createAccountApi as createCodexAccountApi,
  type AppServerLoginAccountParams,
} from '@ririv/codex-api';
import { createCodexAccountAdapter } from '@ririv/codex-api-adapter';
import type { OpenAiCredentialStatus } from '$lib/settings/chatAccess';
import { BuildFeature, isFeatureEnabled } from '$lib/developmentFeatures';

const DEVICE_CODE_REQUEST_TIMEOUT_MS = 30_000;

export function createAccountApi(client: BaseClient) {
  const codex = createCodexAccountApi(client);

  const login = chatGptLoginFor(client);
  const accountLoginStart = async (params: AppServerLoginAccountParams) => {
    if (
      (params.type === 'chatgpt' || params.type === 'chatgptDeviceCode' || params.type === 'chatgptAuthTokens')
      && !isFeatureEnabled(BuildFeature.ChatGptLogin)
    ) {
      throw new Error('ChatGPT 登录实验功能未启用');
    }
    if (params.type !== 'chatgpt' && params.type !== 'chatgptDeviceCode') {
      return codex.accountLoginStart(params);
    }
    return login.start(
      () => {
        const request = codex.accountLoginStart(params);
        if (params.type !== 'chatgptDeviceCode') return request;
        return requestDeviceCodeWithDeadline(request, DEVICE_CODE_REQUEST_TIMEOUT_MS, (response) => {
          if (response.type !== 'chatgptDeviceCode') return;
          // 超时后服务端仍可能创建登录，只取消该次迟到响应的 ID。
          void codex.accountLoginCancel(response.loginId).catch((error) =>
            console.error('取消迟到的设备码登录失败', safeErrorKind(error)),
          );
        });
      },
      (response) => {
        if (response.type === 'chatgpt') {
          return { type: 'browser', loginId: response.loginId, authUrl: response.authUrl };
        }
        if (response.type === 'chatgptDeviceCode') {
          const { loginId, verificationUrl, userCode } = response;
          return { type: 'deviceCode', loginId, verificationUrl, userCode };
        }
        return null;
      },
    );
  };

  const accountRead = (refreshToken = false) => codex.accountRead(refreshToken);
  const accountRateLimitsRead = () => codex.accountRateLimitsRead();
  const account = createCodexAccountAdapter({
    accountLoginStart,
    accountRead,
    accountRateLimitsRead,
  });

  return {
    async openAiCredentialStatus(): Promise<OpenAiCredentialStatus> {
      const { status } = await client.rpc<{ status: OpenAiCredentialStatus }>('ext/openAiAuth/status');
      switch (status.type) {
        case 'chatgpt':
        case 'apiKey':
        case 'required': return status;
        default: throw new Error('无效的 OpenAI 凭据状态');
      }
    },
    accountLoginStart,
    accountLogin: (...args: Parameters<typeof account.accountLoginStart>) =>
      account.accountLoginStart(...args),
    async accountLoginWithApiKey(apiKey: string): Promise<void> {
      const response = await accountLoginStart({ type: 'apiKey', apiKey });
      if (response.type !== 'apiKey') throw new Error('无效的 API Key 登录响应');
      invalidateOpenAiCredentials(client);
    },
    accountProfileRead: (...args: Parameters<typeof account.accountRead>) =>
      account.accountRead(...args),
    accountUsageRead: (...args: Parameters<typeof account.accountRateLimitsRead>) =>
      account.accountRateLimitsRead(...args),

    accountLoginCancel(loginId: string) {
      return login.cancel(loginId, () => codex.accountLoginCancel(loginId));
    },

    async accountLogout() {
      const response = await codex.accountLogout();
      invalidateOpenAiCredentials(client);
      return response;
    },

    accountRead,
    accountRateLimitsRead,
  };
}

export type AccountApi = ReturnType<typeof createAccountApi>;
