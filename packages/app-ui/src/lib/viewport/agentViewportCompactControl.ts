import type { SafeAreaInsets } from '$lib/viewport/safeArea';

export type AgentViewportCompactControlEdge = 'left' | 'right' | 'top' | 'bottom';

export type AgentViewportCompactControlPlacement =
  | { type: 'composer-anchor'; bottomOffset: number }
  | { type: 'free'; xRatio: number; yRatio: number }
  | { type: 'docked'; edge: AgentViewportCompactControlEdge; offsetRatio: number };

export interface AgentViewportCompactControlCenter {
  x: number;
  y: number;
}

export interface AgentViewportCompactControlGeometry {
  width: number;
  height: number;
  viewportMargin: number;
  snapDistance: number;
}

export const DEFAULT_AGENT_VIEWPORT_COMPACT_CONTROL_PLACEMENT: AgentViewportCompactControlPlacement =
  {
    type: 'composer-anchor',
    bottomOffset: 39,
  };

export const DEFAULT_AGENT_VIEWPORT_COMPACT_CONTROL_GEOMETRY: AgentViewportCompactControlGeometry =
  {
    width: 48,
    height: 48,
    viewportMargin: 8,
    snapDistance: 24,
  };

function clamp(value: number, minimum: number, maximum: number): number {
  return Math.min(Math.max(value, minimum), maximum);
}

/** 两端边距各自叠加安全区，图标不会停到刘海、状态栏或底部横条下面。 */
function axisBounds(
  viewportSize: number,
  controlSize: number,
  margin: number,
  insetStart: number,
  insetEnd: number,
) {
  const minimum = margin + insetStart + controlSize / 2;
  const maximum = viewportSize - margin - insetEnd - controlSize / 2;
  return { minimum, maximum: Math.max(minimum, maximum) };
}

function viewportBounds(
  viewportWidth: number,
  viewportHeight: number,
  geometry: AgentViewportCompactControlGeometry,
  safeArea: SafeAreaInsets,
) {
  return {
    horizontal: axisBounds(
      viewportWidth,
      geometry.width,
      geometry.viewportMargin,
      safeArea.left,
      safeArea.right,
    ),
    vertical: axisBounds(
      viewportHeight,
      geometry.height,
      geometry.viewportMargin,
      safeArea.top,
      safeArea.bottom,
    ),
  };
}

function resolveOffset(offsetRatio: number, minimum: number, maximum: number): number {
  return minimum + clamp(offsetRatio, 0, 1) * (maximum - minimum);
}

/** Resolves a stored placement into a visible center point for the current viewport. */
export function resolveAgentViewportCompactControlCenter(
  placement: AgentViewportCompactControlPlacement,
  viewportWidth: number,
  viewportHeight: number,
  geometry: AgentViewportCompactControlGeometry,
  safeArea: SafeAreaInsets,
): AgentViewportCompactControlCenter {
  const { horizontal, vertical } = viewportBounds(
    viewportWidth,
    viewportHeight,
    geometry,
    safeArea,
  );
  if (placement.type === 'composer-anchor') {
    return {
      x: clamp(viewportWidth / 2, horizontal.minimum, horizontal.maximum),
      y: clamp(viewportHeight - placement.bottomOffset, vertical.minimum, vertical.maximum),
    };
  }
  if (placement.type === 'free') {
    return {
      x: clamp(placement.xRatio * viewportWidth, horizontal.minimum, horizontal.maximum),
      y: clamp(placement.yRatio * viewportHeight, vertical.minimum, vertical.maximum),
    };
  }
  switch (placement.edge) {
    case 'left':
      return {
        x: horizontal.minimum,
        y: resolveOffset(placement.offsetRatio, vertical.minimum, vertical.maximum),
      };
    case 'right':
      return {
        x: horizontal.maximum,
        y: resolveOffset(placement.offsetRatio, vertical.minimum, vertical.maximum),
      };
    case 'top':
      return {
        x: resolveOffset(placement.offsetRatio, horizontal.minimum, horizontal.maximum),
        y: vertical.minimum,
      };
    case 'bottom':
      return {
        x: resolveOffset(placement.offsetRatio, horizontal.minimum, horizontal.maximum),
        y: vertical.maximum,
      };
  }
}

/** Anchors the untouched compact control to the center of the composer it replaces. */
export function anchorAgentViewportCompactControlToComposer(
  composerRect: Pick<DOMRectReadOnly, 'top' | 'bottom'>,
  viewportHeight: number,
): AgentViewportCompactControlPlacement {
  return {
    type: 'composer-anchor',
    bottomOffset: viewportHeight - (composerRect.top + composerRect.bottom) / 2,
  };
}

export function clampAgentViewportCompactControlCenter(
  center: AgentViewportCompactControlCenter,
  viewportWidth: number,
  viewportHeight: number,
  geometry: AgentViewportCompactControlGeometry,
  safeArea: SafeAreaInsets,
): AgentViewportCompactControlCenter {
  const { horizontal, vertical } = viewportBounds(
    viewportWidth,
    viewportHeight,
    geometry,
    safeArea,
  );
  return {
    x: clamp(center.x, horizontal.minimum, horizontal.maximum),
    y: clamp(center.y, vertical.minimum, vertical.maximum),
  };
}

export function placeAgentViewportCompactControl(
  center: AgentViewportCompactControlCenter,
  viewportWidth: number,
  viewportHeight: number,
  geometry: AgentViewportCompactControlGeometry,
  safeArea: SafeAreaInsets,
): AgentViewportCompactControlPlacement {
  const clampedCenter = clampAgentViewportCompactControlCenter(
    center,
    viewportWidth,
    viewportHeight,
    geometry,
    safeArea,
  );
  const { horizontal, vertical } = viewportBounds(
    viewportWidth,
    viewportHeight,
    geometry,
    safeArea,
  );
  const candidates: Array<{ edge: AgentViewportCompactControlEdge; distance: number }> = [
    { edge: 'left', distance: clampedCenter.x - horizontal.minimum },
    { edge: 'right', distance: horizontal.maximum - clampedCenter.x },
    { edge: 'top', distance: clampedCenter.y - vertical.minimum },
    { edge: 'bottom', distance: vertical.maximum - clampedCenter.y },
  ];
  const nearest = candidates.reduce((current, candidate) =>
    candidate.distance < current.distance ? candidate : current,
  );
  if (nearest.distance > geometry.snapDistance) {
    return {
      type: 'free',
      xRatio: clampedCenter.x / viewportWidth,
      yRatio: clampedCenter.y / viewportHeight,
    };
  }
  const verticalRange = vertical.maximum - vertical.minimum;
  const horizontalRange = horizontal.maximum - horizontal.minimum;
  return {
    type: 'docked',
    edge: nearest.edge,
    offsetRatio:
      nearest.edge === 'left' || nearest.edge === 'right'
        ? verticalRange > 0
          ? (clampedCenter.y - vertical.minimum) / verticalRange
          : 0.5
        : horizontalRange > 0
          ? (clampedCenter.x - horizontal.minimum) / horizontalRange
          : 0.5,
  };
}
