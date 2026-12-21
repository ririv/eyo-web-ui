import type {
  WorkspacePluginApi,
  WorkspacePreviewDescriptor,
  WorkspacePreviewOpenParams,
} from '@ririv/app-plugin-runtime';
import type { BridgeClient } from '../appServer';
import type { WorkspacePreviewHost } from '../git/types';
import { callMobilePlatform } from '$lib/bridge/mobilePlatformRpc';

export function createWorkspacePluginApi(
  bridge: BridgeClient,
  hostPreview: WorkspacePreviewHost | undefined,
): WorkspacePluginApi {
  return {
    async listFiles({ rootPath, maxEntries }) {
      const result = hostPreview
        ? await hostPreview.fsList({ rootPath, maxEntries })
        : await callMobilePlatform(bridge, 'fsList', { rootPath, maxEntries });
      const paths = Array.isArray(result)
        ? result
        : typeof result === 'object' &&
            result !== null &&
            Array.isArray((result as { data?: unknown }).data)
          ? (result as { data: unknown[] }).data
          : [];

      return paths.filter((path): path is string => typeof path === 'string' && path.length > 0);
    },

    async openPreview(
      params: WorkspacePreviewOpenParams,
    ): Promise<WorkspacePreviewDescriptor | null> {
      const result = hostPreview
        ? await hostPreview.open(params)
        : await callMobilePlatform(bridge, 'previewOpen', params);
      if (!result || typeof result !== 'object') return null;
      return result as WorkspacePreviewDescriptor;
    },
  };
}

/** 图片事件和文件预览使用同一套原件读取路径，不直接把本机路径交给 WebView。 */
export async function openLocalImagePreview(
  workspace: Pick<WorkspacePluginApi, 'openPreview'>,
  path: string,
): Promise<{ url: string }> {
  const file = await workspace.openPreview({ target: { type: 'localFile', path } });
  if (!file?.url || !file.mimeType.startsWith('image/')) {
    throw new Error('无法预览这张图片');
  }
  return { url: file.url };
}
