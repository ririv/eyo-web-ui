import type {
  AppServerCancelLoginAccountResponse,
  AppServerGetAccountRateLimitsResponse,
  AppServerGetAccountResponse,
  AppServerLoginAccountParams,
  AppServerLoginAccountResponse,
  AppServerLogoutAccountResponse,
} from '../protocol';
import type { CodexRpcClient } from '../rpc';

export function createAccountApi(client: CodexRpcClient) {
  return {
    accountLoginStart(params: AppServerLoginAccountParams) {
      return client.rpc<AppServerLoginAccountResponse>('account/login/start', params);
    },

    accountLoginCancel(loginId: string) {
      return client.rpc<AppServerCancelLoginAccountResponse>('account/login/cancel', { loginId });
    },

    accountLogout() {
      return client.rpc<AppServerLogoutAccountResponse>('account/logout', {});
    },

    accountRead(refreshToken = false) {
      return client.rpc<AppServerGetAccountResponse>('account/read', { refreshToken });
    },

    accountRateLimitsRead() {
      return client.rpc<AppServerGetAccountRateLimitsResponse>('account/rateLimits/read', {});
    },
  };
}

export type AccountApi = ReturnType<typeof createAccountApi>;
