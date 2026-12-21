import { setAgentUiLocale } from '@ririv/agent-ui';
import { setFilePreviewLocale } from '@ririv/plugin-file-preview/locale';
import { setImagePreviewLocale } from '@ririv/plugin-image-preview/locale';
import { connectReactiveLocale } from '@ririv/shared-kit-svelte';
import { baseLocale, isLocale, overwriteGetLocale, type Locale } from '../paraglide/runtime';
import { LANGUAGE_STORAGE_KEY } from '../storageKeys';

export type AppLanguagePreference = 'auto' | Locale;
const applyLocale = connectReactiveLocale<Locale>(baseLocale, overwriteGetLocale);

export function readLanguagePreference(): AppLanguagePreference {
  const stored = localStorage.getItem(LANGUAGE_STORAGE_KEY);
  return isLocale(stored) ? stored : 'auto';
}

/** Propagates the application language without replacing the mounted document. */
export function applyAppLocale(locale: Locale) {
  applyLocale(locale);
  setAgentUiLocale(locale);
  setFilePreviewLocale(locale);
  setImagePreviewLocale(locale);
  document.documentElement.lang = locale;
}

let hostLanguageTags: string | undefined;

export function systemLocale(): Locale {
  const language = (hostLanguageTags ?? navigator.language).split(/[,-]/)[0];
  return isLocale(language) ? language : 'zh';
}

/** Android 原地处理配置变化，不能再依靠页面重载重新读取系统语言。 */
export function installSystemLocaleUpdates() {
  const update = () => {
    if (readLanguagePreference() === 'auto') {
      applyAppLocale(systemLocale());
    }
  };
  const fromBrowser = () => {
    hostLanguageTags = undefined;
    update();
  };
  const fromHost = (event: Event) => {
    const detail: unknown = (event as CustomEvent).detail;
    if (
      typeof detail !== 'object' ||
      detail === null ||
      !('languageTags' in detail) ||
      typeof detail.languageTags !== 'string' ||
      !detail.languageTags
    )
      return;
    hostLanguageTags = detail.languageTags;
    update();
  };
  window.addEventListener('languagechange', fromBrowser);
  window.addEventListener('web-ui:system-configuration', fromHost);
  return () => {
    window.removeEventListener('languagechange', fromBrowser);
    window.removeEventListener('web-ui:system-configuration', fromHost);
    hostLanguageTags = undefined;
  };
}

/** 初始化与主题无关的核心本地化状态。 */
export function initLocale() {
  const preference = readLanguagePreference();
  applyAppLocale(preference === 'auto' ? systemLocale() : preference);
}
