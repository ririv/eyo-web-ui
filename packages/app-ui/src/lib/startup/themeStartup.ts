import type { ThemeRuntime } from '@ririv/theme-runtime';
import { installThemePresenter } from '../theme/presenter';
import {
  clearStoredAppearance,
  readAutoEnabledThemeIds,
  readStoredAppearance,
  writeAutoEnabledThemeIds,
  writeStoredThemeIds,
  type StoredAppearance,
} from '../theme/appThemePreferenceStorage';
import { installAppThemeFirstPaintRecorder } from '../theme/appThemeFirstPaint';
import { installThemeAutoEnable } from '../theme/themeAutoEnable';
import { settings } from '../stores/settings.svelte';
import { initLocale } from './preferences';

export type CoreStartupState =
  | { type: 'loading' }
  | { type: 'ready' }
  | { type: 'themeRecovery'; error: Error }
  | { type: 'failed'; error: Error };

function normalizeError(error: unknown): Error {
  return error instanceof Error ? error : new Error(String(error));
}

/**
 * 读取外观设置并投影主题。主题列表里暂时没注册的主题直接跳过，注册后自动生效；
 * 只有存储数据本身损坏时才进入恢复界面。
 */
export function createThemeStartup(
  theme: ThemeRuntime,
  onState: (state: CoreStartupState) => void,
  installPlatformProjection?: (theme: ThemeRuntime) => () => void,
) {
  let disposeActive: (() => void) | null = null;

  /** 外观设置、DOM 投影和设置绑定作为一个事务提交。 */
  const activate = (appearance: StoredAppearance): void => {
    theme.setSchemePreference(appearance.schemePreference);
    theme.setThemeIds(appearance.themeIds);

    const disposers: (() => void)[] = [];
    const disposeAll = (): void => {
      for (const dispose of disposers.splice(0).reverse()) dispose();
    };
    try {
      disposers.push(installThemePresenter(theme));
      // 记录最终生效的颜色，供下次启动时 index.html 在首帧前提前写入。
      disposers.push(installAppThemeFirstPaintRecorder(theme));
      disposers.push(settings.bindThemes(theme));
      disposers.push(
        installThemeAutoEnable(theme, {
          readRecorded: () => readAutoEnabledThemeIds(),
          writeRecorded: (ids) => writeAutoEnabledThemeIds(ids),
          writeThemeIds: (ids) => writeStoredThemeIds(ids),
        }),
      );
      const disposeProjection = installPlatformProjection?.(theme);
      if (disposeProjection) disposers.push(disposeProjection);
    } catch (error) {
      disposeAll();
      throw error;
    }
    disposeActive = disposeAll;
  };

  const activateOrFail = (appearance: StoredAppearance): void => {
    try {
      activate(appearance);
      onState({ type: 'ready' });
    } catch (error) {
      onState({ type: 'failed', error: normalizeError(error) });
    }
  };

  return {
    async start(resolveExternalThemes: () => Promise<void>): Promise<void> {
      try {
        initLocale();
      } catch (error) {
        onState({ type: 'failed', error: normalizeError(error) });
        return;
      }

      let appearance: StoredAppearance;
      try {
        appearance = readStoredAppearance();
      } catch (error) {
        onState({ type: 'themeRecovery', error: normalizeError(error) });
        return;
      }

      // 首次投影前尽量等插件主题注册，避免先闪一下默认颜色；失败时照常启动，缺的主题被跳过。
      const registered = new Set(theme.listThemes().map((definition) => definition.id));
      if (appearance.themeIds.some((id) => !registered.has(id))) {
        try {
          await resolveExternalThemes();
        } catch (error) {
          console.error('插件主题未能在启动时就绪', normalizeError(error).message);
        }
      }

      activateOrFail(appearance);
    },

    /** 清除损坏的外观设置并使用默认外观启动。 */
    resetAppearance(): void {
      clearStoredAppearance();
      activateOrFail({ schemePreference: 'system', themeIds: [] });
    },

    dispose(): void {
      disposeActive?.();
      disposeActive = null;
    },
  };
}
