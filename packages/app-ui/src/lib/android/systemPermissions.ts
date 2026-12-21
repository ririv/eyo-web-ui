import type { BaseClient } from '$lib/appServer/base-client';

/** 设置页「系统权限」展示的权限，顺序即展示顺序。 */
export const SYSTEM_PERMISSION_IDS = [
  'files',
  'accessibility',
  'overlay',
  'notifications',
  'battery',
] as const;
export type SystemPermissionId = (typeof SYSTEM_PERMISSION_IDS)[number];

/**
 * dialog 会在 App 内弹出系统授权框；settings 只能打开系统设置页由用户手动开启；
 * restricted 表示系统拦截了侧载应用的授权（如无障碍），需先打开应用信息「允许受限设置」。
 */
export type SystemPermissionGrant = 'dialog' | 'settings' | 'restricted';

export type SystemPermissionState =
  | { type: 'granted' }
  | { type: 'unavailable' }
  | { type: 'missing'; grant: SystemPermissionGrant };

export type SystemPermission = { id: SystemPermissionId; state: SystemPermissionState };

function isPermissionId(value: unknown): value is SystemPermissionId {
  return SYSTEM_PERMISSION_IDS.includes(value as SystemPermissionId);
}

/** 宿主统一用 state/grant 表达一项授权，Termux 集成的 RUN_COMMAND 授权也复用这一格式。 */
export function parsePermissionState(data: Record<string, unknown>): SystemPermissionState {
  switch (data.state) {
    case 'granted':
      return { type: 'granted' };
    case 'unavailable':
      return { type: 'unavailable' };
    case 'missing':
      if (data.grant === 'dialog' || data.grant === 'settings' || data.grant === 'restricted')
        return { type: 'missing', grant: data.grant };
  }
  throw new Error('系统权限状态格式无效');
}

export function parseSystemPermissions(value: unknown): SystemPermission[] {
  const list = (value as { permissions?: unknown } | null)?.permissions;
  if (!Array.isArray(list)) throw new Error('系统权限状态格式无效');
  const permissions = list.map((item: unknown) => {
    const data = item as Record<string, unknown> | null;
    if (!data || !isPermissionId(data.id)) throw new Error('未知的系统权限');
    return { id: data.id, state: parsePermissionState(data) };
  });
  // 页面按固定顺序逐项展示，宿主漏报或重复说明协议不一致，不能静默缺行。
  if (
    permissions.length !== SYSTEM_PERMISSION_IDS.length ||
    SYSTEM_PERMISSION_IDS.some((id) => !permissions.some((permission) => permission.id === id))
  )
    throw new Error('系统权限列表不完整');
  return SYSTEM_PERMISSION_IDS.map((id) => permissions.find((permission) => permission.id === id)!);
}

export function createSystemPermissionsApi(client: Pick<BaseClient, 'rpc'>) {
  async function call(operation: string, params?: Record<string, unknown>) {
    return parseSystemPermissions(
      await client.rpc(`i-platform/systemPermissions/${operation}`, params),
    );
  }
  return {
    status: () => call('status'),
    grant: (id: SystemPermissionId) => call('grant', { id }),
  };
}
