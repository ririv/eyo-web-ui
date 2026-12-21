// @vitest-environment jsdom
import 'fake-indexeddb/auto';
import { expect, it, vi } from 'vitest';
import type { SketchSheet } from '@ririv/sketch-ui';
import { composerSketchDialog } from './sketchDraft.svelte';

it('关闭画板保留笔迹，重新打开只读取目标会话的草稿', async () => {
  const report = vi.fn();
  const marks = [
    { id: 'arrow', color: '#2563EB', type: 'arrow', from: [20, 30, 0.5], to: [60, 80, 0.5] },
  ] satisfies SketchSheet;

  try {
    await composerSketchDialog.open('test-sketch-a', report);
    expect(composerSketchDialog.isOpen).toBe(true);
    composerSketchDialog.update(marks, '#2563EB');
    composerSketchDialog.chooseInk('#FFFFFF');
    composerSketchDialog.close();
    await composerSketchDialog.open('test-sketch-b', report);
    expect(composerSketchDialog.drawing).toEqual({ ink: undefined, sheet: [] });
    await composerSketchDialog.open('test-sketch-a', report);
    expect(composerSketchDialog.drawing).toEqual({ ink: '#FFFFFF', sheet: marks });
    expect(report).not.toHaveBeenCalled();
  } finally {
    composerSketchDialog.close();
  }
});

it('以前存过纸色的画稿只恢复笔迹，不把纸色恢复为画板状态', async () => {
  const key = 'test-sketch-legacy-paper';
  const sheet = [
    { id: 'old', color: '#FFFFFF', type: 'line', from: [0, 0, 0], to: [60, 80, 0] },
  ] satisfies SketchSheet;
  await new Promise<void>((resolve, reject) => {
    const request = indexedDB.open('infinity.sketch-drafts', 1);
    request.onupgradeneeded = () => request.result.createObjectStore('drafts');
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const db = request.result;
      const tx = db.transaction('drafts', 'readwrite');
      tx.objectStore('drafts').put({ paper: 'dark', sheet, attachment: null }, key);
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onabort = () => {
        db.close();
        reject(tx.error);
      };
    };
  });
  try {
    await composerSketchDialog.open(key, vi.fn());
    expect(composerSketchDialog.drawing).toEqual({ ink: undefined, sheet });
  } finally {
    composerSketchDialog.close();
  }
});
