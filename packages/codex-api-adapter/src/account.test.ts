import { describe, expect, it, vi } from 'vitest';
import { createCodexAccountAdapter } from './account';

describe('Codex 账号适配', () => {
  it('把浏览器登录转换为界面登录状态', async () => {
    const adapter = createCodexAccountAdapter({
      accountLoginStart: vi.fn().mockResolvedValue({
        type: 'chatgpt',
        loginId: 'login-1',
        authUrl: 'https://example.test/login',
      }),
      accountRead: vi.fn(),
      accountRateLimitsRead: vi.fn(),
    });

    await expect(adapter.accountLoginStart('chatgpt')).resolves.toEqual({
      type: 'chatgpt',
      loginId: 'login-1',
      authUrl: 'https://example.test/login',
    });
  });

  it.each(['hc_consumption', 'law', 'finserv'])('把 %s 按上游口径显示为企业账号', async (planType) => {
    const adapter = createCodexAccountAdapter({
      accountLoginStart: vi.fn(),
      accountRead: vi.fn().mockResolvedValue({
        account: { type: 'chatgpt', email: 'account@example.test', planType },
        requiresOpenaiAuth: true,
      }),
      accountRateLimitsRead: vi.fn(),
    });

    await expect(adapter.accountRead()).resolves.toMatchObject({
      account: { type: 'chatgpt', planType: 'enterprise' },
    });
  });

  it('在边界内选择 Codex 限额桶并收敛字段', async () => {
    const accountRateLimitsRead = vi.fn().mockResolvedValue({
      rateLimits: { primary: null, secondary: null, credits: null },
      rateLimitsByLimitId: {
        codex: {
          primary: { usedPercent: 25, windowDurationMins: 300, resetsAt: 123 },
          secondary: null,
          credits: { hasCredits: true, unlimited: false, balance: '10' },
        },
      },
      rateLimitResetCredits: null,
    });
    const adapter = createCodexAccountAdapter({
      accountLoginStart: vi.fn(),
      accountRead: vi.fn(),
      accountRateLimitsRead,
    });

    await expect(adapter.accountRateLimitsRead()).resolves.toEqual({
      primary: { usedPercent: 25, windowDurationMins: 300, resetsAt: 123 },
      secondary: null,
      credits: { hasCredits: true, unlimited: false, balance: '10' },
    });
  });
});
