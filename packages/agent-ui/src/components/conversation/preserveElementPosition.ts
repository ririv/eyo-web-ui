/** 在更新内容时保持指定元素在视口中的位置，由会话滚动控制器实现。 */
export type PreserveElementPosition = (
  element: HTMLElement | null,
  update: () => void,
  change: 'disclosure-open' | 'disclosure-close' | 'history-edit-open' | 'history-edit-close' | 'local-update',
) => void;
