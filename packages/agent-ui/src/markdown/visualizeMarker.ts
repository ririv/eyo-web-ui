export type VisualizeMarker =
  | { type: 'none' }
  | { type: 'pending' }
  | { type: 'invalid' }
  | { type: 'file'; path: string; title?: string; mode: 'normal' | 'wide' };

/** 只识别独立段落；代码块与行内示例由 Markdown 正常显示。 */
export function parseVisualizeMarker(raw: string): VisualizeMarker {
  const value = raw.trim();
  const prefix = 'visualize';
  if (!value.startsWith(prefix)) return { type: 'none' };
  if (!value.endsWith('')) return { type: 'pending' };
  try {
    const data: unknown = JSON.parse(value.slice(prefix.length, -1));
    if (
      !data ||
      typeof data !== 'object' ||
      !('path' in data) ||
      typeof data.path !== 'string' ||
      !/^(\/|[A-Za-z]:[\\/])/.test(data.path) ||
      /[\x00-\x1f]/.test(data.path) ||
      !/\.html?$/i.test(data.path)
    )
      return { type: 'invalid' };
    if ('title' in data && (typeof data.title !== 'string' || !data.title.trim()))
      return { type: 'invalid' };
    if ('mode' in data && data.mode !== 'wide') return { type: 'invalid' };
    return {
      type: 'file',
      path: data.path,
      title: 'title' in data ? (data.title as string) : undefined,
      mode: 'mode' in data ? 'wide' : 'normal',
    };
  } catch {
    return { type: 'invalid' };
  }
}
