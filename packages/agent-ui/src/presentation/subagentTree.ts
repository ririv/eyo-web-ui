import type { SubagentNode } from '../model/index.js';

export function countSubagentTree(nodes: readonly SubagentNode[]): number {
  return nodes.reduce((count, node) => count + 1 + countSubagentTree(node.children), 0);
}

/** 统计仍在执行、且无需用户处理的子代理数；等待中的单独由 countWaitingSubagents 统计。 */
export function countRunningSubagents(nodes: readonly SubagentNode[]): number {
  return nodes.reduce(
    (count, node) =>
      count + Number(node.status === 'running') + countRunningSubagents(node.children),
    0,
  );
}

/** 统计等待用户处理的子代理数，同一代理的多个请求只计一次。 */
export function countWaitingSubagents(nodes: readonly SubagentNode[]): number {
  return nodes.reduce(
    (count, node) =>
      count + Number(node.status === 'waiting') + countWaitingSubagents(node.children),
    0,
  );
}

/** 按树序（先父后子）展开全部子代理。 */
function flattenSubagentTree(nodes: readonly SubagentNode[]): SubagentNode[] {
  return nodes.flatMap((node) => [node, ...flattenSubagentTree(node.children)]);
}

/**
 * 待处理优先；运行中先比较新回复到达顺序，再比较启动时间。
 * 同优先级、无明确先后时保持树序。
 */
export function findActiveSubagent(nodes: readonly SubagentNode[]): SubagentNode | null {
  let active: { node: SubagentNode; waiting: boolean; replyOrder: number; startedAtMs: number } | null = null;
  for (const node of flattenSubagentTree(nodes)) {
    if (node.status !== 'waiting' && node.status !== 'running') continue;
    const waiting = node.status === 'waiting';
    const replyOrder = waiting ? 0 : (node.replyOrder ?? 0);
    const startedAtMs = node.startedAtMs ?? Number.NEGATIVE_INFINITY;
    if (
      active === null ||
      (waiting && !active.waiting) ||
      (waiting === active.waiting && (replyOrder > active.replyOrder ||
        (replyOrder === active.replyOrder && startedAtMs > active.startedAtMs)))
    ) {
      active = { node, waiting, replyOrder, startedAtMs };
    }
  }
  return active?.node ?? null;
}
