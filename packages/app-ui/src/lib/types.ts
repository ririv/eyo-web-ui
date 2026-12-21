import type { AppServerTurn } from '@ririv/codex-api';
import type { ConversationTokenUsage, EffectiveConversationPermission } from '@ririv/codex-api-adapter';
import type {
  ContextCompactionStatus,
  GuardianReviewItem,
  HookRunItem,
  ModelSwitchItem,
  PendingInteraction,
  PlanUpdate,
  RequestUserInputItem,
  ReasoningTiming,
  BackgroundTask,
} from '@ririv/agent-ui';

/*
 * 应用层状态模型。会话正文与交互请求的渲染模型属于 @ririv/agent-ui，
 * 这里只保留应用自身的全局状态、会话运行期状态和侧栏数据。
 */

export const MessageRole = {
  User: 'user',
  Agent: 'agent',
  System: 'system',
} as const;
export type MessageRole = (typeof MessageRole)[keyof typeof MessageRole];

export const McpServerState = {
  Starting: 'starting',
  Ready: 'ready',
  Cancelled: 'cancelled',
  Failed: 'failed',
} as const;
export type McpServerState = (typeof McpServerState)[keyof typeof McpServerState];

export const SessionListView = {
  Tree: 'tree',
  Flat: 'flat',
} as const;
export type SessionListView = (typeof SessionListView)[keyof typeof SessionListView];

/** 推理和助手正文的实时输出阶段。 */
export type StreamLifecycle = { type: 'streaming' } | { type: 'completed' };

export interface ThreadItemOverlay {
  contextCompactionStatus?: ContextCompactionStatus;
  streamLifecycle?: StreamLifecycle;
  reasoningTiming?: ReasoningTiming;
  guardianReview?: GuardianReviewItem | null;
  mcpProgressMessage?: string | null;
}

export interface TurnOverlay {
  planUpdate?: PlanUpdate | null;
  hookRuns?: HookRunItem[];
  toolLifecycle?: Partial<Record<string, 'running' | 'completed'>>;
}

export const RuntimeRenderEventType = {
  HookRun: 'hook_run',
  GuardianReview: 'guardian_review',
  PlanUpdate: 'plan_update',
  RequestUserInput: 'request_user_input',
  ModelSwitch: 'model_switch',
} as const;
export type RuntimeRenderEventType =
  (typeof RuntimeRenderEventType)[keyof typeof RuntimeRenderEventType];

export type TurnEventPlacement =
  | { type: 'standalone' }
  | { type: 'beforeFinalReply'; turnId: string };

export type RuntimeRenderEvent =
  | { type: typeof RuntimeRenderEventType.HookRun; data: HookRunItem }
  | {
      type: typeof RuntimeRenderEventType.GuardianReview;
      data: GuardianReviewItem;
      placement: TurnEventPlacement;
    }
  | { type: typeof RuntimeRenderEventType.PlanUpdate; data: PlanUpdate }
  | {
      type: typeof RuntimeRenderEventType.RequestUserInput;
      data: RequestUserInputItem;
      placement: TurnEventPlacement;
    }
  | {
      type: typeof RuntimeRenderEventType.ModelSwitch;
      data: ModelSwitchItem & { beforeTurnId: string };
    };

export type ConversationModelIdentity = { model: string; modelProvider: string };

export type ConversationModelBoundary =
  | { type: 'unchanged'; model: ConversationModelIdentity }
  | {
      type: 'awaitingTurn';
      previous: ConversationModelIdentity;
      model: ConversationModelIdentity;
      modelName: string | null;
      lastTurnId: string | null;
    };

/** 尚未创建真实线程的新会话意图；首条消息发送时才会物化。 */
export type NewSessionIntent =
  | { type: 'default' }
  | { type: 'project'; projectId: string };

