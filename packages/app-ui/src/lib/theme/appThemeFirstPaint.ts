import type { ThemeRuntime, ThemeScheme, ThemeSnapshot, ThemeTokenValues } from '@ririv/theme-runtime';
import { APPEARANCE_FIRST_PAINT_STORAGE_KEY } from '../storageKeys';
import { APP_THEME_TOKENS } from './appThemeTokens';

/** 与 index.html 的首帧脚本共用；只记录两套配色中偏离默认值的应用变量。 */
export type AppThemeFirstPaint = Readonly<{
  themes: readonly string[];
  light: ThemeTokenValues;
  dark: ThemeTokenValues;
}>;

function overrides(scheme: ThemeScheme, values: ThemeTokenValues): ThemeTokenValues {
  const tokens: Record<string, string> = {};
  for (const token of APP_THEME_TOKENS) {
    const value = values[token.variable];
    if (value !== undefined && value !== token.defaults[scheme]) tokens[token.variable] = value;
  }
  return tokens;
}

export function createAppThemeFirstPaint(snapshot: ThemeSnapshot): AppThemeFirstPaint {
  return {
    themes: snapshot.themeIds,
    light: overrides('light', snapshot.tokensByScheme.light),
    dark: overrides('dark', snapshot.tokensByScheme.dark),
  };
}

export function installAppThemeFirstPaintRecorder(
  theme: ThemeRuntime,
  storage: Storage = localStorage,
): () => void {
  let last: ThemeSnapshot['tokensByScheme'] | undefined;
  const record = (snapshot: ThemeSnapshot): void => {
    if (last === snapshot.tokensByScheme) return;
    storage.setItem(APPEARANCE_FIRST_PAINT_STORAGE_KEY, JSON.stringify(createAppThemeFirstPaint(snapshot)));
    last = snapshot.tokensByScheme;
  };
  record(theme.getSnapshot());
  return theme.subscribe(record);
}
