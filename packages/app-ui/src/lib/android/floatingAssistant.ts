import type { BaseClient } from '$lib/appServer/base-client';

/** 悬浮助手偏好：是否在操控手机时自动显示，以及系统悬浮窗权限是否已授予。 */
export type FloatingAssistantStatus = { enabled: boolean; permissionGranted: boolean };

export function parseFloatingAssistantStatus(value: unknown): FloatingAssistantStatus {
  const data = value && typeof value === 'object' ? (value as Record<string, unknown>) : {};
  if (typeof data.enabled !== 'boolean' || typeof data.permissionGranted !== 'boolean')
    throw new Error('悬浮助手状态格式无效');
  return { enabled: data.enabled, permissionGranted: data.permissionGranted };
}

/** 设置页通过 bridge 调用宿主的 `i-platform/floatingAssistant`，Mock bridge 同样响应。 */
export function createFloatingAssistantApi(client: Pick<BaseClient, 'rpc'>) {
  async function call(params: Record<string, unknown>) {
    return parseFloatingAssistantStatus(await client.rpc('i-platform/floatingAssistant', params));
  }
  return {
    status: () => call({ action: 'state' }),
    setEnabled: (enabled: boolean) => call({ action: enabled ? 'enable' : 'disable' }),
  };
}
