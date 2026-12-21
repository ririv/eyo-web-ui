import { readDisplayCommand } from './command-presentation';
import type {
  AppServerFileUpdateChange,
  AppServerCommandAction,
  AppServerThreadItem,
  AppServerTurn,
} from '@ririv/codex-api';
import {
  ExecStatus,
  ChatRenderItemType,
  PlanStepStatus,
  type ChatRenderItem,
  type ClientToolPresentation,
  type FileChange,
  type WebSearchResult,
} from '@ririv/agent-ui';
import { appPluginRunPresentation } from '$lib/plugins/appPluginToolPresentation';
import { recordedReasoningTiming } from './reasoning-timing';

function readOptionalStringArray(fieldName: string, value: unknown): string[] {
  if (value == null) return [];
  if (!Array.isArray(value)) {
    throw new TypeError(`thread item ${fieldName} 必须是字符串数组`);
  }
  if (!value.every((entry) => typeof entry === 'string')) {
    throw new TypeError(`thread item ${fieldName} 必须只包含字符串`);
  }
  return value;
}

function mapReasoningContent(
  item: Extract<AppServerThreadItem, { type: 'reasoning' }>,
): string | null {
  const runtimeItem = item as { content?: unknown };
  // 保持协议中的正文与摘要分开，由各展示入口选择对应内容。
  const content = readOptionalStringArray('reasoning.content', runtimeItem.content).join('\n');
  return content.trim() ? content : null;
}

function commandActions(
  item: Extract<AppServerThreadItem, { type: 'commandExecution' }>,
): AppServerCommandAction[] {
  return item.commandActions;
}

function fileChangeData(
  id: string,
  item: Extract<AppServerThreadItem, { type: 'fileChange' }>,
): FileChange {
  const changes: AppServerFileUpdateChange[] = Array.isArray(item.changes) ? item.changes : [];
  return {
    id,
    status: mapExecStatus(item.status),
    fileCount: changes.length,
    changes,
    output: '',
  };
}

type WebSearchThreadItem = Extract<AppServerThreadItem, { type: 'webSearch' }>;

function webSearchText(item: WebSearchThreadItem) {
  if (item.action?.type === 'search') {
    const queries = item.action.queries?.filter(Boolean).join(', ');
    return { actionType: 'search' as const, detail: queries || item.action.query || item.query };
  }
  if (item.action?.type === 'openPage') {
    return { actionType: 'openPage' as const, detail: item.action.url ?? item.query };
  }
  if (item.action?.type === 'findInPage') {
    return {
      actionType: 'findInPage' as const,
      detail: [item.action.pattern, item.action.url].filter(Boolean).join(' · ') || item.query,
    };
  }
  return { actionType: 'other' as const, detail: item.query };
}

function webSearchResults(results: WebSearchThreadItem['results']): WebSearchResult[] {
  const pages = new Map<string, WebSearchResult>();
  for (const result of results ?? []) {
    if (!result || typeof result !== 'object' || Array.isArray(result)) continue;
    if (result.type !== 'text_result' || typeof result.title !== 'string' || typeof result.url !== 'string') continue;
    const title = result.title.trim();
    if (!title) continue;
    let url: URL;
    try {
      url = new URL(result.url);
    } catch {
      continue;
    }
    if ((url.protocol !== 'https:' && url.protocol !== 'http:') || url.username || url.password) continue;
    if (!pages.has(url.href)) pages.set(url.href, { title, url: url.href });
  }
  return [...pages.values()];
}

function clientToolOutput(item: Extract<AppServerThreadItem, { type: 'clientToolCall' }>) {
  const text: string[] = [];
  const imageUrls: string[] = [];
  for (const content of item.contentItems ?? []) {
    if (content.type === 'inputText') text.push(content.text);
    // 只展示已经随工具返回的栅格图片，不加载工具给出的外部地址。
    if (
      content.type === 'inputImage' &&
      /^data:image\/(?:png|jpeg|webp|gif);base64,[A-Za-z0-9+/]/.test(content.imageUrl)
    ) {
      imageUrls.push(content.imageUrl);
    }
  }
  return { output: text.join('\n') || null, imageUrls };
}

function clientToolPresentation(
  item: Extract<AppServerThreadItem, { type: 'clientToolCall' }>,
  output: string | null,
): ClientToolPresentation {
  const args = item.arguments;
  if (item.namespace === null && item.tool === 'send_message_to_thread') {
    return { type: 'conversationQuestion', arguments: args };
  }
  const pluginRun = appPluginRunPresentation({
    namespace: item.namespace,
    tool: item.tool,
    output,
  });
  if (pluginRun) return { type: 'plugin', arguments: args, name: pluginRun.name };
  if (
    typeof args === 'object' &&
    args !== null &&
    !Array.isArray(args) &&
    typeof args.command === 'string' &&
    typeof args.description === 'string'
  ) {
    return {
      type: 'command',
      arguments: args,
      command: args.command,
      description: args.description,
      workdir: typeof args.workdir === 'string' ? args.workdir : null,
    };
  }
  return {
    type: 'generic',
    arguments: args,
  };
}

