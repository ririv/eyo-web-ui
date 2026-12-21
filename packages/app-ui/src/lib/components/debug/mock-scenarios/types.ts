import type { Component } from 'svelte';
import type { MockActionType } from '$lib/bridge/mock';
import type { Platform } from '$lib/stores/appPlatform.svelte';

type MockIcon = Component<{ size?: number; class?: string }>;

/** 一个可手动触发的 Mock 场景。 */
export type MockEntry = {
  label: string;
  run: () => unknown;
  icon?: MockIcon;
  /** 使用 SVG 资源作为图标，与 icon 互斥。 */
  iconSrc?: string;
  iconClass?: string;
  title?: string;
  danger?: boolean;
  disabled?: boolean;
  /** 提供时按钮表现为开关，并显示按下状态。 */
  pressed?: () => boolean;
};

export type MockTab = 'main' | 'tools' | 'settings' | 'notifications';

export type MockSection = {
  id: string;
  tab: MockTab;
  title: string;
  hint?: string;
  entries: MockSectionEntry[];
};

type MockSubmenu = {
  id: string;
  label: string;
  collapsedByDefault?: boolean;
  entries: MockEntry[];
};

type MockPlatformOptions = {
  type: 'platformOptions';
  label: string;
  options: readonly Platform[];
};

export type MockSectionEntry = MockEntry | MockSubmenu | MockPlatformOptions;

export type MockScenarioActions = {
  act: (action: MockActionType, payload?: string | Record<string, unknown>) => () => void;
  api: (label: string, run: () => Promise<unknown>) => () => void;
  trigger: (action: MockActionType, payload?: string | Record<string, unknown>) => void;
};

export function only(condition: boolean, entries: MockEntry[]): MockEntry[] {
  return condition ? entries : [];
}
