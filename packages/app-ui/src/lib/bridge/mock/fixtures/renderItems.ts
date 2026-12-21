import { ExecStatus, ChatRenderItemType, type ChatRenderItem } from '@ririv/agent-ui';
import type { SessionStatePayload, TurnEventPlacement } from '$lib/types';
import type { AppServerThreadItem, AppServerTurn } from '@ririv/codex-api';
import { renderItemsFromSession } from '$lib/appServer/runtime/session-turns';

function mockCommandStatus(status: string) {
  if (status === ExecStatus.Success) return 'completed';
  if (status === ExecStatus.Failed) return 'failed';
  return 'inProgress';
}

// 直接组装工具快照的 Mock 场景在这里生成与真实通知一致的生命周期。
function mockToolRunning(item: AppServerThreadItem, rendered: ChatRenderItem): boolean {
  switch (item.type) {
    case 'commandExecution':
    case 'fileChange':
    case 'mcpToolCall':
    case 'clientToolCall':
    case 'collabAgentToolCall':
      return item.status === 'inProgress';
    case 'imageGeneration':
      return item.status === 'in_progress' || item.status === 'inProgress';
    default:
      return rendered.activity === 'running';
  }
}

function mockWebSearchThreadItem(
  item: Extract<ChatRenderItem, { type: typeof ChatRenderItemType.WebSearch }>,
): AppServerThreadItem {
  const detail = item.data.detail?.trim() || '';
  switch (item.data.actionType) {
    case 'search':
      return {
        type: 'webSearch',
        id: item.data.id,
        query: detail,
        action: {
          type: 'search',
          query: detail || null,
          queries: null,
        },
        results: item.data.results.length
          ? item.data.results.map(({ title, url }) => ({ type: 'text_result', title, url }))
          : null,
      };
    case 'openPage':
      return {
        type: 'webSearch',
        id: item.data.id,
        query: detail,
        action: {
          type: 'openPage',
          url: detail || null,
        },
        results: null,
      };
    case 'findInPage': {
      const [pattern, ...urlParts] = detail.split(' · ');
      const url = urlParts.join(' · ').trim();
      return {
        type: 'webSearch',
        id: item.data.id,
        query: detail,
        action: {
          type: 'findInPage',
          pattern: pattern?.trim() || null,
          url: url || null,
        },
        results: null,
      };
    }
    case 'other':
      return {
        type: 'webSearch',
        id: item.data.id,
        query: detail,
        action: { type: 'other' },
        results: null,
      };
  }
}

