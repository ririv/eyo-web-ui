// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createRawSnippet, mount, unmount } from 'svelte';
import SidebarRow from './SidebarRow.svelte';

let component: ReturnType<typeof mount> | undefined;
let host: HTMLDivElement;
afterEach(async () => {
  if (component) await unmount(component);
  host.remove();
});

describe('侧栏公共行', () => {
  it('图标槽位是整行主操作的一部分', () => {
    host = document.createElement('div');
    document.body.append(host);
    const onclick = vi.fn();
    component = mount(SidebarRow, {
      target: host,
      props: {
        label: '任务',
        onclick,
        leading: createRawSnippet(() => ({ render: () => '<span>图标</span>' })),
        children: createRawSnippet(() => ({ render: () => '<span>任务</span>' })),
      },
    });
    const row = host.querySelector<HTMLElement>('[data-sidebar-row]')!;
    expect(row.classList.contains('w-full')).toBe(true);
    const slot = row.querySelector<HTMLElement>('.w-8')!;
    expect(slot.classList.contains('h-8')).toBe(true);
    expect(slot.closest('button')?.getAttribute('aria-label')).toBe('任务');
    slot.click();
    expect(onclick).toHaveBeenCalledOnce();
  });
});
