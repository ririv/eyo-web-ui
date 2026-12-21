import type { Context } from '@deepseek-ai/cordis';
import type {
  ThemeDefinition,
  ThemeRuntime,
  ThemeSnapshot,
  ThemeTokenDefinition,
  ThemeTokenInspection,
} from '@ririv/theme-runtime';

/**
 * Cordis 插件可见的主题能力；贡献项自动绑定到传入 Context 的生命周期。
 * 插件只贡献 token 和主题，启用哪些主题由用户决定。
 */
export interface AppPluginThemeRuntime {
  getSnapshot(): ThemeSnapshot;
  subscribe(listener: (snapshot: ThemeSnapshot) => void): () => void;
  registerToken(owner: Context, definition: ThemeTokenDefinition): void;
  registerTheme(owner: Context, definition: ThemeDefinition): void;
  inspectTokens(): ThemeTokenInspection[];
  listThemes(): ThemeDefinition[];
}

declare module '@deepseek-ai/cordis' {
  interface Context {
    theme: AppPluginThemeRuntime;
  }
}

/** 将主题运行时适配为带 Cordis Fiber 归属的插件能力。 */
export function createAppPluginThemeRuntime(theme: ThemeRuntime): AppPluginThemeRuntime {
  return {
    getSnapshot: () => theme.getSnapshot(),
    subscribe: (listener) => theme.subscribe(listener),
    registerToken(owner, definition) {
      owner.effect(
        () => theme.registerToken(definition),
        `theme.registerToken(${JSON.stringify(definition.variable)})`,
      );
    },
    registerTheme(owner, definition) {
      owner.effect(
        () => theme.registerTheme(definition),
        `theme.registerTheme(${JSON.stringify(definition.id)})`,
      );
    },
    inspectTokens: () => theme.inspectTokens(),
    listThemes: () => theme.listThemes(),
  };
}
