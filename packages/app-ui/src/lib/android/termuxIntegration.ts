import type { BaseClient } from '$lib/appServer/base-client';
import type { ExecutionProviderCandidate } from '$lib/appServer/api/execution-providers';
import { safeErrorKind } from '@ririv/shared-kit';
import { parsePermissionState, type SystemPermissionState } from './systemPermissions';

/**
 * Termux 侧的 allow-external-apps 无法直接查询，只能实际运行命令验证；
 * 宿主记住最近一次结果，前置条件变化或用户去 Termux 修改设置后回到未检测。
 */
export type TermuxExternalAppsState =
  | { type: 'unverified' }
  | { type: 'allowed' }
  | { type: 'blocked' };

/** 未安装时没有可查询的授权和检测结果，所以它们只在已安装时出现。 */
export type TermuxIntegrationStatus =
  | { installed: false }
  | { installed: true; permission: SystemPermissionState; externalApps: TermuxExternalAppsState };

/** Termux 的 allow-external-apps 开关，用户需要在 Termux 中运行这条命令。 */
export const TERMUX_ALLOW_EXTERNAL_APPS_COMMAND =
  'mkdir -p ~/.termux && echo "allow-external-apps=true" >> ~/.termux/termux.properties && termux-reload-settings';

export const TERMUX_EXECUTOR = {
  id: 'local:termux',
  environmentId: 'local:termux',
  displayName: 'Termux',
} as const;

function parseExternalApps(value: unknown): TermuxExternalAppsState {
  const data = value as Record<string, unknown> | null;
  if (data?.state === 'unverified') return { type: 'unverified' };
  if (data?.state === 'allowed') return { type: 'allowed' };
  if (data?.state === 'blocked') return { type: 'blocked' };
  throw new Error('Termux 外部应用检测状态格式无效');
}

export function parseTermuxIntegrationStatus(value: unknown): TermuxIntegrationStatus {
  const data = value as Record<string, unknown> | null;
  if (data?.installed === false) return { installed: false };
  if (data?.installed === true && data.permission && typeof data.permission === 'object')
    return {
      installed: true,
      permission: parsePermissionState(data.permission as Record<string, unknown>),
      externalApps: parseExternalApps(data.externalApps),
    };
  throw new Error('Termux 集成状态格式无效');
}

export function createTermuxIntegrationApi(client: Pick<BaseClient, 'rpc'>) {
  const rpc = (operation: string) => client.rpc(`i-platform/termux/${operation}`);
  return {
    status: async () => parseTermuxIntegrationStatus(await rpc('status')),
    prepareSession: async () => parseTermuxIntegrationStatus(await rpc('prepareSession')),
    grant: async () => parseTermuxIntegrationStatus(await rpc('grant')),
    verify: async () => parseTermuxIntegrationStatus(await rpc('verify')),
    open: async () => parseTermuxIntegrationStatus(await rpc('open')),
    install: async () => void (await rpc('install')),
  };
}

/** 首次授权交给 Android 判断；Termux 是辅助执行器，不改变本机会话的主目录。 */
export function createTermuxSessionPreparation(
  client: Pick<BaseClient, 'rpc' | 'getPlatformOs'>,
  connect: (candidate: ExecutionProviderCandidate) => Promise<void>,
) {
  const api = createTermuxIntegrationApi(client);
  let connecting: Promise<void> | null = null;
  return async () => {
    if (client.getPlatformOs() !== 'android') return;
    try {
      const state = await api.prepareSession();
      if (!state.installed || state.permission.type !== 'granted' || connecting) return;
      // 外部命令未开启时探测可能等到超时，不能阻塞本机消息发送。
      connecting = connect(TERMUX_EXECUTOR)
        .catch((error) => console.warn('Termux 辅助执行器连接失败', safeErrorKind(error)))
        .finally(() => { connecting = null; });
    } catch (error) {
      console.warn('新会话检查 Termux 失败', safeErrorKind(error));
    }
  };
}
