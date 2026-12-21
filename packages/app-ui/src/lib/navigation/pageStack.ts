import type { NavDirection } from './viewTransition';

/** 渲染标识与导航层级分开：同一页可以更新内容而不重新挂载。 */
export type PageStackEntry = {
  key: string;
  depth: number;
  branch?: string;
};

export function pageStackDirection(previous: PageStackEntry, next: PageStackEntry): NavDirection {
  if (previous.key === next.key || previous.branch !== next.branch || previous.depth === next.depth) {
    return 'none';
  }
  return next.depth > previous.depth ? 'forward' : 'backward';
}
