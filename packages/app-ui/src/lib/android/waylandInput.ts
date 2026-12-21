import type { BaseClient } from '$lib/appServer/base-client';

export const WAYLAND_INPUT_MODE_METHOD = 'i-platform/wayland/inputMode';
export const WAYLAND_INPUT_MODES = ['simulatedTouchscreen', 'trackpad', 'directTouch'] as const;
export type WaylandInputMode = (typeof WAYLAND_INPUT_MODES)[number];

export type WaylandInputRequest =
  | { action: 'read' }
  | { action: 'set'; mode: WaylandInputMode };

export function parseWaylandInputMode(value: unknown): WaylandInputMode {
  const mode = WAYLAND_INPUT_MODES.find((candidate) => candidate === value);
  if (mode === undefined) throw new Error('无效的 Wayland 输入模式');
  return mode;
}

export async function requestWaylandInputMode(
  client: Pick<BaseClient, 'rpc'>,
  input: WaylandInputRequest,
): Promise<WaylandInputMode> {
  const response = await client.rpc<{ mode: unknown }>(WAYLAND_INPUT_MODE_METHOD, input);
  return parseWaylandInputMode(response.mode);
}
