import type { JsonValue } from './json.js';
import type { IconAsset } from '@ririv/icons';

/*
 * 会话正文的渲染模型。它只描述界面需要展示的内容，不引用任何后端协议类型；
 * 后端适配层负责把各自的协议数据转换成这里的结构。
 */

export const ChatRenderItemType = {
  UserMessage: 'user_message',
  IncomingConversationQuestion: 'incoming_conversation_question',
  ParentAgentTask: 'parent_agent_task',
  AgentMessage: 'agent_message',
  TurnFailure: 'turn_failure',
  Reasoning: 'reasoning',
  Exec: 'exec',
  FileChange: 'file_change',
  McpToolCall: 'mcp_tool_call',
  ClientToolCall: 'client_tool_call',
  CollabToolCall: 'collab_tool_call',
  WebSearch: 'web_search',
  HookRun: 'hook_run',
  GuardianReview: 'guardian_review',
  ProposedPlan: 'proposed_plan',
  PlanUpdate: 'plan_update',
  ImageView: 'image_view',
  ImageGeneration: 'image_generation',
  RequestUserInput: 'request_user_input',
  Sleep: 'sleep',
  ContextCompaction: 'context_compaction',
  ModelSwitch: 'model_switch',
} as const;
export type ChatRenderItemType = (typeof ChatRenderItemType)[keyof typeof ChatRenderItemType];

export const PlanStepStatus = {
  Pending: 'pending',
  InProgress: 'in_progress',
  Completed: 'completed',
} as const;
export type PlanStepStatus = (typeof PlanStepStatus)[keyof typeof PlanStepStatus];

export const ExecStatus = {
  Running: 'running',
  Success: 'success',
  Failed: 'failed',
} as const;
export type ExecStatus = (typeof ExecStatus)[keyof typeof ExecStatus];

/** 用户消息 */
export interface UserMessage {
  id: string;
  content: string;
  imageUrls?: string[];
  delivery?: 'steer-unconfirmed';
  /** 所属 turn 的开始时间，Unix 毫秒。 */
  turnStartedAtMs?: number | null;
}

export interface IncomingConversationQuestion {
  id: string;
  fromThreadId: string;
  question: string;
}

/** Agent 消息在 turn 中的语义阶段。 */
export type AgentMessagePhase = 'commentary' | 'partial_answer' | 'final_answer';

/** Agent 消息 */
export interface AgentMessage {
  id: string;
  content: string;
  isStreaming: boolean; // 是否正在流式生成
  /** 消息在 turn 中的语义阶段；未知时为 null。 */
  phase: AgentMessagePhase | null;
  /** 所属 turn 的完成时间，Unix 毫秒。 */
  turnCompletedAtMs?: number | null;
  /** 所属 turn 的完整执行耗时，由后端在 turn 完成时提供。 */
  turnDurationMs?: number | null;
}

/** 命令被解析出的语义动作，用于把 shell 命令展示成「读取」「搜索」等可读标题。 */
export type CommandAction =
  | { type: 'read'; command: string; name: string; path: string }
  | { type: 'listFiles'; command: string; path: string | null }
  | { type: 'search'; command: string; query: string | null; path: string | null }
  | { type: 'unknown'; command: string };

/** 执行命令（如 Shell 命令） */
export interface Exec {
  id: string;
  command: string;
  displayCommand?: string;
  commandActions?: CommandAction[];
  guardianReview?: GuardianReviewItem | null;
  cwd?: string | null;
  status: ExecStatus; // 运行状态
  output: string; // 命令输出内容
  durationMs: number | null; // 执行耗时（毫秒）
  exitCode: number | null; // 退出码
}

export type FileChangeKind = { type: 'add' } | { type: 'delete' } | { type: 'update' };

/** 单个文件的改动及其统一 diff 文本。 */
export interface FileChangeEntry {
  path: string;
  kind: FileChangeKind;
  diff: string;
}

export interface FileChange {
  id: string;
  status: ExecStatus;
  fileCount: number;
  changes: FileChangeEntry[];
  output: string;
  guardianReview?: GuardianReviewItem | null;
}

/** MCP 工具返回结果。 */
export interface McpToolResult {
  content: JsonValue[];
  structuredContent: JsonValue | null;
}

export type McpToolCallState =
  | { type: 'running'; progressMessage: string | null }
  | { type: 'completed'; result: McpToolResult | null; durationMs: number | null }
  | {
      type: 'failed';
      result: McpToolResult | null;
      errorMessage: string | null;
      durationMs: number | null;
    };

