// @vitest-environment jsdom
import { flushSync, mount, unmount } from 'svelte';
import { fromStore, writable } from 'svelte/store';
import { expect, it } from 'vitest';
import * as m from '$lib/paraglide/messages.js';
import { createAccentPreference } from '$lib/theme/accentPreference';
import AccentColorSetting from './AccentColorSetting.svelte';

it('新增和编辑都即时保存，连续输入不重建编辑框', async () => {
  const preference = createAccentPreference();
  const values = new Map<string, string>();
  const storage = {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => values.set(key, value),
  };
  const current = writable(preference.getPreferences());
  const preferences = fromStore(current);
  const stop = preference.subscribe(() => current.set(preference.getPreferences()));
  const host = document.createElement('div');
  document.body.append(host);
  const component = mount(AccentColorSetting, {
    target: host,
    props: {
      get preferences() { return preferences.current; },
      scheme: 'light',
      defaultColor: '#8e51ff',
      onSelect: (value) => preference.select(value, storage),
      onAdd: (colors) => preference.add(colors, storage),
      onReplace: (id, colors) => preference.replace(id, colors, storage),
      onRemove: (custom) => preference.remove(custom, storage),
    },
  });

  function button(label: string) {
    const control = [...host.querySelectorAll('button')].find((button) => button.getAttribute('aria-label') === label);
    if (!control) throw new Error(`缺少按钮：${label}`);
    return control;
  }

  function input(scheme: 'light' | 'dark') {
    const field = host.querySelector<HTMLInputElement>(`input[id$="-${scheme}"]`);
    if (!field) throw new Error(`缺少颜色输入框：${scheme}`);
    return field;
  }

  function fill(field: HTMLInputElement, value: string) {
    field.value = value;
    flushSync(() => field.dispatchEvent(new InputEvent('input', { bubbles: true })));
  }

  try {
    flushSync(() => button(m.settings_accent_custom()).click());
    expect(host.querySelector('[type="submit"]')).toBeNull();
    fill(input('light'), '#aabbcc');
    const [added] = preference.getPreferences().custom;
    expect(added).toMatchObject({ light: '#aabbcc', dark: null });
    expect(input('dark').value).toBe('');
    fill(input('dark'), '#182030');
    expect(preference.getPreferences().custom).toEqual([{ ...added, dark: '#182030' }]);

    flushSync(() => button(m.settings_accent_custom_manage()).click());
    const edit = [...host.querySelectorAll('button')].find((button) =>
      button.getAttribute('aria-label') === m.settings_accent_custom_edit({
        color: `${m.settings_theme_light()} #AABBCC · ${m.settings_theme_dark()} #182030`,
      }),
    );
    if (!edit) throw new Error('缺少编辑按钮');
    flushSync(() => edit.click());
    const light = host.querySelector<HTMLInputElement>(`[id$="-edit-${added.id}-light"]`)!;
    expect(document.activeElement).toBe(light);
    fill(light, '#12');
    expect(preference.getPreferences().custom[0].light).toBe('#aabbcc');
    fill(light, '');
    expect(preference.getPreferences().custom).toEqual([{ ...added, light: null, dark: '#182030' }]);
    expect(document.activeElement).toBe(light);
    expect(light.value).toBe('');
  } finally {
    await unmount(component);
    stop();
    host.remove();
  }
});
