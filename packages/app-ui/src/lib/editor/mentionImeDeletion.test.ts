// @vitest-environment jsdom
import * as Lexical from 'lexical';
import { afterEach, describe, expect, it } from 'vitest';
import { createMentionNode, installMentionDeletion, MentionNode } from './lexicalConfig';

const cleanup: Array<() => void> = [];
afterEach(() => { for (const dispose of cleanup.splice(0)) dispose(); });

function fixture() {
  const root = document.createElement('div');
  root.contentEditable = 'true';
  document.body.appendChild(root);
  const editor = Lexical.createEditor({ nodes: [MentionNode], onError: (error) => { throw error; } });
  editor.setRootElement(root);
  const unregister = installMentionDeletion(editor, root);
  cleanup.push(() => { unregister(); editor.setRootElement(null); root.remove(); });
  let mentionKey = '';
  editor.update(() => {
    const paragraph = Lexical.$createParagraphNode();
    const before = Lexical.$createTextNode('保留前文');
    const mention = createMentionNode({
      mentionType: 'conversation', displayName: '项目进度', href: 'eyo://threads/test',
    });
    mentionKey = mention.getKey();
    paragraph.append(before, mention);
    Lexical.$getRoot().append(paragraph);
    paragraph.selectEnd();
  }, { discrete: true });
  const tag = editor.getElementByKey(mentionKey)!;
  const labels = document.createTreeWalker(tag, NodeFilter.SHOW_TEXT);
  let label = labels.nextNode();
  while (label && label.textContent !== '项目进度') label = labels.nextNode();
  if (!label) throw new Error('胶囊未渲染文字');
  return { root, editor, label, before: root.firstChild!.firstChild!.firstChild! };
}

function pressBackspace(root: HTMLElement, range: StaticRange, isComposing = false) {
  const event = new InputEvent('beforeinput', { inputType: 'deleteContentBackward',
    bubbles: true, cancelable: true, isComposing });
  Object.defineProperty(event, 'getTargetRanges', { value: () => [range] });
  root.dispatchEvent(event);
  return event;
}

describe('软键盘删除胶囊', () => {
  it('输入法把退格定位到胶囊标签内最后一个字时，整枚删除并保留前文', () => {
    const { editor, root, label } = fixture();
    const event = pressBackspace(root, new StaticRange({
      startContainer: label, startOffset: 3, endContainer: label, endOffset: 4,
    }));

    expect(event.defaultPrevented).toBe(true);
    expect(root.querySelector('.lexical-mention-container')).toBeNull();
    editor.getEditorState().read(() => {
      expect(Lexical.$getRoot().getTextContent()).toBe('保留前文');
      const selection = Lexical.$getSelection();
      expect(Lexical.$isRangeSelection(selection) && selection.isCollapsed()).toBe(true);
    });
  });

  it('普通文字、跨胶囊选区和输入法组字不由胶囊接管', () => {
    const { root, label, before } = fixture();
    const range = (start: Node, end: Node) => new StaticRange({
      startContainer: start, startOffset: 0, endContainer: end, endOffset: 1,
    });
    expect(pressBackspace(root, range(before, before)).defaultPrevented).toBe(false);
    expect(pressBackspace(root, range(before, label)).defaultPrevented).toBe(false);
    expect(pressBackspace(root, range(label, label), true).defaultPrevented).toBe(false);
    expect(root.querySelector('.lexical-mention-container')).not.toBeNull();
  });
});