export interface McpToolCall {
  id: string;
  server: string;
  environmentId: string | null;
  tool: string;
  arguments: JsonValue;
  state: McpToolCallState;
  guardianReview?: GuardianReviewItem | null;
}

/** 与 agent-ui 支持的语言一一对应的文本。 */
export type LocalizedText = Readonly<{ en: string; zh: string }>;

export type ClientToolPresentation =
  | {
      type: 'command';
      arguments: JsonValue;
      command: string;
      description: string;
      workdir: string | null;
    }
  | {
      type: 'generic';
      arguments: JsonValue;
    }
  | { type: 'conversationQuestion'; arguments: JsonValue }
  | {
      /** 宿主插件的运行调用；名称在调用完成时由宿主固化，运行中为 null。 */
      type: 'plugin';
      arguments: JsonValue;
      name: LocalizedText | null;
    };

export interface ClientToolCall {
  id: string;
  namespace: string | null;
  tool: string;
  status: ExecStatus;
  presentation: ClientToolPresentation;
  output: string | null;
  /** 调用详情读取宿主交付的原始内容块，不读取卡片拼接出的文字。 */
  rawOutput?: readonly JsonValue[] | null;
  imageUrls: readonly string[];
  durationMs: number | null;
}

export type SubAgentActivityKind = 'started' | 'interacted' | 'interrupted' | 'completed';

type CollabToolCallBase = {
  id: string;
  status: ExecStatus;
  guardianReview?: GuardianReviewItem | null;
};

export type CollabToolCall = CollabToolCallBase &
  (
    | { kind: 'wait' }
    | {
        kind: 'activity';
        activity: SubAgentActivityKind;
        agentThreadId: string;
        /** 子 Agent 展示名，由宿主按会话解析；会话尚未加载时为 null。 */
        agentName: string | null;
        agentPath: string;
        model: string | null;
        modelProviderIcon?: IconAsset;
        reasoningEffort: string | null;
      }
  );

export interface WebSearchResult {
  title: string;
  url: string;
}

export interface WebSearchItem {
  id: string;
  actionType: 'search' | 'openPage' | 'findInPage' | 'other';
  detail: string | null;
  arguments?: JsonValue;
  results: readonly WebSearchResult[];
  canReadCall?: boolean;
}

export interface WebSearchCallDetails {
  arguments: string;
  output: string | readonly JsonValue[];
  failed: boolean;
}

export type HookEventName =
  | 'preModelRequest'
  | 'postModelRequest'
  | 'preToolUse'
  | 'permissionRequest'
  | 'postToolUse'
  | 'preCompact'
  | 'postCompact'
  | 'sessionStart'
  | 'sessionEnd'
  | 'userPromptSubmit'
  | 'subagentStart'
  | 'subagentStop'
  | 'stop'
  | 'interrupt';

export interface HookRunEntry {
  kind: 'warning' | 'stop' | 'feedback' | 'context' | 'error';
  text: string;
}

export interface HookRunItem {
  id: string;
  eventName: HookEventName;
  status: 'running' | 'completed' | 'failed' | 'blocked' | 'stopped';
  statusMessage: string | null;
  entries: HookRunEntry[];
}

/** 自动审查所针对的动作，只保留界面描述动作所需的字段。 */
export type GuardianReviewAction =
  | { type: 'command'; command: string; cwd: string }
  | { type: 'execve'; program: string; argv: string[]; cwd: string }
  | { type: 'writeStdin'; processId: string; stdin: string; cwd: string }
  | { type: 'applyPatch'; cwd: string; files: string[] }
  | { type: 'networkAccess'; target: string; host: string; port: number }
  | { type: 'mcpToolCall'; server: string; toolName: string }
  | { type: 'requestPermissions'; reason: string | null };

export interface GuardianReviewItem {
  id: string;
  status: 'inProgress' | 'approved' | 'denied' | 'timedOut' | 'aborted';
  action: GuardianReviewAction;
  rationale: string | null;
}

export type ReasoningTiming =
  | { type: 'running'; startedAtMs: number }
  | { type: 'finished'; durationMs: number };

/** 提供方返回的思考内容，以及实时计时或已记录的单条思考耗时。 */
export interface ReasoningItem {
  id: string;
  /** 保存服务端的摘要分段；数组位置对应流式协议的 summaryIndex。 */
  summary: string[];
  content: string;
  isStreaming: boolean;
  timing?: ReasoningTiming;
}

