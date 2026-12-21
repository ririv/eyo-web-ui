import { removeInteraction } from '../../../interactions';
import { sharedMessageStore } from '../../../stores/sharedMessageStore.svelte';
import * as m from '../../../paraglide/messages.js';
import { type ApprovalKind as ApprovalKindType } from '@ririv/agent-ui';
import { RuntimeRenderEventType, type SessionStatePayload, type SessionSnapshot } from '../../../types';

export class MockInteractionResponses {
  private interactionResponseMode: 'normal' | 'failNext' | 'disconnected' = 'normal';

  setMode(mode: MockInteractionResponses['interactionResponseMode']) {
    this.interactionResponseMode = mode;
  }

  private checkInteractionResponse() {
    if (this.interactionResponseMode === 'normal') return;
    if (this.interactionResponseMode === 'disconnected') {
      throw new Error('Mock interaction response connection is disconnected');
    }
    this.interactionResponseMode = 'normal';
    // 与真实桥接的同步发送异常一致，在修改请求状态前失败；下一次点击可以重试。
    throw new Error('Mock interaction response transport failure');
  }

  resolveElicitation(
    threadId: string,
    requestId: string,
    decision: 'accept' | 'decline' | 'cancel',
  ) {
    this.checkInteractionResponse();
    const session = this.getSessions()[threadId];
    if (!session) return;
    const visible = session.pendingInteractions.some(
      (entry) => entry.type === 'elicitation' && entry.value.requestId === requestId,
    );
    if (!visible) return;
    sharedMessageStore.info(
      {
        accept: m.mock_mcp_form_accepted(),
        decline: m.mock_mcp_form_declined(),
        cancel: m.mock_mcp_form_cancelled(),
      }[decision],
    );
    this.updateSession(
      {
        pendingInteractions: removeInteraction(
          session.pendingInteractions,
          'elicitation',
          requestId,
        ),
      },
      threadId,
    );
  }

  respondUserInput(
    threadId: string,
    id: string,
    responseJson: string,
    resolution: 'answered' | 'cancelled',
  ) {
    this.checkInteractionResponse();
    const session = this.getSessions()[threadId];
    if (!session) return;
    const parsed = JSON.parse(responseJson) as {
      answers?: Record<string, { answers?: string[] }>;
    };
    const answers = Object.fromEntries(
      Object.entries(parsed.answers ?? {}).map(([questionId, answer]) => [
        questionId,
        answer.answers ?? [],
      ]),
    );
    this.updateSession(
      {
        pendingInteractions: removeInteraction(session.pendingInteractions, 'userInput', id),
        runtimeRenderEvents: (session?.runtimeRenderEvents ?? []).map((event) =>
          event.type === RuntimeRenderEventType.RequestUserInput && event.data.id === id
            ? {
                ...event,
                data: {
                  ...event.data,
                  state:
                    resolution === 'answered'
                      ? { type: 'answered' as const, answers }
                      : { type: 'cancelled' as const },
                },
              }
            : event,
        ),
      },
      threadId,
    );
  }

  approveCommand(
    threadId: string,
    id: string,
    kind: ApprovalKindType,
    actionId?: string,
  ) {
    this.checkInteractionResponse();
    const session = this.getSessions()[threadId];
    if (!session) return;
    const request = session.pendingInteractions.find(
      (entry) => entry.type === 'approval' && entry.value.id === id,
    );
    if (!request || request.type !== 'approval') return;
    if (request.value.kind !== kind) throw new Error('Approval kind mismatch');
    const selectedId = actionId ?? (kind === 'permissions' ? 'turn' : 'accept');
    const option = request.value.options?.find((option) => option.id === selectedId);
    if (request.value.options?.length && !option) throw new Error('Unknown approval action');
    // Mock 只展示收到的决策，不执行命令或修改网络策略。
    if (option) sharedMessageStore.info(m.mock_approval_result({ choice: option.label }));
    this.updateSession(
      {
        pendingInteractions: removeInteraction(session.pendingInteractions, 'approval', id),
      },
      threadId,
    );
  }

  denyCommand(threadId: string, id: string, kind: ApprovalKindType) {
    this.checkInteractionResponse();
    const session = this.getSessions()[threadId];
    if (!session) return;
    this.updateSession(
      {
        pendingInteractions: removeInteraction(session.pendingInteractions, 'approval', id),
      },
      threadId,
    );
  }

  constructor(
    private readonly getSessions: () => SessionSnapshot,
    private readonly updateSession: (
      patch: Partial<SessionStatePayload>,
      threadId?: string | null,
    ) => void,
  ) {}
}
