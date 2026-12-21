import type { WebSearchCallDetails, WebSearchResult } from '../../model/items.js';

function readObject(value: unknown): Record<string, unknown> | null {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? value as Record<string, unknown>
    : null;
}

function resultPage(value: unknown): WebSearchResult | null {
  const result = readObject(value);
  if (typeof result?.title !== 'string' || !result.title.trim() || typeof result.url !== 'string') {
    return null;
  }
  let url: URL;
  try {
    url = new URL(result.url);
  } catch {
    return null;
  }
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) return null;
  return { title: result.title.trim(), url: url.href };
}

/** DeepSeek 的工具原文包含按查询分组的 JSON；这里只提取用于展开区的网页。 */
export function searchOutputPages(call: WebSearchCallDetails): WebSearchResult[] {
  if (call.failed || typeof call.output === 'string') return [];
  const pages = new Map<string, WebSearchResult>();
  for (const block of call.output) {
    const content = readObject(block);
    if (content?.type !== 'input_text' || typeof content.text !== 'string') continue;
    let parsed: unknown;
    try {
      parsed = JSON.parse(content.text);
    } catch {
      // 原文仍在详情里，非 DeepSeek 的文本输出不是网页列表。
      continue;
    }
    if (!Array.isArray(parsed)) continue;
    for (const entry of parsed) {
      const group = readObject(entry);
      if (typeof group?.query !== 'string' || !Array.isArray(group.results)) continue;
      for (const value of group.results) {
        const page = resultPage(value);
        if (page && !pages.has(page.url)) pages.set(page.url, page);
      }
    }
  }
  return [...pages.values()];
}
