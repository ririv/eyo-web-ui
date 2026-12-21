import type { FilePreviewRequest, WorkspacePluginApi } from '@ririv/app-plugin-runtime';
import { consumeWholeFile, type WholeFileDownloadProgress } from '@ririv/shared-kit';
import { LOCAL_EXECUTION_ENVIRONMENT_ID } from '$lib/appServer/api/execution-providers';
import type { SessionListItem } from '$lib/types';
import { chatFileTarget, parseChatFileLink } from './chatFileLink';
import type { RemoteFilePreview } from './remoteFilePreview';

type PreviewContext = { threadId: string; title: string };
export type ChatFilePreviewError = 'invalid' | 'environment' | 'workspace' | 'unavailable' | 'read';
export type ChatFilePreviewState =
  | { type: 'closed' }
  | (PreviewContext & (
      { type: 'loading' }
      | { type: 'downloading'; progress: WholeFileDownloadProgress }
      | { type: 'ready'; request: FilePreviewRequest }
      | { type: 'error'; reason: ChatFilePreviewError }
    ));

export function createChatFilePreview(
  workspace: WorkspacePluginApi,
  sessionFor: (threadId: string) => SessionListItem | undefined,
  hasPreview: () => boolean,
  remote: RemoteFilePreview,
) {
  let state = $state.raw<ChatFilePreviewState>({ type: 'closed' });
  let active: AbortController | undefined;

  function close() {
    active?.abort();
    active = undefined;
    state = { type: 'closed' };
  }

  function open({ threadId }: { threadId: string }, href: string): boolean {
    const link = parseChatFileLink(href);
    if (link.type === 'external') return false;
    active?.abort();
    const controller = new AbortController();
    active = controller;
    void load();
    return true;

    async function load() {
      const context: PreviewContext = { threadId, title: '' };
      const fail = (reason: ChatFilePreviewError) => {
        if (controller.signal.aborted) return;
        state = { ...context, type: 'error', reason };
        controller.abort();
      };
      if (link.type !== 'file') return fail('invalid');
      const session = sessionFor(threadId);
      const environment = session?.primaryEnvironmentId;
      if (!session || !environment) return fail('environment');
      const resolved = chatFileTarget(session.cwd, link.path);
      if (resolved.type !== 'resolved') return fail(resolved.type);
      const { target, fileName } = resolved;
      context.title = fileName;
      if (!hasPreview()) return fail('unavailable');
      state = { ...context, type: 'loading' };
      try {
        const file = environment === LOCAL_EXECUTION_ENVIRONMENT_ID
          ? await workspace.openPreview({ target })
          : await openRemote(environment);
        if (controller.signal.aborted) return;
        if (!file?.url || file.kind === 'directory' || file.kind === 'unsupported') return fail('read');
        let text = null;
        if (file.kind === 'text') {
          const response = await fetch(file.url, { signal: controller.signal });
          const decoder = new TextDecoder();
          let content = '';
          await consumeWholeFile(response, (chunk) => { content += decoder.decode(chunk, { stream: true }); }, {
            signal: controller.signal,
            onProgress: (progress) => {
              if (!controller.signal.aborted) state = { ...context, type: 'downloading', progress };
            },
          });
          text = content + decoder.decode();
        }
        if (!controller.signal.aborted) {
          state = { ...context, title: file.displayName, type: 'ready', request: {
            file, fileName, intent: 'preview', text,
          } };
        }
      } catch {
        fail('read');
      }

      async function openRemote(environmentId: string) {
        const path = target.type === 'localFile' ? target.path
          : target.workspaceId.replaceAll('\\', '/').replace(/\/+$/, '') + '/' + target.relativePath;
        const file = await remote.open(environmentId, path);
        const release = () => {
          // 连接已经断开时，宿主会按连接回收票据。
          void remote.close(file.previewId).catch(() => {});
        };
        if (controller.signal.aborted) release();
        else controller.signal.addEventListener('abort', release, { once: true });
        return file;
      }
    }
  }

  return { get state() { return state; }, open, close };
}
