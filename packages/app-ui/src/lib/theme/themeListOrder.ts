/**
 * 设置页的主题列表从上到下排列，启用的主题按同样的顺序叠加（靠上的优先）。
 * 开关只改变是否启用，不改变位置。
 */

/**
 * 计算主题列表顺序，只含已注册的主题；插件停用后它的主题不显示，但仍留在保存的顺序与叠加里。
 * 保存过的位置优先；没记录过的已启用主题（如刚自动启用的）放在最上面，其余没记录过的主题排在最后。
 * 已启用主题所在的位置按实际叠加顺序填入，列表始终与生效顺序一致。
 */
export function themeListOrder(
  saved: readonly string[],
  stack: readonly string[],
  registered: readonly string[],
): string[] {
  const known = new Set(registered);
  const enabledTopFirst = stack.filter((id) => known.has(id)).toReversed();
  const enabled = new Set(enabledTopFirst);
  const base = saved.filter((id) => known.has(id));
  const list = [...enabledTopFirst.filter((id) => !base.includes(id)), ...base];
  list.push(...registered.filter((id) => !list.includes(id)));
  let next = 0;
  return list.map((id) => (enabled.has(id) ? enabledTopFirst[next++] : id));
}

/** 由列表顺序得到叠加顺序：数组末尾优先级最高。 */
export function themeStackFromList(list: readonly string[], enabled: ReadonlySet<string>): string[] {
  return list.filter((id) => enabled.has(id)).toReversed();
}

/**
 * 保存新顺序时保留暂未注册的主题在旧顺序里的位置，插件重新启用后主题回到原位。
 * 仍在叠加里却没记录过位置的隐藏主题放在最上面，与 themeListOrder 的规则一致。
 */
export function mergeThemeOrder(
  visible: readonly string[],
  saved: readonly string[],
  hiddenEnabled: readonly string[] = [],
): string[] {
  const result = [...hiddenEnabled.toReversed().filter((id) => !saved.includes(id) && !visible.includes(id)), ...visible];
  let previous: string | null = null;
  for (const id of saved) {
    if (!result.includes(id)) result.splice(previous === null ? 0 : result.indexOf(previous) + 1, 0, id);
    previous = id;
  }
  return result;
}
