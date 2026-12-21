// @vitest-environment jsdom
import { expect, it, vi } from 'vitest';
import { flushSync, mount, unmount } from 'svelte';
import { inventoryRowGroups } from '$lib/settings/modelInventory';
import * as m from '$lib/paraglide/messages.js';
import ModelOrderList from './ModelOrderList.svelte';

it.each([
  { manual: [], slots: 2, buttons: 0 },
  { manual: [{ id: 'c', name: 'C' }], slots: 3, buttons: 1 },
  { manual: [{ id: 'a', name: 'A manual' }], slots: 3, buttons: 1 },
])('固定操作列，删除位于开关左侧且仅用户条目可删除：$manual', async ({ manual, slots, buttons }) => {
  const host = document.createElement('div');
  const component = mount(ModelOrderList, {
    target: host,
    props: {
      rows: inventoryRowGroups([{ id: 'a', name: 'A' }, { id: 'b', name: 'B' }], {
        manual, excluded: [], order: [],
      }),
      value: 'a',
      disabled: false,
      onEdit: vi.fn(),
      management: {
        type: 'visible',
        isEnabled: () => true,
        onEnabledChange: vi.fn(),
        onRemove: vi.fn(),
        onReorder: vi.fn(),
      },
    },
  });
  try {
    flushSync();
    expect(host.querySelectorAll('[data-model-management]')).toHaveLength(slots);
    const removes = host.querySelectorAll('[data-settings-list-remove]');
    expect(removes).toHaveLength(buttons);
    for (const remove of removes) {
      expect(remove.closest('[data-model-edit]')).toBeNull();
      const row = remove.closest('[data-model-management]')!;
      expect(row.querySelector('[data-model-edit]')).not.toBeNull();
      const toggle = row.querySelector('[role="switch"]');
      if (toggle) {
        expect(remove.compareDocumentPosition(toggle) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
        expect(toggle.classList.contains('col-start-2')).toBe(true);
      }
    }
    expect(host.querySelector(`[aria-label="${m.settings_models_remove_named({ name: 'A' })}"]`)).toBeNull();
  } finally {
    await unmount(component);
  }
});

it.each(['mouse', 'touch', 'pen'])(
  '%s 拖动松手才排序，取消不改变顺序或默认模型',
  async (pointerType) => {
    const host = document.createElement('div');
    document.body.append(host);
    const onReorder = vi.fn();
    const onEdit = vi.fn();
    const component = mount(ModelOrderList, {
      target: host,
      props: {
        rows: inventoryRowGroups([{ id: 'a', name: 'A' }], {
          manual: [{ id: 'b', name: 'B' }],
          excluded: [],
          order: [],
        }),
        value: 'a',
        disabled: false,
        onEdit,
        management: {
          type: 'visible',
          isEnabled: () => true,
          onEnabledChange: vi.fn(),
          onRemove: vi.fn(),
          onReorder,
        },
      },
    });
    flushSync();
    const rect = (top: number, height: number) => ({
      left: 0,
      right: 300,
      top,
      bottom: top + height,
      width: 300,
      height,
      x: 0,
      y: top,
      toJSON() {},
    });
    host.querySelector<HTMLElement>('[role="group"]')!.getBoundingClientRect = () => rect(0, 120);
    [...host.querySelectorAll<HTMLElement>('[data-settings-sort-row]')].forEach((row, index) => {
      row.getBoundingClientRect = () => rect(index * 60, 60);
    });
    const handle = host.querySelector<HTMLButtonElement>('[data-settings-sort-handle]')!;
    let captured = false;
    handle.setPointerCapture = () => {
      captured = true;
    };
    handle.hasPointerCapture = () => captured;
    handle.releasePointerCapture = () => {
      captured = false;
    };
    const pointer = (type: string, y: number) =>
      handle.dispatchEvent(
        new PointerEvent(type, {
          bubbles: true,
          cancelable: true,
          pointerId: 1,
          isPrimary: true,
          pointerType,
          clientX: 15,
          clientY: y,
          button: 0,
        }),
      );
    try {
      const preview = () => document.body.querySelector<HTMLElement>('[data-drag-preview]');
      pointer('pointerdown', 30);
      flushSync();
      expect(preview()).toBeNull();
      pointer('pointermove', 100);
      flushSync();
      expect(preview()?.textContent?.trim()).toBe('A');
      expect(preview()?.parentElement).toBe(document.body);
      expect(preview()?.getAttribute('aria-hidden')).toBe('true');
      expect(preview()?.querySelector('button')).toBeNull();
      const initialY = preview()?.style.getPropertyValue('--drag-preview-y');
      pointer('pointermove', 110);
      flushSync();
      expect(preview()?.style.getPropertyValue('--drag-preview-y')).not.toBe(initialY);
      expect(onReorder).not.toHaveBeenCalled();
      pointer('pointercancel', 100);
      flushSync();
      expect(preview()).toBeNull();
      expect(onReorder).not.toHaveBeenCalled();
      pointer('pointerdown', 30);
      pointer('pointermove', 100);
      pointer('pointerup', 100);
      flushSync();
      expect(preview()).toBeNull();
      expect(onReorder).toHaveBeenCalledExactlyOnceWith(['b', 'a']);
      expect(onEdit).not.toHaveBeenCalled();
      const defaultButton = host.querySelector('[data-model-edit][aria-current="true"]');
      const modelName = defaultButton?.querySelector('.truncate');
      expect(modelName?.textContent).toBe('A');
      expect(modelName?.nextElementSibling?.textContent).toBe(m.model_selector_default());
    } finally {
      await unmount(component);
      host.remove();
    }
  },
);
