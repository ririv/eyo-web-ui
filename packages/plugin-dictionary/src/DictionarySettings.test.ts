// @vitest-environment jsdom
import { flushSync, mount, unmount } from 'svelte';
import { fromStore, writable } from 'svelte/store';
import { expect, it, vi } from 'vitest';
import DictionarySettings from './DictionarySettings.svelte';
import DictionaryOrderList from '../../app-ui/src/lib/components/plugins/DictionaryOrderList.svelte';
import SearchField from '../../app-ui/src/lib/components/controls/SearchField.svelte';
import SettingsListAddButton from '../../app-ui/src/views/settings/components/SettingsListAddButton.svelte';
import type { DictionaryPreference } from './contract';

it('选择目录后列出原文件，只保留仍存在的词典偏好；勾选和排序分别保存', async () => {
  const dictionary = { id: 'local', title: '示例', volumes: 0 };
  const second = { id: 'second', title: '术语', volumes: 0 };
  const removed = { id: 'removed', title: '旧词典', volumes: 0 };
  const store = writable<readonly DictionaryPreference[]>([{ id: 'second', enabled: true }, { id: 'removed', enabled: true }]);
  const preferences = fromStore(store);
  const savePreferences = vi.fn((next: readonly DictionaryPreference[]) => store.set(next));
  let directory = '/mock/Old';
  const host = document.body.appendChild(document.createElement('div'));
  const panel = mount(DictionarySettings, {
    target: host,
    props: {
      port: {
        request: async () => ({ type: 'catalog', directory,
          dictionaries: directory === '/mock/Old' ? [second, removed] : [second, dictionary] }),
        chooseLibrary: async () => {
          directory = '/mock/Dictionaries';
          return { type: 'selected' };
        },
      },
      readLanguage: () => 'zh', readPreferences: () => preferences.current, savePreferences,
      OrderList: DictionaryOrderList,
      AddButton: SettingsListAddButton,
      SearchField,
    },
  });
  try {
    const folderButton = await vi.waitFor(() => {
      const button = [...host.querySelectorAll('button')].find((item) => item.textContent?.trim() === '更换词典库目录');
      expect(button?.disabled).toBe(false);
      return button!;
    });
    const list = host.querySelector('[role="group"][aria-label="词典"]')!;
    expect(list.closest('.settings-group-list')?.lastElementChild?.contains(folderButton)).toBe(true);
    expect(list.contains(folderButton)).toBe(false);
    flushSync(() => folderButton.click());
    await vi.waitFor(() => expect(host.textContent).toContain('/mock/Dictionaries'));
    expect(savePreferences).toHaveBeenCalledExactlyOnceWith([{ id: 'second', enabled: true }]);
    const row = host.querySelector('[data-settings-sort-row="local"]')!;
    flushSync(() => row.querySelector<HTMLButtonElement>('[role="switch"]')!.click());
    expect(savePreferences).toHaveBeenCalledWith([{ id: 'second', enabled: true }, { id: 'local', enabled: true }]);
    flushSync(() => row.querySelector<HTMLButtonElement>('[data-settings-sort-handle]')!
      .dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp', bubbles: true })));
    expect(savePreferences).toHaveBeenLastCalledWith([{ id: 'local', enabled: true }, { id: 'second', enabled: true }]);
    flushSync(() => row.querySelector<HTMLButtonElement>('[role="switch"]')!.click());
    expect(savePreferences).toHaveBeenLastCalledWith([{ id: 'local', enabled: false }, { id: 'second', enabled: true }]);
    expect(host.querySelector('.settings-group-list')?.lastElementChild?.textContent?.trim()).toBe('更换词典库目录');
    expect(host.querySelector('select')).toBeNull();
  } finally {
    await unmount(panel);
    host.remove();
  }
});
