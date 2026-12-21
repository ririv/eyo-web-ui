export type AgentViewportToolbarEdge = 'left' | 'right';

export type AgentViewportToolbarVerticalPlacement =
  | { type: 'top-anchor' }
  | { type: 'relative'; centerRatio: number };

export type AgentViewportExpandedToolbarGesture =
  | { type: 'collapse'; edge: AgentViewportToolbarEdge }
  | { type: 'move' };

export const DEFAULT_AGENT_VIEWPORT_TOOLBAR_VERTICAL_PLACEMENT: AgentViewportToolbarVerticalPlacement =
  {
    type: 'top-anchor',
  };

export function resolveAgentViewportToolbarEdge(
  pointerX: number,
  viewportWidth: number,
): AgentViewportToolbarEdge {
  return pointerX < viewportWidth / 2 ? 'left' : 'right';
}

export function resolveAgentViewportExpandedToolbarGesture({
  startX,
  startY,
  endX,
  endY,
  collapseDistance = 18,
}: {
  startX: number;
  startY: number;
  endX: number;
  endY: number;
  collapseDistance?: number;
}): AgentViewportExpandedToolbarGesture {
  const deltaX = endX - startX;
  const deltaY = endY - startY;
  if (Math.abs(deltaX) >= collapseDistance && Math.abs(deltaX) > Math.abs(deltaY)) {
    return { type: 'collapse', edge: deltaX < 0 ? 'left' : 'right' };
  }
  return { type: 'move' };
}

export function clampAgentViewportToolbarCenterY(
  centerY: number,
  toolbarHeight: number,
  viewportHeight: number,
  margin = 8,
): number {
  const halfHeight = toolbarHeight / 2;
  const minimum = margin + halfHeight;
  const maximum = viewportHeight - margin - halfHeight;
  return Math.min(Math.max(centerY, minimum), Math.max(minimum, maximum));
}

export function resolveAgentViewportToolbarCenterY(
  centerRatio: number,
  toolbarHeight: number,
  viewportHeight: number,
  margin = 8,
): number {
  return clampAgentViewportToolbarCenterY(
    centerRatio * viewportHeight,
    toolbarHeight,
    viewportHeight,
    margin,
  );
}

export function resolveAgentViewportToolbarTop(
  centerRatio: number,
  toolbarHeight: number,
  viewportHeight: number,
  margin = 8,
): number {
  return (
    resolveAgentViewportToolbarCenterY(centerRatio, toolbarHeight, viewportHeight, margin) -
    toolbarHeight / 2
  );
}
