// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import {
  applySystemTextSelectionToolbarNotification,
  systemTextSelectionToolbarHost,
  TEXT_SELECTION_TOOLBAR_AVAILABLE,
  TEXT_SELECTION_TOOLBAR_FINISHED,
} from './systemTextSelectionToolbar.svelte';

const call = vi.hoisted(() => vi.fn(async () => ({})));
vi.mock('$lib/appServer/runtime/dispatcher', () => ({ callNativeUiHost: call }));

describe('系统文字工具栏平台端口', () => {
  it('由宿主声明能力，与远端系统和屏幕尺寸无关', () => {
    expect(systemTextSelectionToolbarHost.available).toBe(false);
    applySystemTextSelectionToolbarNotification(TEXT_SELECTION_TOOLBAR_AVAILABLE, {});
    expect(systemTextSelectionToolbarHost.available).toBe(true);
  });

  it('只传选中文字、视口位置和本次选区标识', async () => {
    call.mockClear();
    await systemTextSelectionToolbarHost.show('selected', '局部文字', new DOMRect(12, 16, 24, 20), 410, '引用到输入栏', '复制选中文字');
    await systemTextSelectionToolbarHost.hide('selected');
    expect(call.mock.calls).toEqual([
      ['i-platform/textSelectionToolbar', {
        action: 'show', selectionId: 'selected', text: '局部文字',
        bounds: { left: 12, top: 16, right: 36, bottom: 36 }, viewportWidth: 410, quoteLabel: '引用到输入栏',
      }],
      ['i-platform/textSelectionToolbar', { action: 'hide', selectionId: 'selected' }],
    ]);
  });

  it('旧选区迟到的关闭事件不会关闭拖动后的新选区', () => {
    const oldDismiss = vi.fn();
    const newDismiss = vi.fn();
    const unsubscribeOld = systemTextSelectionToolbarHost.onFinish('old', oldDismiss);
    unsubscribeOld();
    const unsubscribeNew = systemTextSelectionToolbarHost.onFinish('new', newDismiss);
    try {
      applySystemTextSelectionToolbarNotification(TEXT_SELECTION_TOOLBAR_FINISHED, { selectionId: 'old', result: 'dismissed' });
      expect(oldDismiss).not.toHaveBeenCalled();
      expect(newDismiss).not.toHaveBeenCalled();
      applySystemTextSelectionToolbarNotification(TEXT_SELECTION_TOOLBAR_FINISHED, { selectionId: 'new', result: 'quote' });
      expect(newDismiss).toHaveBeenCalledExactlyOnceWith('quote');
    } finally {
      unsubscribeNew();
    }
  });
});