function mockThreadItemFromRenderItem(item: ChatRenderItem): AppServerThreadItem | null {
  switch (item.type) {
    case ChatRenderItemType.RequestUserInput:
      return null;
    case ChatRenderItemType.IncomingConversationQuestion: {
      const { id, ...question } = item.data;
      return {
        type: 'functionCallOutput', id, name: 'incoming_question', namespace: 'conversation',
        output: JSON.stringify(question),
      };
    }
    case ChatRenderItemType.UserMessage:
      return {
        type: 'userMessage',
        id: item.data.id,
        clientId: null,
        content: [
          ...(item.data.content || !item.data.imageUrls?.length
            ? [{ type: 'text' as const, text: item.data.content, text_elements: [] }] : []),
          ...(item.data.imageUrls ?? []).map((url) => ({ type: 'image' as const, url })),
        ],
      };
    case ChatRenderItemType.AgentMessage:
      return {
        type: 'agentMessage',
        moderation: null,
        id: item.data.id,
        text: item.data.content,
        phase: item.data.phase,
        memoryCitation: null,
        delivery: null,
        questions: null,
      };
    case ChatRenderItemType.Reasoning:
      return {
        type: 'reasoning',
        id: item.data.id,
        summary: item.data.summary,
        content: [item.data.content],
      };
    case ChatRenderItemType.Exec:
      return {
        type: 'commandExecution',
        id: item.data.id,
        pluginId: null,
        scriptPath: null,
        command: item.data.command,
        cwd: item.data.cwd ?? '',
        processId: null,
        source: 'agent',
        status: mockCommandStatus(item.data.status),
        commandActions: item.data.commandActions ?? [],
        aggregatedOutput: item.data.output,
        exitCode: item.data.exitCode,
        durationMs: item.data.durationMs,
      };
    case ChatRenderItemType.FileChange:
      return {
        type: 'fileChange',
        id: item.data.id,
        changes: item.data.changes.map((change) => ({
          ...change,
          kind: change.kind.type === 'update' ? { type: 'update', move_path: null } : change.kind,
        })),
        status: item.data.status === ExecStatus.Failed ? 'failed' : 'completed',
      };
    case ChatRenderItemType.McpToolCall:
      return {
        type: 'mcpToolCall',
        id: item.data.id,
        server: item.data.server,
        environmentId: item.data.environmentId,
        tool: item.data.tool,
        status:
          item.data.state.type === 'failed'
            ? 'failed'
            : item.data.state.type === 'completed'
              ? 'completed'
              : 'inProgress',
        arguments: item.data.arguments,
        appContext: null,
        mcpAppUi: null,
        pluginId: null,
        readOnlyHint: null,
        result:
          item.data.state.type === 'running' || !item.data.state.result
            ? null
            : { ...item.data.state.result, _meta: null },
        error:
          item.data.state.type === 'failed' && item.data.state.errorMessage
            ? { message: item.data.state.errorMessage }
            : null,
        durationMs: item.data.state.type === 'running' ? null : item.data.state.durationMs,
      };
    case ChatRenderItemType.ClientToolCall: {
      const contentItems = [
        ...(item.data.output ? [{ type: 'inputText' as const, text: item.data.output }] : []),
        ...item.data.imageUrls.map((imageUrl) => ({ type: 'inputImage' as const, imageUrl })),
      ];
      return {
        type: 'clientToolCall',
        id: item.data.id,
        namespace: item.data.namespace,
        tool: item.data.tool,
        arguments: item.data.presentation.arguments,
        status:
          item.data.status === ExecStatus.Failed
            ? 'failed'
            : item.data.status === ExecStatus.Success
              ? 'completed'
              : 'inProgress',
        contentItems: contentItems.length ? contentItems : null,
        success:
          item.data.status === ExecStatus.Success
            ? true
            : item.data.status === ExecStatus.Failed
              ? false
              : null,
        durationMs: item.data.durationMs,
      };
    }
    case ChatRenderItemType.WebSearch:
      return mockWebSearchThreadItem(item);
    case ChatRenderItemType.Sleep:
      return {
        type: 'sleep',
        id: item.data.id,
        durationMs: item.data.durationMs,
      };
    case ChatRenderItemType.ContextCompaction:
      return {
        type: 'contextCompaction',
        id: item.data.id,
      };
    case ChatRenderItemType.CollabToolCall:
      if (item.data.kind === 'activity') {
        return {
          type: 'subAgentActivity',
          model: item.data.model,
          reasoningEffort: item.data.reasoningEffort,
          id: item.data.id,
          kind: item.data.activity,
          agentThreadId: item.data.agentThreadId,
          agentPath: item.data.agentPath,
        };
      }
      return {
        type: 'collabAgentToolCall',
        id: item.data.id,
        tool: 'wait',
        status: mockCommandStatus(item.data.status),
        senderThreadId: 'mock-parent-thread',
        receiverThreadIds: [],
        prompt: null,
        model: null,
        reasoningEffort: null,
        agentsStates: {},
      };
    case ChatRenderItemType.ImageView:
      return { type: 'imageView', id: item.data.id, path: item.data.path };
    case ChatRenderItemType.ImageGeneration:
      // 固定样例也走真实协议映射，避免声明了图片事件却在转换时丢失。
      return {
        type: 'imageGeneration',
        id: item.data.id,
        status: item.data.status,
        revisedPrompt: item.data.revisedPrompt,
        ...(item.data.output.type === 'inline'
          ? { result: item.data.output.result }
          : { fileId: item.data.output.fileId }),
        generationId: null,
        failure: null,
        ...(item.data.savedPath ? { savedPath: item.data.savedPath } : {}),
      };
    case ChatRenderItemType.ProposedPlan:
      return {
        type: 'plan',
        id: item.data.id,
        text: item.data.text,
      };
    case ChatRenderItemType.ParentAgentTask:
      return { type: 'agentTaskMessage', id: item.data.id, text: item.data.text };
    case ChatRenderItemType.TurnFailure:
    case ChatRenderItemType.PlanUpdate:
    case ChatRenderItemType.HookRun:
    case ChatRenderItemType.GuardianReview:
    case ChatRenderItemType.ModelSwitch:
      return null;
  }
}

