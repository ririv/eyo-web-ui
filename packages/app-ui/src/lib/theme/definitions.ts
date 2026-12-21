import {
  createThemeRuntime,
  type ThemeRuntime,
  type ThemeSchemeSource,
  type ThemeTokenDefinition,
  type ThemeTokenOverrideSource,
} from '@ririv/theme-runtime';
import {
  CHAT_EVENT_THEME_TOKENS,
  CHAT_TYPOGRAPHY_TOKENS,
  CODE_THEME_TOKENS,
} from '@ririv/agent-ui';
import { APP_THEME_TOKENS } from './appThemeTokens';

export { APP_THEME_TOKENS } from './appThemeTokens';

/** 应用、代码、聊天排版和事件颜色共用一张 token 表，由同一个主题列表控制。 */
export const ALL_THEME_TOKENS: readonly ThemeTokenDefinition[] = Object.freeze([
  ...APP_THEME_TOKENS,
  ...CODE_THEME_TOKENS,
  ...CHAT_TYPOGRAPHY_TOKENS,
  ...CHAT_EVENT_THEME_TOKENS,
]);

/** 创建 app-ui 的主题运行时；不内置任何主题，默认外观就是 token 默认值。 */
export function createAppThemeRuntime(
  systemSchemeSource?: ThemeSchemeSource,
  preferredTokenSource?: ThemeTokenOverrideSource,
): ThemeRuntime {
  return createThemeRuntime({
    tokens: ALL_THEME_TOKENS,
    systemSchemeSource,
    preferredTokenSource,
  });
}
