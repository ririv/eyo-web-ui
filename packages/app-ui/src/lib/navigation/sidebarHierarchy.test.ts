import { expect, it } from 'vitest';
import { sidebarHierarchy } from './sidebarHierarchy';
import type { SessionListItem } from '../types';
const item = (threadId: string, parentThreadId: string | null) =>
  ({ threadId, parentThreadId, title: threadId }) as SessionListItem;

it('一级会话保留外部顺序，任意层级的子会话定位到同一个一级会话', () => {
  const tree = sidebarHierarchy([
    item('b', 'root'),
    item('other', null),
    item('nested', 'a'),
    item('root', null),
    item('a', 'root'),
  ]);
  expect(tree.roots.map((x) => x.threadId)).toEqual(['other', 'root']);
  expect(tree.rootIdFor('root')).toBe('root');
  expect(tree.rootIdFor('nested')).toBe('root');
});
it('父会话尚未加载时，不把子会话当成一级会话', () => {
  const tree = sidebarHierarchy([item('child', 'missing')]);
  expect(tree.roots).toEqual([]);
  expect(tree.rootIdFor('child')).toBeNull();
});
