import * as Lexical from 'lexical';
import { describe, expect, it } from 'vitest';
import {
  $deleteAdjacentMention,
  getMentionDataList,
  MentionNode,
} from '$lib/editor/lexicalConfig';
import { formatConversationDeepLink } from '$lib/navigation/conversationDeepLink';
import { lexicalSubmission } from './composerSubmissionContent';
import { installConversationLinkMentions } from './conversationLinkMentions';
import { insertConversationReference } from './insertConversationReference';

const titles = new Map([['first', '项目进度'], ['second', 'Git Tutorial']]);
const titleFor = (threadId: string) => titles.get(threadId);

function createEditor() {
  const editor = Lexical.createEditor({
    namespace: 'ConversationLinkMentionsTest',
    nodes: [MentionNode],
    onError: (error) => { throw error; },
  });
  installConversationLinkMentions(editor, titleFor);
  return editor;
}

function insertText(editor: Lexical.LexicalEditor, text: string) {
  editor.update(() => {
    const paragraph = Lexical.$createParagraphNode();
    paragraph.append(Lexical.$createTextNode(text));
    Lexical.$getRoot().append(paragraph);
    paragraph.selectEnd();
  }, { discrete: true });
}

describe('输入栏会话链接胶囊', () => {
  it('用会话标题显示多个链接，保留标点和实际发送文本', () => {
    const first = formatConversationDeepLink('first');
    const second = formatConversationDeepLink('second');
    const text = `问问${first}，再找 ${second}.`;
    const editor = createEditor();
    insertText(editor, text);

    editor.getEditorState().read(() => {
      expect(getMentionDataList(Lexical.$getRoot())).toEqual([
        { mentionType: 'conversation', href: first, displayName: '项目进度' },
        { mentionType: 'conversation', href: second, displayName: 'Git Tutorial' },
      ]);
    });
    expect(lexicalSubmission(editor)).toEqual({ text, input: [{ type: 'text', text }] });
  });

  it('没有标题、带查询参数和外站链接保持原文', () => {
    const text = `${formatConversationDeepLink('missing')} ${formatConversationDeepLink('first')}?q=1 https://example.test/threads/first`;
    const editor = createEditor();
    insertText(editor, text);

    editor.getEditorState().read(() => {
      expect(getMentionDataList(Lexical.$getRoot())).toEqual([]);
      expect(Lexical.$getRoot().getTextContent()).toBe(text);
    });
  });

  it('从草稿恢复时标题和原链接都保留，退格一次删除整枚胶囊', () => {
    const href = formatConversationDeepLink('first');
    const editor = createEditor();
    insertText(editor, `请问 ${href}`);

    const restored = createEditor();
    restored.setEditorState(restored.parseEditorState(JSON.stringify(editor.getEditorState())));
    restored.update(() => {
      const paragraph = Lexical.$getRoot().getFirstChildOrThrow();
      expect(getMentionDataList(Lexical.$getRoot())).toEqual([
        { mentionType: 'conversation', href, displayName: '项目进度' },
      ]);
      paragraph.selectEnd();
      expect($deleteAdjacentMention('backward')).toBe(true);
      expect(paragraph.getTextContent()).toBe('请问 ');
    }, { discrete: true });
  });

  it('从正文选区粘贴后光标在胶囊之后，下次输入不跑到胶囊前', () => {
    const href = formatConversationDeepLink('first');
    const editor = createEditor();
    insertText(editor, '问 ');
    editor.update(() => {
      const selection = Lexical.$getSelection();
      if (!Lexical.$isRangeSelection(selection)) throw new Error('应有输入选区');
      selection.insertRawText(href);
    }, { discrete: true });
    editor.update(() => {
      const selection = Lexical.$getSelection();
      if (!Lexical.$isRangeSelection(selection)) throw new Error('应保留输入选区');
      selection.insertText(' 进度如何');
    }, { discrete: true });
    expect(lexicalSubmission(editor)?.text).toBe(`问 ${href} 进度如何`);
  });

  it('追加引用时保留原草稿，并为之后输入留出分隔', () => {
    const editor = createEditor();
    const href = formatConversationDeepLink('first');
    insertText(editor, '帮我问下');
    insertConversationReference(editor, { threadId: 'first', title: '项目进度' });
    editor.getEditorState().read(() => {
      expect(getMentionDataList(Lexical.$getRoot())).toEqual([
        { mentionType: 'conversation', href, displayName: '项目进度' },
      ]);
    });
    expect(lexicalSubmission(editor)?.text).toBe(`帮我问下 ${href} `);
  });
});
