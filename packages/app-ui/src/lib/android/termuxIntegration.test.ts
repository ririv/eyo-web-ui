import { describe, expect, it } from 'vitest';
import { parseTermuxIntegrationStatus } from './termuxIntegration';

describe('parseTermuxIntegrationStatus', () => {
  it('已安装时必须带授权状态和检测结果', () => {
    expect(
      parseTermuxIntegrationStatus({
        installed: true,
        permission: { state: 'missing', grant: 'settings' },
        externalApps: { state: 'blocked' },
      }),
    ).toEqual({
      installed: true,
      permission: { type: 'missing', grant: 'settings' },
      externalApps: { type: 'blocked' },
    });
    expect(() =>
      parseTermuxIntegrationStatus({ installed: true, permission: { state: 'granted' } }),
    ).toThrow();
  });

  it('未安装时忽略其余字段', () => {
    expect(parseTermuxIntegrationStatus({ installed: false })).toEqual({ installed: false });
  });
});
