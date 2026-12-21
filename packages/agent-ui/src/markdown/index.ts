import katex from 'katex';
import { AnsiUp } from 'ansi_up';

const ansiUp = new AnsiUp();

export { MarkdownStreamPresenter, type MarkdownBlock } from './streamPresenter.js';

export function renderMath(formula: string, displayMode: boolean): string {
  try {
    return katex.renderToString(formula, { displayMode, throwOnError: false });
  } catch {
    return escapeHtml(formula);
  }
}

export function renderAnsi(text: string): string {
  return ansiUp.ansi_to_html(text);
}

export function escapeHtml(raw: string): string {
  return raw.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
}
