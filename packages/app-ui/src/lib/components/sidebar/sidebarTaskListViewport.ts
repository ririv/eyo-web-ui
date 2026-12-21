import { subscribeViewportGeometry } from '$lib/viewport/visualViewport';

export const SIDEBAR_TASK_LIST_AVAILABLE_HEIGHT = '--sidebar-task-list-available-height';

/** 只约束搜索结果的滚动区；不把侧栏底部的导航抬到键盘上方。 */
export function sidebarTaskListViewport(element: HTMLElement) {
  const unsubscribe = subscribeViewportGeometry((geometry) => {
    if (geometry.type === 'layout') {
      element.style.removeProperty(SIDEBAR_TASK_LIST_AVAILABLE_HEIGHT);
      return;
    }
    const available = Math.max(0, geometry.top + geometry.height - element.getBoundingClientRect().top);
    element.style.setProperty(SIDEBAR_TASK_LIST_AVAILABLE_HEIGHT, `${available}px`);
  }, 'sidebar');

  return {
    destroy() {
      unsubscribe();
      element.style.removeProperty(SIDEBAR_TASK_LIST_AVAILABLE_HEIGHT);
    },
  };
}
