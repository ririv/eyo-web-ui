import { connectReactiveLocale } from '@ririv/shared-kit-svelte';
import { baseLocale, isLocale, overwriteGetLocale, type Locale } from './paraglide/runtime.js';

export type AgentUiLocale = Locale;
const applyLocale = connectReactiveLocale<Locale>(baseLocale, overwriteGetLocale);

/**
 * 组件库的文案语言由宿主显式指定，不读取宿主的本地存储，也不跟随浏览器猜测。
 * 宿主不支持的语言会被拒绝，避免静默回落到默认语言。
 */
export function setAgentUiLocale(locale: string): void {
  if (!isLocale(locale)) throw new Error(`agent-ui 不支持的语言：${locale}`);
  applyLocale(locale);
}