/** 计划中的单个步骤 */
export interface PlanStep {
  text: string;
  status: PlanStepStatus;
}

/** 任务计划更新 */
export interface PlanUpdate {
  id: string;
  explanation?: string; // 计划说明
  steps: PlanStep[]; // 步骤列表
}

/** Plan mode 生成的完整计划正文。 */
export interface ProposedPlan {
  id: string;
  text: string;
}

/** 查看本地图像 */
export interface ImageViewItem {
  id: string;
  path: string;
}

/** 图像生成 */
export interface ImageGenerationItem {
  id: string;
  status: string;
  revisedPrompt: string | null;
  output: { type: 'inline'; result: string } | { type: 'file'; fileId: string };
  savedPath: string | null;
}

/** Agent 主动等待。 */
export interface SleepItem {
  id: string;
  durationMs: number;
}

export type ContextCompactionStatus = 'running' | 'completed' | 'failed' | 'interrupted';

/** 会话上下文压缩的展示状态。 */
export interface ContextCompactionItem {
  id: string;
  status: ContextCompactionStatus;
}

export interface ModelSwitchItem {
  id: string;
  modelName: string | null;
  icon: IconAsset | null;
}

export interface UserInputOption {
  label: string;
  description: string;
}

export interface UserInputQuestion {
  id: string;
  header: string;
  question: string;
  isOther?: boolean;
  isSecret?: boolean;
  options?: UserInputOption[];
}

export type RequestUserInputState =
  | { type: 'resolved' }
  | { type: 'pending' }
  | { type: 'answered'; answers: Record<string, string[]> }
  | { type: 'cancelled' };

export interface RequestUserInputItem {
  id: string;
  questions: UserInputQuestion[];
  state: RequestUserInputState;
}

/** 后台运行的终端任务。 */
export interface BackgroundTask {
  /** 后台进程 ID，用于终止该进程。 */
  id: string;
  /** 对应的命令执行 item，用于从会话事件读取已有输出。 */
  itemId?: string;
  /** 后台终端执行的命令，同时作为胶囊上的展示文案。 */
  command: string;
  /** 命令已产生的输出，为空表示还没有输出。 */
  output?: string | null;
}

/** 会话正文列表项；`type` 决定 `data` 的结构。 */
export type ChatRenderItem = { turnId?: string; activity?: 'running' } & (
  | { type: typeof ChatRenderItemType.UserMessage; data: UserMessage }
  | { type: typeof ChatRenderItemType.IncomingConversationQuestion; data: IncomingConversationQuestion }
  | { type: typeof ChatRenderItemType.ParentAgentTask; data: { id: string; text: string } }
  | { type: typeof ChatRenderItemType.AgentMessage; data: AgentMessage }
  | { type: typeof ChatRenderItemType.TurnFailure; data: { id: string; message: string | null } }
  | { type: typeof ChatRenderItemType.Reasoning; data: ReasoningItem }
  | { type: typeof ChatRenderItemType.Exec; data: Exec }
  | { type: typeof ChatRenderItemType.FileChange; data: FileChange }
  | { type: typeof ChatRenderItemType.McpToolCall; data: McpToolCall }
  | { type: typeof ChatRenderItemType.ClientToolCall; data: ClientToolCall }
  | { type: typeof ChatRenderItemType.CollabToolCall; data: CollabToolCall }
  | { type: typeof ChatRenderItemType.WebSearch; data: WebSearchItem }
  | { type: typeof ChatRenderItemType.HookRun; data: HookRunItem }
  | { type: typeof ChatRenderItemType.GuardianReview; data: GuardianReviewItem }
  | { type: typeof ChatRenderItemType.ProposedPlan; data: ProposedPlan }
  | { type: typeof ChatRenderItemType.PlanUpdate; data: PlanUpdate }
  | { type: typeof ChatRenderItemType.ImageView; data: ImageViewItem }
  | { type: typeof ChatRenderItemType.ImageGeneration; data: ImageGenerationItem }
  | { type: typeof ChatRenderItemType.RequestUserInput; data: RequestUserInputItem }
  | { type: typeof ChatRenderItemType.Sleep; data: SleepItem }
  | { type: typeof ChatRenderItemType.ContextCompaction; data: ContextCompactionItem }
  | { type: typeof ChatRenderItemType.ModelSwitch; data: ModelSwitchItem });

/** 服务端排队、尚未开始执行的用户消息；正文由宿主从原始输入提取。 */
export interface QueuedTurn {
  id: string;
  text: string;
}
