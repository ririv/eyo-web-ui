import type { AppServerThread } from '@ririv/codex-api';
import type { ThreadSection } from '@ririv/codex-api/generated/v2/ThreadSection';
import type { SessionListItem } from '$lib/types';
import * as m from '$lib/paraglide/messages.js';

export function sessionEnvironmentFromThread(thread: AppServerThread): Pick<SessionListItem, 'primaryEnvironmentId'> {
  return thread.environments == null
    ? {}
    : { primaryEnvironmentId: thread.environments[0]?.environmentId ?? null };
}

/**
 * 宿主只提供通用分区；置顶是带此图标标记的保留分区，改名后仍能识别。
 */
export const PINNED_SECTION_ICON = 'pin';

export function isPinnedSection(section: ThreadSection | null | undefined) {
  return section?.appearance?.icon === PINNED_SECTION_ICON;
}

/** 将 app-server v2 Thread 映射成侧栏使用的轻量索引项。 */
export function sessionItemFromThread(thread: AppServerThread): SessionListItem {
  return {
    threadId: thread.id,
    ...(thread.model == null ? {} : { modelIdentity: { model: thread.model, modelProvider: thread.modelProvider } }),
    projectId: thread.projectId,
    ...sessionEnvironmentFromThread(thread),
    title: thread.name ?? (thread.preview.length > 0 ? thread.preview : m.chat_new_chat()),
    lastModified: new Date(thread.updatedAt * 1000).toISOString(),
    ...(thread.recencyAt == null ? {} : { recency: { at: thread.recencyAt, source: 'server' } }),
    cwd: thread.cwd,
    parentThreadId: thread.parentThreadId,
    agentNickname: thread.agentNickname,
    agentRole: thread.agentRole,
    canAcceptDirectInput: thread.canAcceptDirectInput,
    pinned: isPinnedSection(thread.section),
  };
}
