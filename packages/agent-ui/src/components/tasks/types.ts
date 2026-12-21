import type { SubagentNode } from '../../model/index.js';

/** 当前主会话派生出的子代理树；只在主会话的任务轨道出现，子代理会话里由顶栏负责切换。 */
export type TrackSubagents = {
  root: { threadId: string; label: string };
  nodes: SubagentNode[];
  /** 当前所在线程；主会话时等于 root.threadId，进入子代理后用于高亮。 */
  currentThreadId: string;
};