export function mockPatchFromRenderItems(
  renderItems: ChatRenderItem[],
): Pick<SessionStatePayload, 'turns' | 'turnOverlays' | 'runtimeRenderEvents' | 'itemOverlays'> {
  const turns: AppServerTurn[] = [];
  const turnOverlays: SessionStatePayload['turnOverlays'] = {};
  const runtimeRenderEvents: SessionStatePayload['runtimeRenderEvents'] = [];
  const modelSwitches: Extract<ChatRenderItem, { type: typeof ChatRenderItemType.ModelSwitch }>['data'][] = [];
  const itemOverlays: SessionStatePayload['itemOverlays'] = {};
  const occupiedTurnIds = new Set(renderItems.flatMap((item) =>
    item.turnId === undefined ? [] : [item.turnId],
  ));
  let syntheticTurnOrdinal = 0;
  let currentTurn: AppServerTurn | null = null;
  const currentTurnId = () => currentTurn?.id ?? null;

  function nextSyntheticTurnId() {
    let id: string;
    do {
      id = `mock-turn-${++syntheticTurnOrdinal}`;
    } while (occupiedTurnIds.has(id));
    return id;
  }

  const ensureTurn = ({
    turnId, startedAtMs, completedAtMs, durationMs,
  }: { turnId?: string; startedAtMs?: number | null; completedAtMs?: number | null; durationMs?: number | null }) => {
    if (currentTurn) {
      if (completedAtMs != null) currentTurn.completedAt = Math.floor(completedAtMs / 1000);
      if (durationMs != null) currentTurn.durationMs = durationMs;
      return currentTurn;
    }
    currentTurn = {
      id: turnId ?? nextSyntheticTurnId(),
      items: [],
      clientTurnId: null,
      rootTurnId: null,
      itemsView: 'full',
      status: 'completed',
      error: null,
      startedAt: startedAtMs == null ? null : Math.floor(startedAtMs / 1000),
      completedAt: completedAtMs == null ? null : Math.floor(completedAtMs / 1000),
      durationMs: durationMs ?? null,
    };
    turns.push(currentTurn);
    for (const data of modelSwitches.splice(0)) {
      runtimeRenderEvents.push({
        type: 'model_switch',
        data: { ...data, beforeTurnId: currentTurn.id },
      });
    }
    return currentTurn;
  };

  const currentTurnOverlay = () => {
    if (!currentTurn) return null;
    const currentOverlay = turnOverlays[currentTurn.id] ?? {};
    turnOverlays[currentTurn.id] = currentOverlay;
    return currentOverlay;
  };

  const interactionPlacement = (): TurnEventPlacement => {
    if (
      currentTurn &&
      !currentTurn.items.some((item) => item.type === 'agentMessage' && item.phase === 'final_answer')
    ) {
      return { type: 'beforeFinalReply', turnId: currentTurn.id };
    }
    return { type: 'standalone' };
  };

  for (const item of renderItems) {
    if (item.type === ChatRenderItemType.ModelSwitch) {
      modelSwitches.push(item.data);
      continue;
    }
    if (item.type === ChatRenderItemType.ContextCompaction) {
      itemOverlays[item.data.id] = { contextCompactionStatus: item.data.status };
    }
    const startsTurn = item.turnId !== undefined
      ? currentTurnId() !== item.turnId
      : item.type === ChatRenderItemType.UserMessage ||
        item.type === ChatRenderItemType.ParentAgentTask ||
        item.type === ChatRenderItemType.IncomingConversationQuestion;
    if (startsTurn) {
      currentTurn = null;
    }
    if (
      (item.type === ChatRenderItemType.Exec ||
        item.type === ChatRenderItemType.FileChange ||
        item.type === ChatRenderItemType.McpToolCall ||
        item.type === ChatRenderItemType.CollabToolCall) &&
      item.data.guardianReview
    ) {
      itemOverlays[item.data.id] = { guardianReview: item.data.guardianReview };
    }
    const threadItem = mockThreadItemFromRenderItem(item);
    if (threadItem) {
      const timing = item.type === ChatRenderItemType.UserMessage
        ? { startedAtMs: item.data.turnStartedAtMs }
        : item.type === ChatRenderItemType.AgentMessage
          ? { completedAtMs: item.data.turnCompletedAtMs, durationMs: item.data.turnDurationMs }
          : {};
      const turn = ensureTurn({ ...timing, turnId: item.turnId });
      turn.items.push(threadItem);
      if (mockToolRunning(threadItem, item)) {
        const overlay = currentTurnOverlay()!;
        overlay.toolLifecycle = { ...overlay.toolLifecycle, [threadItem.id]: 'running' };
      }
      if (
        (item.type === ChatRenderItemType.AgentMessage || item.type === ChatRenderItemType.Reasoning) &&
        item.data.isStreaming
      ) {
        turn.status = 'inProgress';
        itemOverlays[item.data.id] = { streamLifecycle: { type: 'streaming' } };
      }
      continue;
    }
    if (item.type === ChatRenderItemType.TurnFailure) {
      const turn = ensureTurn({ turnId: item.turnId });
      turn.status = 'failed';
      turn.error = item.data.message
        ? { message: item.data.message, codexErrorInfo: null, additionalDetails: null, misalignment: null }
        : null;
    } else if (item.type === ChatRenderItemType.HookRun) {
      const overlay = currentTurnOverlay();
      if (overlay) overlay.hookRuns = [...(overlay.hookRuns ?? []), item.data];
      else runtimeRenderEvents.push({ type: 'hook_run', data: item.data });
    } else if (item.type === ChatRenderItemType.GuardianReview)
      runtimeRenderEvents.push({
        type: 'guardian_review',
        data: item.data,
        placement: interactionPlacement(),
      });
    else if (item.type === ChatRenderItemType.PlanUpdate) {
      const overlay = currentTurnOverlay();
      if (overlay) overlay.planUpdate = item.data;
      else runtimeRenderEvents.push({ type: 'plan_update', data: item.data });
    } else if (item.type === ChatRenderItemType.RequestUserInput) {
      runtimeRenderEvents.push({
        type: 'request_user_input',
        data: item.data,
        placement: interactionPlacement(),
      });
    }
  }

  return { turns, turnOverlays, runtimeRenderEvents, itemOverlays };
}

export function mockRenderItems(session: SessionStatePayload): ChatRenderItem[] {
  return renderItemsFromSession(session);
}
