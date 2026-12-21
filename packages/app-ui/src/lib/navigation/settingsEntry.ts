import { formatAppRoute, parseAppRoute, type AppRoute } from './appRoute';

type SettingsRoute = Extract<AppRoute, { type: 'settings' }>;
type OriginRoute = Exclude<AppRoute, { type: 'settings' }>;
export type SettingsShortcut = { entry: SettingsRoute; origin: OriginRoute };
export const SETTINGS_SHORTCUT_KEY = 'appSettingsShortcut';

export function settingsSection(route: SettingsRoute): SettingsRoute | null {
  switch (route.page) {
    case 'model-provider': return { type: 'settings', page: 'models' };
    case 'ssh-connection': return { type: 'settings', page: 'execution' };
    case 'third-party-licenses': return { type: 'settings', page: 'about' };
    case 'phone-control-history': return { type: 'settings', page: 'device-use' };
    default: return null;
  }
}

export function settingsShortcutFor(current: AppRoute, destination: AppRoute, active: SettingsShortcut | null): SettingsShortcut | null {
  if (destination.type !== 'settings' || destination.page === null) return null;
  if (current.type !== 'settings') return { entry: destination, origin: current };
  if (!active) return null;
  if (includesSettingsRoute(active.entry, destination)) return active;
  // 在设置中切换到另一个分组，新的入口页仍回到设置之外的来处。
  return { entry: destination, origin: active.origin };
}

function includesSettingsRoute(entry: SettingsRoute, route: SettingsRoute) {
  return formatAppRoute(entry) === formatAppRoute(route) || settingsSection(route)?.page === entry.page;
}

export function readSettingsShortcut(state: unknown, route: AppRoute): SettingsShortcut | null {
  if (route.type !== 'settings' || !state || typeof state !== 'object' || !(SETTINGS_SHORTCUT_KEY in state)) return null;
  const data = state[SETTINGS_SHORTCUT_KEY];
  if (!data || typeof data !== 'object' || !('entry' in data) || !('origin' in data)
      || typeof data.entry !== 'string' || typeof data.origin !== 'string') return null;
  const entry = parseAppRoute(data.entry);
  const origin = parseAppRoute(data.origin);
  if (entry.type !== 'settings' || entry.page === null || origin.type === 'settings'
      || !includesSettingsRoute(entry, route)) return null;
  return { entry, origin };
}
