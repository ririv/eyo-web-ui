import type { EChartsOption } from 'echarts';

type Result =
  | { kind: 'ready'; option: EChartsOption }
  | { kind: 'invalid' }
  | { kind: 'unsupported' };

function isObject(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

// 图表来自不受信任的消息，不允许绕过应用导航或隐式加载资源。
const unsupportedKeys = new Set([
  '__proto__',
  'constructor',
  'prototype',
  'link',
  'sublink',
  'image',
  'href',
  'dataView',
  'saveAsImage',
  'reg',
]);

export function readEChartsOption(source: string): Result {
  // 限制同步解析的工作量；大数据应由 Agent 聚合或采样后再交给图表。
  if (source.length > 256 * 1024) return { kind: 'unsupported' };
  let value: unknown;
  try {
    value = JSON.parse(source);
  } catch {
    return { kind: 'invalid' };
  }
  if (!isObject(value) || Object.keys(value).length === 0) return { kind: 'invalid' };

  const pending = [{ value, depth: 0 }] as { value: unknown; depth: number }[];
  while (pending.length) {
    const entry = pending.pop()!;
    if (entry.depth > 48) return { kind: 'unsupported' };
    if (typeof entry.value === 'string' && entry.value.startsWith('image://')) {
      return { kind: 'unsupported' };
    }
    if (typeof entry.value === 'number' && !Number.isFinite(entry.value))
      return { kind: 'invalid' };
    if (Array.isArray(entry.value)) {
      for (const child of entry.value) pending.push({ value: child, depth: entry.depth + 1 });
    } else if (isObject(entry.value)) {
      for (const [key, child] of Object.entries(entry.value)) {
        if (unsupportedKeys.has(key)) return { kind: 'unsupported' };
        // ECharts 安全指南：richText 不会把提示内容作为 HTML 插入页面。
        if (key === 'tooltip' && isObject(child)) child.renderMode = 'richText';
        pending.push({ value: child, depth: entry.depth + 1 });
      }
    }
  }

  return { kind: 'ready', option: value as EChartsOption };
}
