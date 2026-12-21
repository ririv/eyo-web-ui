export type AgentViewportRenderer = { type: 'native' } | { type: 'mock' } | { type: 'unsupported' };

/** Web 副屏只属于显式 Mock，缺少原生能力不能被解释为允许使用旧 Web 实现。 */
export function resolveAgentViewportRenderer(
  mock: boolean,
  nativeFloatingChat: boolean,
): AgentViewportRenderer {
  if (nativeFloatingChat) return { type: 'native' };
  return mock ? { type: 'mock' } : { type: 'unsupported' };
}
