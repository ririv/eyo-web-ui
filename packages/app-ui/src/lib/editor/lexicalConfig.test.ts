// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import * as Lexical from 'lexical';
import { createTagHTML } from '../components/controls/Tag.svelte';
import {
  $deleteAdjacentMention,
  $moveFocusPastLineEndMention,
  createMentionNode,
  getMentionDataList,
  MentionNode,
} from './lexicalConfig';

function createTestEditor() {
  return Lexical.createEditor({
    namespace: 'MentionNodeTest',
    nodes: [MentionNode],
    onError: (error) => {
      throw error;
    },
  });
}

function createFileMention(name = 'README.md') {
  return createMentionNode({
    label: name,
    mentionType: 'file',
    name,
    path: name,
    displayName: name,
  });
}

describe('MentionNode 删除行为', () => {
  it('可以从段落末尾退格删除胶囊', () => {
    const editor = createTestEditor();

    editor.update(
      () => {
        const root = Lexical.$getRoot();
        const paragraph = Lexical.$createParagraphNode();
        paragraph.append(createFileMention());
        root.append(paragraph);
        paragraph.selectEnd();

        expect($deleteAdjacentMention('backward')).toBe(true);
        expect(paragraph.getChildrenSize()).toBe(0);
      },
      { discrete: true },
    );
  });

  it('可以在相邻文本边界向前或向后删除胶囊', () => {
    const editor = createTestEditor();

    editor.update(
      () => {
        const root = Lexical.$getRoot();
        const paragraph = Lexical.$createParagraphNode();
        const before = Lexical.$createTextNode('前');
        const after = Lexical.$createTextNode('后');
        paragraph.append(before, createFileMention(), after);
        root.append(paragraph);

        after.select(0, 0);
        expect($deleteAdjacentMention('backward')).toBe(true);
        expect(paragraph.getTextContent()).toBe('前后');

        paragraph.splice(1, 0, [createFileMention()]);
        before.select(before.getTextContentSize(), before.getTextContentSize());
        expect($deleteAdjacentMention('forward')).toBe(true);
        expect(paragraph.getTextContent()).toBe('前后');
      },
      { discrete: true },
    );
  });

  it('普通文本边界不会被当作胶囊删除', () => {
    const editor = createTestEditor();

    editor.update(
      () => {
        const root = Lexical.$getRoot();
        const paragraph = Lexical.$createParagraphNode();
        const text = Lexical.$createTextNode('普通文本');
        paragraph.append(text);
        root.append(paragraph);
        text.selectEnd();

        expect($deleteAdjacentMention('backward')).toBe(false);
        expect(paragraph.getTextContent()).toBe('普通文本');
      },
      { discrete: true },
    );
  });

  it('胶囊被整体选中时一次删除并把光标留在原位置', () => {
    const editor = createTestEditor();

    editor.update(
      () => {
        const paragraph = Lexical.$createParagraphNode();
        const mention = createFileMention();
        paragraph.append(Lexical.$createTextNode('前'), mention, Lexical.$createTextNode('后'));
        Lexical.$getRoot().append(paragraph);
        const selection = Lexical.$createNodeSelection();
        selection.add(mention.getKey());
        Lexical.$setSelection(selection);

        expect($deleteAdjacentMention('backward')).toBe(true);
        expect(paragraph.getTextContent()).toBe('前后');
        const next = Lexical.$getSelection();
        expect(Lexical.$isRangeSelection(next) && next.isCollapsed()).toBe(true);
      },
      { discrete: true },
    );
  });
});

