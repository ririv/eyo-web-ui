import * as Lexical from 'lexical';
import { QuoteNode } from '@lexical/rich-text';
import { describe, expect, it } from 'vitest';
import { createMentionNode, getMentionDataList, MentionNode } from '$lib/editor/lexicalConfig';
import { appendComposerQuote } from './composerQuote';
import { lexicalSubmission } from './composerSubmissionContent';

describe('引用选中文字到输入栏', () => {
  it('保留旧草稿及文件标签，把引用和后续输入各放在独立段落', () => {
    const createEditor = () => Lexical.createEditor({ nodes: [MentionNode, QuoteNode], onError: (error) => { throw error; } });
    const editor = createEditor();
    const file = { mentionType: 'file' as const, name: 'README.md', path: 'README.md', label: 'README.md', displayName: 'README.md' };
    editor.update(() => {
      Lexical.$getRoot().append(Lexical.$createParagraphNode().append(
        Lexical.$createTextNode('请检查 '), createMentionNode(file),
      ));
    }, { discrete: true });

    appendComposerQuote(editor, '第一行\r\n第二行');
    editor.getEditorState().read(() => {
      const root = Lexical.$getRoot();
      expect(getMentionDataList(root)).toEqual([file]);
      expect(root.getChildren().map((paragraph) => paragraph.getTextContent())).toEqual([
        '请检查 README.md', '第一行\n第二行', '',
      ]);
      expect(root.getChildren().map((paragraph) => paragraph.getType())).toEqual(['paragraph', 'quote', 'paragraph']);
    });
    const restored = createEditor();
    restored.setEditorState(restored.parseEditorState(editor.getEditorState().toJSON()));
    expect(lexicalSubmission(restored)?.text).toBe('请检查 README.md\n\n> 第一行\n> 第二行\n\n');
  });
});
