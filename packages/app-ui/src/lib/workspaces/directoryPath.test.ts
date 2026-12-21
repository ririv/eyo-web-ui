import { expect, it } from 'vitest';
import { directoryBreadcrumbs, joinDirectoryEntry } from './directoryPath';

it('逐级生成 POSIX 路径，不把目录名里的反斜线当成分隔符', () => {
  const parent = '/Users/demo';
  const path = parent + '/a\\b';
  expect(directoryBreadcrumbs(path, parent)).toEqual([
    { label: '/', path: '/' },
    { label: 'Users', path: '/Users' },
    { label: 'demo', path: parent },
    { label: 'a\\b', path },
  ]);
  expect(joinDirectoryEntry(path, 'repo')).toBe(path + '/repo');
});

it('Windows 盘符根路径可点击，向下浏览仍使用反斜线', () => {
  expect(directoryBreadcrumbs('C:\\Users\\demo', 'C:\\Users')).toEqual([
    { label: 'C:', path: 'C:\\' },
    { label: 'Users', path: 'C:\\Users' },
    { label: 'demo', path: 'C:\\Users\\demo' },
  ]);
  expect(joinDirectoryEntry('C:\\', 'Users')).toBe('C:\\Users');
});

it('UNC 从共享根目录开始，不把主机名伪装成可进入的目录', () => {
  const root = '\\\\server\\share';
  const parent = root + '\\data';
  const path = parent + '\\docs';
  expect(directoryBreadcrumbs(path, parent).map((crumb) => crumb.path)).toEqual([root, parent, path]);
  expect(directoryBreadcrumbs(root, null)).toEqual([{ label: root, path: root }]);
  expect(joinDirectoryEntry(root, 'data')).toBe(parent);
});
