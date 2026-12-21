import {
  normalizeThemeIds,
  parseSchemePreference,
  type ThemeScheme,
  type ThemeSchemePreference,
  type ThemeSchemeSource,
} from '@ririv/theme-runtime';
import {
  APPEARANCE_AUTO_ENABLED_THEMES_STORAGE_KEY,
  APPEARANCE_SCHEME_STORAGE_KEY,
  APPEARANCE_THEME_ORDER_STORAGE_KEY,
  APPEARANCE_THEMES_STORAGE_KEY,
} from '../storageKeys';

declare global {
  interface Window {
    WebUiThemeHost?: Readonly<{
      schemePreference: ThemeSchemePreference;
      scheme: ThemeScheme;
      systemScheme: ThemeScheme;
    }>;
  }
}

export type StoredAppearance = Readonly<{
  schemePreference: ThemeSchemePreference;
  themeIds: readonly string[];
}>;

/** 读取用户外观设置；数据损坏时抛错，由启动流程提供重置入口。 */
export function readStoredAppearance(storage: Storage = localStorage): StoredAppearance {
  const host = globalThis.window?.WebUiThemeHost;
  const schemePreference = parseSchemePreference(
    host ? host.schemePreference : (storage.getItem(APPEARANCE_SCHEME_STORAGE_KEY) ?? 'system'),
  );
  return { schemePreference, themeIds: readIdList(storage, APPEARANCE_THEMES_STORAGE_KEY) };
}

/** Android 的明暗偏好随原生投影保存，浏览器写入本地存储。 */
export function writeBrowserSchemePreference(
  preference: ThemeSchemePreference,
  storage: Storage = localStorage,
): void {
  if (!globalThis.window?.WebUiThemeHost) {
    storage.setItem(APPEARANCE_SCHEME_STORAGE_KEY, preference);
  }
}

export function writeStoredThemeIds(themeIds: readonly string[], storage: Storage = localStorage): void {
  storage.setItem(APPEARANCE_THEMES_STORAGE_KEY, JSON.stringify(themeIds));
}

export function readStoredThemeOrder(storage: Storage = localStorage): readonly string[] {
  return readIdList(storage, APPEARANCE_THEME_ORDER_STORAGE_KEY);
}

export function writeStoredThemeOrder(themeIds: readonly string[], storage: Storage = localStorage): void {
  storage.setItem(APPEARANCE_THEME_ORDER_STORAGE_KEY, JSON.stringify(themeIds));
}

export function readAutoEnabledThemeIds(storage: Storage = localStorage): readonly string[] {
  return readIdList(storage, APPEARANCE_AUTO_ENABLED_THEMES_STORAGE_KEY);
}

export function writeAutoEnabledThemeIds(themeIds: readonly string[], storage: Storage = localStorage): void {
  storage.setItem(APPEARANCE_AUTO_ENABLED_THEMES_STORAGE_KEY, JSON.stringify(themeIds));
}

/** 清除用户外观设置；浏览器回到跟随系统，Android 的明暗偏好由下一次投影覆盖。 */
export function clearStoredAppearance(storage: Storage = localStorage): void {
  storage.removeItem(APPEARANCE_SCHEME_STORAGE_KEY);
  storage.removeItem(APPEARANCE_THEMES_STORAGE_KEY);
  storage.removeItem(APPEARANCE_THEME_ORDER_STORAGE_KEY);
}

function readIdList(storage: Storage, key: string): readonly string[] {
  const raw = storage.getItem(key);
  return raw === null ? [] : normalizeThemeIds(JSON.parse(raw));
}

/** Android 与独立悬浮窗共享系统配色；普通浏览器使用运行时默认的媒体查询。 */
export function androidSystemThemeSource(): ThemeSchemeSource | undefined {
  const startup = window.WebUiThemeHost;
  if (!startup) return undefined;

  let scheme = startup.systemScheme;
  return {
    getScheme: () => scheme,
    subscribe(listener) {
      const configured = (event: Event) => {
        const next: unknown = (event as CustomEvent).detail?.systemScheme;
        if ((next !== 'light' && next !== 'dark') || next === scheme) return;
        scheme = next;
        listener();
      };
      window.addEventListener('web-ui:system-configuration', configured);
      return () => window.removeEventListener('web-ui:system-configuration', configured);
    },
  };
}
