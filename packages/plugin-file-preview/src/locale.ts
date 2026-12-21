import { connectReactiveLocale } from '@ririv/shared-kit-svelte';
import { baseLocale, isLocale, overwriteGetLocale, type Locale } from './paraglide/runtime.js';

const applyLocale = connectReactiveLocale<Locale>(baseLocale, overwriteGetLocale);

/** The host explicitly owns the preview language, independently of the browser. */
export function setFilePreviewLocale(locale: string): void {
  if (!isLocale(locale)) throw new Error('文件预览不支持该语言');
  applyLocale(locale);
}