describe('MentionNode 数据', () => {
  it('按文档顺序读取胶囊，并以展示名参与纯文本', () => {
    const editor = createTestEditor();

    editor.update(
      () => {
        const paragraph = Lexical.$createParagraphNode();
        paragraph.append(
          createFileMention('a.ts'),
          Lexical.$createTextNode(' 和 '),
          createFileMention('b.ts'),
        );
        Lexical.$getRoot().append(paragraph);

        expect(getMentionDataList(Lexical.$getRoot()).map((data) => data.displayName)).toEqual([
          'a.ts',
          'b.ts',
        ]);
        expect(paragraph.getTextContent()).toBe('a.ts 和 b.ts');
      },
      { discrete: true },
    );
  });

  it('序列化后能完整恢复胶囊数据', () => {
    const editor = createTestEditor();
    editor.update(
      () => {
        const paragraph = Lexical.$createParagraphNode();
        paragraph.append(createFileMention('src/app.ts'));
        Lexical.$getRoot().append(paragraph);
      },
      { discrete: true },
    );

    const restored = createTestEditor();
    restored.setEditorState(restored.parseEditorState(JSON.stringify(editor.getEditorState())));
    restored.getEditorState().read(() => {
      expect(getMentionDataList(Lexical.$getRoot())).toEqual([
        {
          label: 'src/app.ts',
          mentionType: 'file',
          name: 'src/app.ts',
          path: 'src/app.ts',
          displayName: 'src/app.ts',
        },
      ]);
    });
  });
});

describe('MentionNode 外观', () => {
  it('技能、文件和会话胶囊使用同一配色，技能保留自己的图标', () => {
    createTestEditor().update(() => {
      const skill = createMentionNode({
        label: '$bug-hunter',
        mentionType: 'skill',
        name: 'bug-hunter',
        path: '/skills/bug-hunter/SKILL.md',
        displayName: 'Bug Hunter',
        iconSrc: '/bug-hunter.svg',
        brandColor: '#dc2626',
      }).createDOM().firstElementChild!;
      const file = createFileMention().createDOM().firstElementChild!;
      const conversation = createMentionNode({
        mentionType: 'conversation',
        displayName: '后台任务已完成',
        href: 'eyo://threads/chat',
      }).createDOM().firstElementChild!;

      expect(skill.className).toBe(file.className);
      expect(skill.className).toBe(conversation.className);
      expect(skill.hasAttribute('style')).toBe(false);
      expect(skill.querySelector('img')?.getAttribute('src')).toBe('/bug-hunter.svg');
    }, { discrete: true });
  });

  it('仍可显式为技能胶囊指定品牌色', () => {
    const container = document.createElement('div');
    container.innerHTML = createTagHTML('Bug Hunter', 'skill', { brandColor: '#dc2626' });

    expect(container.firstElementChild?.getAttribute('style')).toContain('color: #dc2626');
  });
});

describe('MentionNode 行尾光标修正', () => {
  it('焦点停在行末胶囊之前时移到胶囊之后，Shift 扩选时保留锚点', () => {
    const editor = createTestEditor();

    editor.update(
      () => {
        const paragraph = Lexical.$createParagraphNode();
        paragraph.append(createFileMention('a.ts'), createFileMention('b.ts'));
        Lexical.$getRoot().append(paragraph);

        paragraph.select(1, 1);
        expect($moveFocusPastLineEndMention(editor, false)).toBe(true);
        let selection = Lexical.$getSelection() as Lexical.RangeSelection;
        expect([selection.anchor.offset, selection.focus.offset]).toEqual([2, 2]);

        paragraph.select(0, 1);
        expect($moveFocusPastLineEndMention(editor, true)).toBe(true);
        selection = Lexical.$getSelection() as Lexical.RangeSelection;
        expect([selection.anchor.offset, selection.focus.offset]).toEqual([0, 2]);
      },
      { discrete: true },
    );
  });

  it('焦点不在胶囊前时不做修正', () => {
    const editor = createTestEditor();

    editor.update(
      () => {
        const paragraph = Lexical.$createParagraphNode();
        const text = Lexical.$createTextNode('文本');
        paragraph.append(createFileMention(), text);
        Lexical.$getRoot().append(paragraph);

        text.selectEnd();
        expect($moveFocusPastLineEndMention(editor, false)).toBe(false);
        paragraph.select(2, 2);
        expect($moveFocusPastLineEndMention(editor, false)).toBe(false);
      },
      { discrete: true },
    );
  });
});
