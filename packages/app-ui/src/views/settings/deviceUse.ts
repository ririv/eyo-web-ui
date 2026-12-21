import * as m from '$lib/paraglide/messages.js';
import type { Platform } from '$lib/stores/appPlatform.svelte';

type DeviceUseKind = 'phone' | 'computer';
const kinds = {
  android: 'phone',
  macos: 'computer',
  windows: 'computer',
  linux: 'computer',
} as const satisfies Partial<Record<Platform, DeviceUseKind>>;
type DeviceUsePlatform = keyof typeof kinds;
export const DEVICE_USE_PLATFORMS = Object.keys(kinds) as DeviceUsePlatform[];

/** Device use settings follow the host OS, not the viewport or selected execution environment. */
export function deviceUseKind(os: string): DeviceUseKind | null {
  return Object.hasOwn(kinds, os) ? kinds[os as DeviceUsePlatform] : null;
}

export function deviceUseTitle(os: string): string {
  const kind = deviceUseKind(os);
  if (kind === null) throw new Error('当前宿主没有设备操控设置');
  return kind === 'phone' ? m.settings_tabs_phone_use() : m.settings_tabs_computer_use();
}
