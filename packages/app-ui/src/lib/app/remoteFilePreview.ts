import type { WorkspacePreviewDescriptor } from '@ririv/app-plugin-runtime';
import type { BridgeClient } from '$lib/appServer';

export type RemotePreviewLease = WorkspacePreviewDescriptor & { previewId: string };
export type RemoteFilePreview = ReturnType<typeof createRemoteFilePreview>;

/** 远程路径只交给 应用宿主，不送入本机文件预览接口。 */
export function createRemoteFilePreview(bridge: Pick<BridgeClient, 'rpc'>) {
  return {
    open(environmentId: string, path: string) {
      return bridge.rpc<RemotePreviewLease>('ext/remoteFilePreview/open', { environmentId, path });
    },
    close(previewId: string) {
      return bridge.rpc('ext/remoteFilePreview/close', { previewId });
    },
  };
}
