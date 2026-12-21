import type { Component } from 'svelte';
import { Archive, Bot, Info, Monitor, Mouse, MousePointer2, Palette, PawPrint, Plug, ShieldCheck } from '@lucide/svelte';
import { cpuAiIconUrl } from '@ririv/icons';
import * as m from '$lib/paraglide/messages.js';
import type { SettingsPageId } from '$lib/stores/appState.svelte';
import { appPlatform, type Platform } from '$lib/stores/appPlatform.svelte';
import AboutPage from './pages/AboutPage.svelte';
import AppearancePage from './pages/AppearancePage.svelte';
import CompanionPage from './pages/CompanionPage.svelte';
import BehaviorPage from './pages/BehaviorPage.svelte';
import GeneralPage from './pages/GeneralPage.svelte';
import DeviceUsePage from './pages/DeviceUsePage.svelte';
import SystemPermissionsPage from './pages/SystemPermissionsPage.svelte';
import WaylandSettingsPage from './pages/WaylandSettingsPage.svelte';
import ArchivedThreadsView from '../ArchivedThreadsView.svelte';
import { DEVICE_USE_PLATFORMS, deviceUseTitle } from './deviceUse';

export type { SettingsPageId } from '$lib/stores/appState.svelte';

export type SettingsPage = {
  icon?: Component<{ size?: number | string; class?: string; strokeWidth?: number }>;
  iconUrl?: string;
  title: () => string;
  /** 平台专属页面声明可用平台；不声明表示所有平台可用。 */
  platforms?: readonly Platform[];
} & (
  | { id: 'models' }
  | { id: 'execution' }
  | { id: Exclude<SettingsPageId, 'models' | 'execution'>; component: Component }
);

export const SETTINGS_PAGES: SettingsPage[] = [
  {
    id: 'models',
    iconUrl: cpuAiIconUrl,
    title: () => m.settings_tabs_models(),
  },
  {
    id: 'appearance',
    icon: Palette,
    title: () => m.settings_tabs_appearance(),
    component: AppearancePage,
  },
  {
    id: 'behavior',
    icon: Bot,
    title: () => m.settings_tabs_behavior(),
    component: BehaviorPage,
  },
  {
    id: 'companion',
    icon: PawPrint,
    title: () => m.settings_tabs_companion(),
    component: CompanionPage,
  },
  {
    id: 'general',
    icon: Monitor,
    title: () => m.settings_tabs_general(),
    component: GeneralPage,
  },
  {
    id: 'execution',
    icon: Plug,
    title: () => m.settings_tabs_execution(),
  },
  {
    id: 'device-use',
    icon: MousePointer2,
    title: () => deviceUseTitle(appPlatform.os),
    platforms: DEVICE_USE_PLATFORMS,
    component: DeviceUsePage,
  },
  {
    id: 'system-permissions',
    icon: ShieldCheck,
    title: () => m.settings_tabs_system_permissions(),
    // 这里仅管理现有 Android 系统权限，与设备操控的入口分开。
    platforms: ['android'],
    component: SystemPermissionsPage,
  },
  {
    id: 'wayland',
    icon: Mouse,
    title: () => m.settings_tabs_wayland(),
    platforms: ['android'],
    component: WaylandSettingsPage,
  },
  {
    id: 'archived',
    icon: Archive,
    title: () => m.archived_sessions_title(),
    component: ArchivedThreadsView,
  },
  {
    id: 'about',
    icon: Info,
    title: () => m.settings_tabs_about(),
    component: AboutPage,
  },
];

/** 当前平台可见的设置页，供导航列表和路由校验使用。 */
export function visibleSettingsPages(hasComposerPetRuntime: boolean): SettingsPage[] {
  return SETTINGS_PAGES.filter((page) => appPlatform.supports(page.platforms)
    && (page.id !== 'companion' || hasComposerPetRuntime));
}

export function findSettingsPage(id: SettingsPageId): SettingsPage {
  const page = SETTINGS_PAGES.find((candidate) => candidate.id === id);
  if (!page) throw new Error(`Unknown settings page: ${id}`);
  return page;
}
