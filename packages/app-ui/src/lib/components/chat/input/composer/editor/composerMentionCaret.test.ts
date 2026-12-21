// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { installComposerMentionCaret } from './composerMentionCaret';

const cleanups: (() => void)[] = [];
afterEach(() => { for (const dispose of cleanups.splice(0)) dispose(); });

function fixture() {
  const root = document.createElement('div');
  root.contentEditable = 'true';
  root.tabIndex = 0;
  root.innerHTML = '<p><span class="lexical-mention-container" contenteditable="false">胶囊</span><br></p>';
  document.body.appendChild(root);
  const dispose = installComposerMentionCaret(root);
  cleanups.push(() => { dispose(); root.remove(); });
  root.focus();
  const paragraph = root.firstElementChild!;
  const label = paragraph.firstElementChild!.firstChild!;
  const selection = document.getSelection()!;
  selection.collapse(paragraph, 1);
  const input = (inputType = 'deleteContentBackward', isComposing = false) =>
    root.dispatchEvent(new InputEvent('input', { bubbles: true, inputType, isComposing }));
  return { root, paragraph, label, selection, input, dispose };
}

describe('安卓退格后的胶囊边界', () => {
  it('在编辑器处理 selectionchange 前把跑进胶囊的光标移回合法边界', () => {
    const { paragraph, label, selection, input } = fixture();
    input();
    selection.collapse(label, 2);
    document.dispatchEvent(new Event('selectionchange'));
    expect([selection.anchorNode, selection.anchorOffset]).toEqual([paragraph, 1]);
    expect(paragraph.textContent).toBe('胶囊');
  });

  it('按键抬起时已经能修正光标，同一次删除仅修正一次', () => {
    const { root, paragraph, label, selection, input } = fixture();
    input();
    selection.collapse(label, 2);
    root.dispatchEvent(new KeyboardEvent('keyup', { key: 'Unidentified', bubbles: true }));
    expect([selection.anchorNode, selection.anchorOffset]).toEqual([paragraph, 1]);
    selection.collapse(label, 1);
    document.dispatchEvent(new Event('selectionchange'));
    expect(selection.anchorNode).toBe(label);
  });

  it('保留明确的点按和非折叠选区，不处理组字、输入或已卸载的编辑器', () => {
    const { root, paragraph, label, selection, input, dispose } = fixture();
    input();
    selection.setBaseAndExtent(label, 0, label, 2);
    document.dispatchEvent(new Event('selectionchange'));
    expect(selection.isCollapsed).toBe(false);

    root.dispatchEvent(new Event('pointerdown', { bubbles: true }));
    selection.collapse(label, 1);
    document.dispatchEvent(new Event('selectionchange'));
    expect(selection.anchorNode).toBe(label);

    for (const [type, composing] of [['deleteContentBackward', true], ['insertText', false]] as const) {
      selection.collapse(paragraph, 1);
      input(type, composing);
      selection.collapse(label, 1);
      document.dispatchEvent(new Event('selectionchange'));
      expect(selection.anchorNode).toBe(label);
    }

    selection.collapse(paragraph, 1);
    input();
    dispose();
    selection.collapse(label, 1);
    document.dispatchEvent(new Event('selectionchange'));
    expect(selection.anchorNode).toBe(label);
  });
});
