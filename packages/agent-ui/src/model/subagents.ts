/** 子代理的展示状态；unknown 表示历史尚未加载，不能视为已完成。 */
export type SubagentStatus =
  | 'waiting'
  | 'running'
  | 'completed'
  | 'failed'
  | 'interrupted'
  | 'unknown';

/** 子代理树节点，由宿主从会话数据派生。 */
export interface SubagentNode {
  threadId: string;
  label: string;
  status: SubagentStatus;
  /** 当前轮次开始时间，用于在多个活跃子代理中挑选最近的一个。 */
  startedAtMs: number | null;
  /** 当前轮次在前端收到新回复的相对顺序。 */
  replyOrder?: number;
  children: SubagentNode[];
}
