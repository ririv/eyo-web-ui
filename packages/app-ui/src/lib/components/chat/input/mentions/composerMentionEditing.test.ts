import { $createParagraphNode, $createTextNode, $getRoot, createEditor } from 'lexical';
import { expect, it } from 'vitest';
import { MentionNode } from '$lib/editor/lexicalConfig';
import { activeLexicalMentionToken, insertLexicalSkillMention } from './composerMentionEditing';

function draft(before: string, token: string, after: string) {
  const editor = createEditor({ nodes: [MentionNode] });
  editor.update(() => {
    const cursor = $createTextNode(token).toggleFormat('bold');
    const paragraph = $createParagraphNode().append($createTextNode(before), cursor, $createTextNode(after));
    $getRoot().append($createParagraphNode().append($createTextNode('前一段 $a$')), paragraph);
    cursor.selectEnd();
  }, { discrete: true });
  return editor;
}

it('跨段落、格式节点读取光标两侧，编辑公式时拒绝之前的技能候选', () => {
  const editor = draft('解释 ', '$ch', '^2$');
  expect(activeLexicalMentionToken(editor, '$')).toBeNull();
  const inserted = insertLexicalSkillMention(editor, {
    name: 'chat', displayName: 'Chat', path: '/skills/chat',
    description: '', iconSrc: null, brandColor: null,
  });
  expect(inserted).toBe(false);
  expect(editor.getEditorState().read(() => $getRoot().getTextContent())).toContain('解释 $ch^2$');
});

it('公式结束符和新技能触发符处在不同节点时仍能区分', () => {
  expect(activeLexicalMentionToken(draft('$x + ', '$', ''), '$')).toBeNull();
  expect(activeLexicalMentionToken(draft('$', '$', ''), '$')).toBeNull();
  expect(activeLexicalMentionToken(draft('$x$ ', '$ch', ''), '$')).toEqual({ query: 'ch' });
});

it('公式后面的文件候选不受技能语法影响', () => {
  expect(activeLexicalMentionToken(draft('$x$ ', '@src/main.ts', ''), '@')).toEqual({ query: 'src/main.ts' });
});
