/** 已打开的副屏优先呈现；常驻助手的请求不等于当前页面的呈现所有权。 */
export function resolveFloatingSurface<W, P>(
  workspace: W | null,
  phone: P | null,
): { type: 'workspace'; value: W } | { type: 'phone'; value: P } | { type: 'main' } {
  if (workspace !== null) return { type: 'workspace', value: workspace };
  if (phone !== null) return { type: 'phone', value: phone };
  return { type: 'main' };
}
