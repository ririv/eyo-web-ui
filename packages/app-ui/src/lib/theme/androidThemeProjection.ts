import type {
  ThemeRuntime,
  ThemeScheme,
  ThemeSchemePreference,
  ThemeSnapshot,
  ThemeTokenValues,
} from '@ririv/theme-runtime';
import { callNativeUiHost } from '../appServer/runtime/dispatcher';
import { readNativePalette } from '../bridge/nativeTheme';
import { APP_THEME_TOKENS } from './definitions';
import type { NativePalette } from './nativePalette';

/**
 * 原生只保存明暗偏好和它用到的颜色；colors 为 null 时原生使用随包配色。
 * 两种明暗都解析出来，原生可以在没有 WebView 时独立切换。
 */
export type AndroidThemeProjection = Readonly<{
  scheme: ThemeSchemePreference;
  colors: Readonly<{ light: NativePalette; dark: NativePalette }> | null;
}>;

type ReadPalette = (scheme: ThemeScheme, tokens: ThemeTokenValues) => NativePalette;

function hasBundledColors(scheme: ThemeScheme, tokens: ThemeTokenValues): boolean {
  return APP_THEME_TOKENS.every((token) => tokens[token.variable] === token.defaults[scheme]);
}

function readPalette(scheme: ThemeScheme, tokens: ThemeTokenValues): NativePalette {
  const element = document.createElement('div');
  element.hidden = true;
  element.style.colorScheme = scheme;
  for (const [name, value] of Object.entries(tokens)) {
    element.style.setProperty(name, value);
  }
  document.body.append(element);
  try {
    return readNativePalette(element);
  } finally {
    element.remove();
  }
}

export function projectAndroidTheme(
  theme: ThemeRuntime,
  read: ReadPalette = readPalette,
): AndroidThemeProjection {
  const { schemePreference, tokensByScheme: { light, dark } } = theme.getSnapshot();
  if (hasBundledColors('light', light) && hasBundledColors('dark', dark)) {
    return { scheme: schemePreference, colors: null };
  }
  return { scheme: schemePreference, colors: { light: read('light', light), dark: read('dark', dark) } };
}

export function installAndroidThemeProjection(
  theme: ThemeRuntime,
  reportFailure: (error: unknown) => void,
  preparePlugins?: () => Promise<void>,
): () => void {
  if (!window.WebUiThemeHost) return () => {};
  let disposed = false;
  let unsubscribe: (() => void) | undefined;
  let lastProjection = '';
  // 系统切换无需再探测颜色；用户改偏好时仍需将偏好同步给宿主。
  let cached: { tokens: ThemeSnapshot['tokensByScheme']; projection: AndroidThemeProjection } | undefined;
  const publish = () => {
    try {
      const { schemePreference, tokensByScheme } = theme.getSnapshot();
      if (cached?.tokens !== tokensByScheme) {
        cached = { tokens: tokensByScheme, projection: projectAndroidTheme(theme) };
      } else if (cached.projection.scheme !== schemePreference) {
        cached.projection = { scheme: schemePreference, colors: cached.projection.colors };
      } else if (lastProjection) {
        return;
      }
      const projection = cached.projection;
      const serialized = JSON.stringify(projection);
      if (serialized === lastProjection) return;
      lastProjection = serialized;
      void callNativeUiHost('i-platform/appTheme/update', projection).catch((error: unknown) => {
        if (lastProjection === serialized) lastProjection = '';
        reportFailure(error);
      });
    } catch (error) {
      reportFailure(error);
    }
  };
  const start = () => {
    if (disposed) return;
    publish();
    unsubscribe = theme.subscribe(publish);
  };
  // 插件启动前的默认配色不能覆盖上次已解析出的插件主题颜色。
  if (preparePlugins) {
    void preparePlugins().then(start, (error) => {
      if (!disposed) reportFailure(error);
    });
  } else {
    start();
  }
  return () => {
    disposed = true;
    unsubscribe?.();
  };
}
