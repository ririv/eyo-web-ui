// @vitest-environment jsdom
import { flushSync, mount, unmount } from 'svelte';
import { SvelteMap } from 'svelte/reactivity';
import { expect, it } from 'vitest';
import PageBreadcrumbs from './PageBreadcrumbs.svelte';

it('进入和退出详情时保留相同的根面包屑节点', async () => {
  const root = { key: 'root', label: '插件' };
  const route = new SvelteMap([
    ['items', [root] as { key: string; label: string; href?: string }[]],
  ]);
  const target = document.body.appendChild(document.createElement('div'));
  const component = mount(PageBreadcrumbs, {
    target,
    props: {
      label: '插件导航',
      get items() {
        return route.get('items')!;
      },
    },
  });
  try {
    flushSync();
    const rootLabel = target.querySelector('a');
    expect(rootLabel?.getAttribute('aria-current')).toBe('page');
    expect(rootLabel?.classList.contains('justify-center')).toBe(true);
    flushSync(() =>
      route.set('items', [
        { ...root, href: '#/plugins/skills' },
        { key: 'skill', label: '项目交接清单' },
      ]),
    );
    expect(target.querySelector('a')).toBe(rootLabel);
    expect(rootLabel?.getAttribute('href')).toBe('#/plugins/skills');
    expect(rootLabel?.hasAttribute('aria-current')).toBe(false);
    expect(target.querySelector('[aria-current="page"]')?.textContent).toBe('项目交接清单');
    flushSync(() => route.set('items', [root]));
    expect(target.querySelector('a')).toBe(rootLabel);
    expect(rootLabel?.getAttribute('aria-current')).toBe('page');
  } finally {
    await unmount(component);
    target.remove();
  }
});
