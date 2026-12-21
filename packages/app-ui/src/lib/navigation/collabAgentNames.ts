import { ChatRenderItemType, type ChatRenderItem } from '@ririv/agent-ui';
import { providerIconAsset } from '$lib/components/controls/providerIconAssets';
import type { SessionOverviewIndex } from '../types';
import { threadDisplayLabel } from './threadBreadcrumbs';

/** Resolve subagent labels and provider artwork from the loaded thread metadata. */
export function withCollabAgentNames(
  items: ChatRenderItem[],
  sessions: SessionOverviewIndex,
): ChatRenderItem[] {
  return items.map((item) => {
    if (item.type !== ChatRenderItemType.CollabToolCall || item.data.kind !== 'activity') return item;
    const data = item.data;
    const session = sessions[data.agentThreadId];
    const identity = session?.sessionItem.modelIdentity;
    // 事件的模型来自启动时；子会话已换模型时，不把当前供应商贴到旧事件上。
    const icon = identity && identity.model === data.model
      ? providerIconAsset(identity.modelProvider, 'mono')
      : null;
    return { ...item, data: {
      ...data,
      agentName: session ? threadDisplayLabel(session) : null,
      modelProviderIcon: icon ?? undefined,
    } };
  });
}