function mcpToolCallData(id: string, item: Extract<AppServerThreadItem, { type: 'mcpToolCall' }>) {
  const common = {
    id,
    server: item.server,
    environmentId: item.environmentId,
    tool: item.tool,
    arguments: item.arguments,
    appContext: item.appContext,
  };

  switch (item.status) {
    case 'inProgress':
      return { ...common, state: { type: 'running' as const, progressMessage: null } };
    case 'completed':
      return {
        ...common,
        state: { type: 'completed' as const, result: item.result, durationMs: item.durationMs },
      };
    case 'failed':
      return {
        ...common,
        state: {
          type: 'failed' as const,
          result: item.result,
          errorMessage: item.error?.message ?? null,
          durationMs: item.durationMs,
        },
      };
  }
}

/** Keep the user bubble keyed by the same identity before and after server echo. */
export function userMessageRenderId(item: Extract<AppServerThreadItem, { type: 'userMessage' }>) {
  return item.clientId ?? item.id;
}

export function mapUserMessageToRenderItem(
  item: Extract<AppServerThreadItem, { type: 'userMessage' }>,
  startedAt: AppServerTurn['startedAt'] = null,
): Extract<ChatRenderItem, { type: typeof ChatRenderItemType.UserMessage }> {
  const imageUrls = item.content.flatMap((input) =>
    input.type === 'image' && 'url' in input && /^data:image\/(?:png|jpeg|webp);base64,/.test(input.url)
      ? [input.url]
      : [],
  );
  return {
    type: ChatRenderItemType.UserMessage,
    data: {
      id: userMessageRenderId(item),
      content: item.content.map((input) => 'text' in input ? input.text : '').join(''),
      ...(imageUrls.length > 0 ? { imageUrls } : {}),
      turnStartedAtMs: startedAt == null ? null : startedAt * 1000,
    },
  };
}

