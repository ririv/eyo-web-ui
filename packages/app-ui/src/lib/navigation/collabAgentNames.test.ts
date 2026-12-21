import { describe, expect, it } from 'vitest';
import { ChatRenderItemType, ExecStatus, type ChatRenderItem } from '@ririv/agent-ui';
import { createSessionState } from '../stores/sessionState';
import { withCollabAgentNames } from './collabAgentNames';
import { providerIconAsset } from '$lib/components/controls/providerIconAssets';

describe('withCollabAgentNames', () => {
  it('按会话补齐子 Agent 名称，未加载的会话保持 null', () => {
    const child = createSessionState({
      threadId: 'child',
      title: '子 Agent · 界面检查',
      lastModified: '刚刚',
      parentThreadId: 'root',
      agentNickname: '界面检查',
      agentRole: '审查 Agent',
      modelIdentity: { model: 'gpt-5.4', modelProvider: 'openai' },
      canAcceptDirectInput: false,
    });
    const items: ChatRenderItem[] = ['child', 'missing'].map((id) =>
      ({
        type: ChatRenderItemType.CollabToolCall,
        data: {
          kind: 'activity',
          id: `spawn-${id}`,
          activity: 'started',
          agentThreadId: id,
          agentPath: `/root/${id}`,
          agentName: null,
          status: ExecStatus.Success,
          model: 'gpt-5.4',
          reasoningEffort: null,
        },
      }),
    );

    expect(
      withCollabAgentNames(items, { child }).map((item) =>
        item.type === ChatRenderItemType.CollabToolCall && item.data.kind === 'activity'
          ? item.data.agentName : undefined,
      ),
    ).toEqual(['界面检查', null]);
    const rows = withCollabAgentNames(items, { child });
    expect(rows[0]?.data).toMatchObject({ modelProviderIcon: providerIconAsset('openai', 'mono') });
    expect(rows[1]?.data).toMatchObject({ modelProviderIcon: undefined });
    const changed = { ...child, sessionItem: { ...child.sessionItem, modelIdentity: { model: 'other', modelProvider: 'deepseek' } } };
    expect(withCollabAgentNames(items, { child: changed })[0]?.data).toMatchObject({ modelProviderIcon: undefined });
  });
});
