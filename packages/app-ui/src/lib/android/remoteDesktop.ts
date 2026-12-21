import type { BaseClient } from '$lib/appServer/base-client';
import { BridgeRpcError } from '$lib/appServer/runtime/rpc-error';
import { BuildFeature, isFeatureEnabled, type EnabledFeatures } from '$lib/developmentFeatures';

export const OPEN_REMOTE_DESKTOP_PICKER = 'i-platform/remoteDesktop/openPicker';
export const REMOTE_DESKTOP_CAPABILITY = 'i-platform/remoteDesktop/capability';

export function vncFeatureDisabledError(): BridgeRpcError {
  return new BridgeRpcError({ code: -32601, message: '当前构建未启用 VNC' });
}

export async function isRemoteDesktopAvailable(
  client: Pick<BaseClient, 'rpc'>,
  features?: EnabledFeatures,
): Promise<boolean> {
  if (!isFeatureEnabled(BuildFeature.Vnc, features)) return false;
  const { enabled } = await client.rpc<{ enabled: unknown }>(REMOTE_DESKTOP_CAPABILITY);
  if (typeof enabled !== 'boolean') throw new TypeError('Invalid remote desktop capability');
  return enabled;
}