export function mapV2ThreadItemToRenderItem(
  item: AppServerThreadItem,
  timing?: Pick<AppServerTurn, 'startedAt' | 'completedAt' | 'durationMs'> &
    Partial<Pick<AppServerTurn, 'status'>>,
): ChatRenderItem | null {
  const id = item.id;
  switch (item.type) {
    case 'agentTaskMessage':
      return { type: ChatRenderItemType.ParentAgentTask, data: { id, text: item.text } };
    case 'userMessage':
      return mapUserMessageToRenderItem(item, timing?.startedAt);
    case 'hookPrompt':
      return null;
    case 'functionCallOutput': {
      if (item.namespace !== 'conversation' || item.name !== 'incoming_question' ||
        typeof item.output !== 'string') return null;
      let payload: unknown;
      try {
        payload = JSON.parse(item.output);
      } catch {
        return null;
      }
      if (!payload || typeof payload !== 'object' ||
        !('fromThreadId' in payload) || typeof payload.fromThreadId !== 'string' || !payload.fromThreadId ||
        !('question' in payload) || typeof payload.question !== 'string' || !payload.question.trim()) return null;
      return {
        type: ChatRenderItemType.IncomingConversationQuestion,
        data: { id, fromThreadId: payload.fromThreadId, question: payload.question },
      };
    }
    case 'agentMessage':
      return {
        type: ChatRenderItemType.AgentMessage,
        data: {
          id,
          content: item.text,
          isStreaming: false,
          phase: item.phase,
          turnCompletedAtMs: timing?.completedAt == null ? null : timing.completedAt * 1000,
          turnDurationMs: timing?.durationMs ?? null,
        },
      };
    case 'plan':
      return { type: ChatRenderItemType.ProposedPlan, data: { id, text: item.text } };
    case 'reasoning': {
      const content = mapReasoningContent(item);
      return {
        type: ChatRenderItemType.Reasoning,
        data: {
          id,
          summary: item.summary,
          content: content ?? '',
          isStreaming: false,
          timing: recordedReasoningTiming(item),
        },
      };
    }
    case 'commandExecution':
      return {
        type: ChatRenderItemType.Exec,
        data: {
          id,
          command: item.command,
          displayCommand: readDisplayCommand(item),
          commandActions: commandActions(item),
          cwd: item.cwd,
          status: mapExecStatus(item.status),
          output: item.aggregatedOutput ?? '',
          durationMs: item.durationMs,
          exitCode: item.exitCode,
        },
      };
    case 'fileChange':
      return { type: ChatRenderItemType.FileChange, data: fileChangeData(id, item) };
    case 'mcpToolCall':
      return { type: ChatRenderItemType.McpToolCall, data: mcpToolCallData(id, item) };
    case 'clientToolCall': {
      const result = clientToolOutput(item);
      return {
        type: ChatRenderItemType.ClientToolCall,
        data: {
          id,
          namespace: item.namespace,
          tool: item.tool,
          status: mapExecStatus(item.status),
          presentation: clientToolPresentation(item, result.output),
          rawOutput: item.contentItems,
          ...result,
          durationMs: item.durationMs,
        },
      };
    }
    case 'collabAgentToolCall':
      // V2 等待的是邮箱活动，没有目标列表；派生、互动和结果使用 subAgentActivity。
      if (item.tool !== 'wait' || item.receiverThreadIds.length !== 0) return null;
      return {
        type: ChatRenderItemType.CollabToolCall,
        data: {
          kind: 'wait',
          id,
          status: item.status === 'interrupted' ? ExecStatus.Failed : mapExecStatus(item.status),
        },
      };
    case 'subAgentActivity':
      return {
        type: ChatRenderItemType.CollabToolCall,
        data: {
          kind: 'activity',
          id,
          activity: item.kind,
          agentThreadId: item.agentThreadId,
          agentName: null,
          agentPath: item.agentPath,
          model: item.model,
          reasoningEffort: item.reasoningEffort,
          status: ExecStatus.Success,
        },
      };
    case 'webSearch': {
      const text = webSearchText(item);
      return {
        type: ChatRenderItemType.WebSearch,
        data: {
          id, actionType: text.actionType, detail: text.detail,
          arguments: item.action, results: webSearchResults(item.results),
          // 独立搜索原文在本轮工具回执落盘后读取，不把 item/completed 当作已落盘。
          canReadCall: timing?.status !== undefined && timing.status !== 'inProgress',
        },
      };
    }
    case 'imageGeneration':
      return {
        type: ChatRenderItemType.ImageGeneration,
        data: {
          id,
          status: item.status,
          revisedPrompt: item.revisedPrompt,
          output:
            'fileId' in item
              ? { type: 'file', fileId: item.fileId }
              : { type: 'inline', result: item.result },
          savedPath: item.savedPath ?? null,
        },
      };
    // 历史重建只在 ContextCompacted 上产生此项；实时阶段由 item 生命周期 overlay 覆盖。
    case 'contextCompaction':
      return { type: ChatRenderItemType.ContextCompaction, data: { id, status: 'completed' } };
    case 'imageView':
      return { type: ChatRenderItemType.ImageView, data: { id, path: item.path } };
    case 'sleep':
      return {
        type: ChatRenderItemType.Sleep,
        data: { id, durationMs: item.durationMs },
      };
    // 代码审查模式尚未接入；保留原始协议项，但不伪装成普通正文或状态文本。
    // 接入范围见 devnotes/TODO/代码审查模式.md。
    case 'enteredReviewMode':
    case 'exitedReviewMode':
      return null;
    default:
      return null;
  }
}

function turnErrorMessage(error: AppServerTurn['error']): string | null {
  if (!error?.message.trim()) return null;
  const message = error.message.trim();
  if (message.startsWith('{')) {
    try {
      const body: unknown = JSON.parse(message);
      if (body && typeof body === 'object' && 'error' in body && body.error &&
          typeof body.error === 'object' && 'message' in body.error &&
          typeof body.error.message === 'string' && body.error.message.trim()) {
        return body.error.message.trim();
      }
    } catch {
      // 非 JSON 的服务端错误按原文展示。
    }
  }
  return message;
}

export function mapV2TurnToRenderItems(turn: AppServerTurn): ChatRenderItem[] {
  const items = turn.items.flatMap((item) => {
    const mapped = mapV2ThreadItemToRenderItem(item, turn);
    return mapped ? [{ ...mapped, turnId: turn.id }] : [];
  });
  if (turn.status === 'failed') {
    items.push({
      type: ChatRenderItemType.TurnFailure,
      turnId: turn.id,
      data: { id: turn.id, message: turnErrorMessage(turn.error) },
    });
  }
  return items;
}

export function renderItemsFromTurns(turns: AppServerTurn[]): ChatRenderItem[] {
  return turns.flatMap(mapV2TurnToRenderItems);
}

export function mapExecStatus(v: string) {
  if (v === 'completed' || v === 'success') return ExecStatus.Success;
  if (v === 'failed' || v === 'error' || v === 'declined') return ExecStatus.Failed;
  return ExecStatus.Running;
}

export function mapPlanStatus(v: string) {
  if (v === PlanStepStatus.Completed) return PlanStepStatus.Completed;
  if (v === PlanStepStatus.InProgress || v === 'inProgress') return PlanStepStatus.InProgress;
  return PlanStepStatus.Pending;
}
