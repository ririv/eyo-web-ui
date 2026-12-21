import {
  type AppServerCollaborationMode,
  type AppServerMcpServerElicitationRequestParams,
  type AppServerMcpServerElicitationRequestResponse,
  type AppServerQueuedSubmission,
  type AppServerThreadStartParams,
  type AppServerThreadTokenUsage,
  type AppServerTurnStartParams,
  type AppServerUserInput,
} from '@ririv/codex-api';
import type {
  ElicitationContent,
  ElicitationMetadata,
  ElicitationMode,
  ElicitationSchema,
} from '@ririv/agent-ui/model';
import {
  DEFAULT_NEW_CONVERSATION_PERMISSION,
  toProtocolConversationPermission,
  type ConversationPermissionMode,
} from './conversationPermissions';

export type ImageDetail = 'auto' | 'low' | 'high' | 'original';

/** 输入区拥有的内容模型；协议专属的 text_elements 不进入界面。 */
export type ComposerInput =
  | { type: 'text'; text: string }
  | ({ type: 'image'; detail?: ImageDetail } & ({ url: string } | { fileId: string }))
  | { type: 'localImage'; path: string; detail?: ImageDetail }
  | ({ type: 'audio' } & ({ url: string } | { fileId: string }))
  | { type: 'localAudio'; path: string }
  | { type: 'skill'; name: string; path: string }
  | { type: 'mention'; name: string; path: string };

export type ConversationMode = 'chat' | 'plan';

export type ConversationStart = {
  model: string | null;
  modelProvider: string | null;
  serviceTier: string | null;
  cwd: string | null;
  permissionMode?: ConversationPermissionMode;
};

export type ConversationTurnSubmission = {
  threadId: string;
  clientUserMessageId?: string;
  input: ComposerInput[];
  mode: ConversationMode;
};

export type ConversationTurnSteer = {
  threadId: string;
  clientUserMessageId?: string;
  expectedTurnId: string;
  input: ComposerInput[];
};

export type QueuedConversationTurn = {
  id: string;
  input: ComposerInput[];
  clientUserMessageId: string;
};

export type TokenUsageBreakdown = {
  totalTokens: number;
  inputTokens: number;
  cachedInputTokens: number;
  cacheWriteInputTokens: number;
  outputTokens: number;
  reasoningOutputTokens: number;
};

export type ConversationTokenUsage = {
  total: TokenUsageBreakdown;
  last: TokenUsageBreakdown;
  modelContextWindow: number | null;
};

export type {
  ElicitationContent,
  ElicitationMetadata,
  ElicitationMode,
  ElicitationSchema,
} from '@ririv/agent-ui/model';

export type ElicitationRequest = {
  serverName: string;
  message: string;
  mode: ElicitationMode;
  schema?: ElicitationSchema;
  url?: string;
  meta: ElicitationMetadata;
};

export function toProtocolThreadStart(input: ConversationStart): AppServerThreadStartParams {
  return {
    model: input.model,
    modelProvider: input.modelProvider,
    serviceTier: input.serviceTier,
    cwd: input.cwd,
    experimentalRawEvents: false,
    historyMode: 'paginated',
    ...toProtocolConversationPermission(input.permissionMode ?? DEFAULT_NEW_CONVERSATION_PERMISSION),
  };
}

export function toProtocolTurnStart(
  submission: ConversationTurnSubmission,
  current: AppServerCollaborationMode,
): AppServerTurnStartParams {
  const params: AppServerTurnStartParams = {
    threadId: submission.threadId,
    input: submission.input.map(toProtocolUserInput),
    ...(submission.clientUserMessageId ? { clientUserMessageId: submission.clientUserMessageId } : {}),
  };
  const mode = submission.mode === 'plan' ? 'plan' : 'default';
  const { model, reasoning_effort } = current.settings;
  if (!model.trim()) throw new Error('会话没有有效模型，无法发送消息');
  if (mode === current.mode) return params;
  // 切换模式时只替换模式指令；null 让宿主装入目标模式的内置指令。
  return {
    ...params,
    collaborationMode: { mode, settings: { model, reasoning_effort, developer_instructions: null } },
  };
}

export function toProtocolUserInputs(input: ComposerInput[]): AppServerUserInput[] {
  return input.map(toProtocolUserInput);
}

export function toQueuedConversationTurn(
  submission: AppServerQueuedSubmission,
): QueuedConversationTurn {
  return {
    id: submission.id,
    input: submission.input.map(fromProtocolUserInput),
    clientUserMessageId: submission.clientUserMessageId,
  };
}

export function toConversationTokenUsage(usage: AppServerThreadTokenUsage): ConversationTokenUsage {
  return {
    total: toTokenUsageBreakdown(usage.total),
    last: toTokenUsageBreakdown(usage.last),
    modelContextWindow: usage.modelContextWindow,
  };
}

function toTokenUsageBreakdown(usage: AppServerThreadTokenUsage['total']): TokenUsageBreakdown {
  return {
    totalTokens: usage.totalTokens,
    inputTokens: usage.inputTokens,
    cachedInputTokens: usage.cachedInputTokens,
    cacheWriteInputTokens: usage.cacheWriteInputTokens,
    outputTokens: usage.outputTokens,
    reasoningOutputTokens: usage.reasoningOutputTokens,
  };
}

export function toElicitationRequest(
  request: AppServerMcpServerElicitationRequestParams,
): ElicitationRequest {
  switch (request.mode) {
    case 'openaiForm':
    case 'openai/userVerification':
      // 未支持的扩展表单和身份验证挑战不能伪装成可提交的普通表单。
      throw new Error(`Unsupported MCP elicitation mode: ${request.mode}`);
    case 'form':
      return {
        serverName: request.serverName,
        message: request.message,
        mode: request.mode,
        schema: request.requestedSchema as ElicitationSchema,
        meta: request._meta,
      };
    case 'openai/form':
      return {
        serverName: request.serverName,
        message: request.message,
        mode: request.mode,
        meta: request._meta,
      };
    case 'url':
      return {
        serverName: request.serverName,
        message: request.message,
        mode: request.mode,
        url: request.url,
        meta: request._meta,
      };
  }
}

export function toProtocolElicitationResponse(
  action: 'accept' | 'decline' | 'cancel',
  content: ElicitationContent = null,
  meta: ElicitationMetadata = null,
): AppServerMcpServerElicitationRequestResponse {
  return {
    action,
    content: action === 'accept' ? content : null,
    _meta: meta,
  };
}

function toProtocolUserInput(input: ComposerInput): AppServerUserInput {
  switch (input.type) {
    case 'text':
      return { type: 'text', text: input.text, text_elements: [] };
    case 'image':
    case 'localImage':
    case 'audio':
    case 'localAudio':
    case 'skill':
    case 'mention':
      return input;
  }
}

function fromProtocolUserInput(input: AppServerUserInput): ComposerInput {
  switch (input.type) {
    case 'text':
      return { type: 'text', text: input.text };
    case 'image':
    case 'localImage':
    case 'audio':
    case 'localAudio':
    case 'skill':
    case 'mention':
      return input;
  }
}
