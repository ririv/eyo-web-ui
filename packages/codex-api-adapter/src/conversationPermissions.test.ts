import { describe, expect, it } from 'vitest';
import { toProtocolThreadStart } from './conversation';
import { conversationPermissionFromHost } from './conversationPermissions';

const draft = { model: null, modelProvider: null, serviceTier: null, cwd: null };
const workspace = {
  type: 'workspaceWrite', writableRoots: [], networkAccess: false,
  excludeTmpdirEnvVar: false, excludeSlashTmp: false,
} as const;

describe('执行权限', () => {
  it('新会话没有另选档位时，明确提交请求批准预设', () => {
    expect(toProtocolThreadStart(draft)).toMatchObject({
      permissions: ':workspace', approvalPolicy: 'on-request', approvalsReviewer: 'user',
    });
  });

  it.each([
    ['requestApproval', ':workspace', 'on-request'],
    ['fullAccess', ':danger-full-access', 'never'],
  ] as const)('新会话显式提交 %s 档的沙箱和审批策略', (permissionMode, permissions, approvalPolicy) => {
    expect(toProtocolThreadStart({ ...draft, permissionMode })).toMatchObject({
      permissions, approvalPolicy, approvalsReviewer: 'user',
    });
  });

  it('从已生效的沙箱和审批者识别档位，保留未提供入口的自定义配置', () => {
    const request = {
      approvalPolicy: 'on-request',
      approvalsReviewer: 'user',
      activePermissionProfile: { id: ':workspace', extends: null },
      sandbox: { ...workspace, writableRoots: [] },
    } as const;
    expect(conversationPermissionFromHost(request)).toBe('requestApproval');
    expect(conversationPermissionFromHost({
      ...request, activePermissionProfile: { id: 'restricted', extends: ':workspace' },
    })).toBe('custom');
    expect(conversationPermissionFromHost({
      ...request, approvalsReviewer: 'auto_review',
    })).toBe('custom');
    expect(conversationPermissionFromHost({
      ...request, approvalPolicy: 'never', sandbox: { type: 'dangerFullAccess' },
    })).toBe('fullAccess');
  });
});
