import { connectReactiveLocale } from '@ririv/shared-kit-svelte';
import { baseLocale, isLocale, overwriteGetLocale, type Locale } from './paraglide/runtime.js';

const applyLocale = connectReactiveLocale<Locale>(baseLocale, overwriteGetLocale);

export function setImagePreviewLocale(locale: string): void {
  if (!isLocale(locale)) throw new Error('图片预览不支持该语言');
  applyLocale(locale);
}
