import type { ThemeRuntime } from '@ririv/theme-runtime';

export type ThemeAutoEnableStorage = Readonly<{
  readRecorded(): readonly string[];
  writeRecorded(themeIds: readonly string[]): void;
  writeThemeIds(themeIds: readonly string[]): void;
}>;

/**
 * 声明 autoEnable 的主题第一次出现时加到主题列表顶部。
 * 加过的 ID 会被记录，用户之后移除它也不会再自动加回。
 */
export function installThemeAutoEnable(theme: ThemeRuntime, storage: ThemeAutoEnableStorage): () => void {
  let disposed = false;
  let scheduled = false;
  const apply = (): void => {
    const recorded = storage.readRecorded();
    const fresh = theme
      .listThemes()
      .filter((definition) => definition.autoEnable && !recorded.includes(definition.id))
      .map((definition) => definition.id);
    if (fresh.length === 0) return;
    const { themeIds } = theme.getSnapshot();
    const next = [...themeIds, ...fresh.filter((id) => !themeIds.includes(id))];
    storage.writeRecorded([...recorded, ...fresh]);
    storage.writeThemeIds(next);
    theme.setThemeIds(next);
  };
  apply();
  // 在通知过程中改列表会让后面的监听器收到旧快照，所以推迟到本轮通知结束后。
  const unsubscribe = theme.subscribe(() => {
    if (scheduled) return;
    scheduled = true;
    queueMicrotask(() => {
      scheduled = false;
      if (!disposed) apply();
    });
  });
  return () => {
    disposed = true;
    unsubscribe();
  };
}
