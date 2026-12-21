import type {
  AppServerGetAccountRateLimitsResponse,
  AppServerGetAccountResponse,
  AppServerLoginAccountParams,
  AppServerLoginAccountResponse,
} from '@ririv/codex-api';

export type AccountPlan =
  | 'free'
  | 'go'
  | 'plus'
  | 'pro'
  | 'prolite'
  | 'promax'
  | 'team'
  | 'self_serve_business_prolite'
  | 'self_serve_business_usage_based'
  | 'business'
  | 'ent26'
  | 'enterprise_cbp_automation'
  | 'enterprise_cbp_usage_based'
  | 'enterprise'
  | 'edu'
  | 'edu_plus'
  | 'edu_pro'
  | 'sci'
  | 'sci_plus'
  | 'unknown';

export type AccountIdentity =
  | { type: 'apiKey' }
  | { type: 'chatgpt'; email: string | null; planType: AccountPlan }
  | { type: 'amazonBedrock' }
  | { type: 'gcp' };

export type AccountProfile = {
  account: AccountIdentity | null;
  requiresOpenaiAuth: boolean;
};

export type AccountLoginMethod = 'chatgpt' | 'chatgptDeviceCode';

export type AccountLogin =
  | { type: 'chatgpt'; loginId: string; authUrl: string }
  | { type: 'chatgptDeviceCode'; loginId: string; verificationUrl: string; userCode: string }
  | { type: 'completed' };

export type RateLimitWindow = {
  usedPercent: number;
  windowDurationMins: number | null;
  resetsAt: number | null;
};

export type AccountCredits = {
  hasCredits: boolean;
  unlimited: boolean;
  balance: string | null;
};

export type AccountUsage = {
  primary: RateLimitWindow | null;
  secondary: RateLimitWindow | null;
  credits: AccountCredits | null;
};

type CodexAccountProtocol = {
  accountLoginStart(params: AppServerLoginAccountParams): Promise<AppServerLoginAccountResponse>;
  accountRead(refreshToken?: boolean): Promise<AppServerGetAccountResponse>;
  accountRateLimitsRead(): Promise<AppServerGetAccountRateLimitsResponse>;
};

export function createCodexAccountAdapter(protocol: CodexAccountProtocol) {
  return {
    async accountLoginStart(method: AccountLoginMethod): Promise<AccountLogin> {
      const response = await protocol.accountLoginStart({
        type: method,
      });
      switch (response.type) {
        case 'chatgpt':
          return {
            type: 'chatgpt',
            loginId: response.loginId,
            authUrl: response.authUrl,
          };
        case 'chatgptDeviceCode':
          return {
            type: 'chatgptDeviceCode',
            loginId: response.loginId,
            verificationUrl: response.verificationUrl,
            userCode: response.userCode,
          };
        case 'apiKey':
        case 'chatgptAuthTokens':
        case 'amazonBedrock':
          return { type: 'completed' };
      }
    },

    async accountRead(refreshToken = false): Promise<AccountProfile> {
      const response = await protocol.accountRead(refreshToken);
      return {
        account: response.account ? toAccountIdentity(response.account) : null,
        requiresOpenaiAuth: response.requiresOpenaiAuth,
      };
    },

    async accountRateLimitsRead(): Promise<AccountUsage> {
      const response = await protocol.accountRateLimitsRead();
      const snapshot = response.rateLimitsByLimitId?.codex ?? response.rateLimits;
      return {
        primary: snapshot.primary ? toRateLimitWindow(snapshot.primary) : null,
        secondary: snapshot.secondary ? toRateLimitWindow(snapshot.secondary) : null,
        credits: snapshot.credits
          ? {
              hasCredits: snapshot.credits.hasCredits,
              unlimited: snapshot.credits.unlimited,
              balance: snapshot.credits.balance,
            }
          : null,
      };
    },
  };
}

function toAccountIdentity(
  account: NonNullable<AppServerGetAccountResponse['account']>,
): AccountIdentity {
  switch (account.type) {
    case 'apiKey':
      return { type: 'apiKey' };
    case 'chatgpt':
      return {
        type: 'chatgpt',
        email: account.email,
        planType: (account.planType === 'hc_consumption' || account.planType === 'law' ||
          account.planType === 'finserv') ? 'enterprise' : account.planType,
      };
    case 'amazonBedrock':
      return { type: 'amazonBedrock' };
    case 'gcp':
      return { type: 'gcp' };
  }
}

function toRateLimitWindow(
  window: NonNullable<AppServerGetAccountRateLimitsResponse['rateLimits']['primary']>,
): RateLimitWindow {
  return {
    usedPercent: window.usedPercent,
    windowDurationMins: window.windowDurationMins,
    resetsAt: window.resetsAt,
  };
}