export interface SessionStatePayload {
  sessionItem: SessionListItem;
  /** 宿主确认的会话权限；未收到快照时不把宿主默认值当成已确认。 */
  permissionMode?: EffectiveConversationPermission;
  /** app-server v2 标准会话正文模型，作为历史和实时正文的状态源。 */
  turns: AppServerTurn[];
  /** 针对标准 Turn 的运行期附加状态。 */
  turnOverlays: Record<string, TurnOverlay>;
  /** 不在标准协议正文中、但需要显示在会话时间线里的运行期补充项。 */
  runtimeRenderEvents: RuntimeRenderEvent[];
  /** 正文使用的模型分界；已确认的选择要等到新一轮开始才落到正文。 */
  modelBoundary?: ConversationModelBoundary;
  /** 针对标准 ThreadItem 的临时 UI 附加状态。 */
  itemOverlays: Record<string, ThreadItemOverlay>;
  /** 分页游标 */
  historyCursor: string | null;
  /** 是否还有更早的历史记录可供加载 */
  hasMoreHistory: boolean;

  /** 按到达顺序处理的交互请求；界面只展示队首。 */
  pendingInteractions: PendingInteraction[];

  /** 全局运行状态：Agent 是否正在忙碌（控制底部 Spinner） */
  agentTurnRunning: boolean;
  /** 当前运行中的 Turn ID */
  currentTurnId: string | null;
  /** 当前运行中的 Turn 开始时间，Unix 毫秒。 */
  currentTurnStartedAtMs: number | null;
  /** 本地收到的子代理正文顺序，不从历史快照推断。 */
  subagentReplyActivity?: {
    turnId: string;
    itemIds: readonly string[];
    latestOrder: number;
  };
  /** MCP 服务器启动状态 */
  mcpStartupStatus: Record<string, McpStartupStatus> | null;
  /** 本会话外部执行环境最近一次连接的状态；连上后清空。 */
  environmentConnection?: EnvironmentConnectionStatus | null;
  /** 当前正在运行的后台任务列表（如浏览器操作、文件索引等） */
  activeBackgroundTasks: BackgroundTask[];
  /** 会话是否正在初始化/加载中（用于显示骨架屏） */
  isLoading?: boolean;
  tokenUsage?: ConversationTokenUsage | null;
}

/** 客户端已加载的会话快照，以 threadId 为键。 */
export type SessionSnapshot = Readonly<Record<string, SessionStatePayload>>;

/** 导航和呈现只读取会话元信息与忙碌状态，不订阅正文。 */
export type SessionOverview = Pick<
  SessionStatePayload,
  'sessionItem' | 'agentTurnRunning' | 'activeBackgroundTasks' | 'pendingInteractions'
>;
export type SessionOverviewIndex = Readonly<Record<string, SessionOverview>>;

/** 宿主活动时间精确到秒；同秒内的实时轮次保留客户端收到的先后。 */
export type SessionRecency =
  | { at: number; source: 'server' }
  | { at: number; source: 'turn'; turnId: string; order: number };

export interface SessionListItem {
  threadId: string;
  modelIdentity?: ConversationModelIdentity;
  projectId?: string | null;
  /** 未公布的环境不覆盖已有记录；null 表示明确没有绑定环境。 */
  primaryEnvironmentId?: string | null;
  title: string;
  lastModified: string;
  /** 未提供最近活动时间的会话排在有时间的会话之后。 */
  recency?: SessionRecency;
  cwd?: string;
  parentThreadId: string | null;
  agentNickname: string | null;
  agentRole: string | null;
  /** 上游未加载线程时可能尚未公布输入能力。 */
  canAcceptDirectInput: boolean | null;
  /** 位于置顶分区；缺省视为未置顶。 */
  pinned?: boolean;
}

export interface WorkspaceItem {
  id: string;
  name: string;
  path: string;
  /**
   * 该目录所属的执行环境；`null` 表示本机。
   *
   * 路径只在它所属的环境里有意义，远端的 `/home/user/proj` 和本机的同名路径是两个不同目录，
   * 所以工作区必须记住自己属于哪个环境，否则切换环境后会把路径发到一个根本不存在它的机器上。
   */
  environmentId: string | null;
}

export type EnvironmentConnectionStatus =
  | { state: 'connecting'; environmentId: string; name: string }
  | { state: 'failed'; environmentId: string; name: string; error: string };

export type McpStartupStatus =
  | { state: typeof McpServerState.Starting }
  | { state: typeof McpServerState.Ready }
  | { state: typeof McpServerState.Cancelled }
  | { state: typeof McpServerState.Failed; error: string };
