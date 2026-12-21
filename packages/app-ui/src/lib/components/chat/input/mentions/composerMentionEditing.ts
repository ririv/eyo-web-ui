import * as Lexical from 'lexical';
import { nativeMathText, skillQuery } from '../composer/editor/composerMath';
import { $mathSelection } from '../composer/editor/composerMathSelection';
import { createMentionNode } from '$lib/editor/lexicalConfig';
import type { NativeEditorSnapshot } from '$lib/bridge/nativeEditor.svelte';
import {
  formatFileMentionLabel,
  type FileMentionOption,
  type SkillMentionOption,
} from './mentionCandidates';

export function activeNativeMentionToken(
  snapshot: NativeEditorSnapshot | null,
  trigger: '$' | '@',
) {
  if (!snapshot || snapshot.selectionStart !== snapshot.selectionEnd) return null;
  const before = snapshot.content.text.slice(0, snapshot.selectionStart);
  const start = before.lastIndexOf(trigger);
  if (
    start < 0 ||
    snapshot.content.mentions.some((mention) => start >= mention.start && start < mention.end)
  )
    return null;
  if (trigger === '$') return skillQuery(nativeMathText(snapshot.content), start, snapshot.selectionStart);
  const query = before.slice(start + 1);
  return /\s|\$|@/.test(query) ? null : { query };
}

function $lexicalSkillToken(selection: Lexical.RangeSelection, beforeCursor: string) {
  const start = beforeCursor.lastIndexOf('$');
  if (start < 0 || /\s/.test(beforeCursor.slice(start + 1))) return null;
  // 公式可能跨越多个文本节点，光标右边的结束符也参与判定。
  const { text, caret } = $mathSelection(selection);
  return skillQuery(text, caret - beforeCursor.length + start, caret);
}

export function activeLexicalMentionToken(editor: Lexical.LexicalEditor, trigger: '$' | '@') {
  return editor.getEditorState().read(() => {
    const selection = Lexical.$getSelection();
    if (!Lexical.$isRangeSelection(selection) || !selection.isCollapsed()) return null;

    const anchor = selection.anchor;
    const node = anchor.getNode();
    if (!Lexical.$isTextNode(node)) return null;

    const beforeCursor = node.getTextContent().slice(0, anchor.offset);
    if (trigger === '$') return $lexicalSkillToken(selection, beforeCursor);
    const start = beforeCursor.lastIndexOf(trigger);
    if (start < 0) return null;
    const query = beforeCursor.slice(start + trigger.length);
    if (query.includes(trigger) || /\s/.test(query)) return null;
    return { query };
  });
}

export function insertLexicalSkillMention(
  editor: Lexical.LexicalEditor,
  skill: SkillMentionOption,
) {
  let inserted = false;

  editor.update(() => {
    const selection = Lexical.$getSelection();
    if (!Lexical.$isRangeSelection(selection) || !selection.isCollapsed()) return;

    const anchor = selection.anchor;
    const node = anchor.getNode();
    if (!Lexical.$isTextNode(node)) return;

    const token = $lexicalSkillToken(selection, node.getTextContent().slice(0, anchor.offset));
    if (!token) return;
    const length = token.query.length + 1;
    node.spliceText(anchor.offset - length, length, '');

    const mentionNode = createMentionNode({
      label: `$${skill.name}`,
      mentionType: 'skill',
      name: skill.name,
      path: skill.path,
      displayName: skill.displayName,
      iconSrc: skill.iconSrc,
      brandColor: skill.brandColor,
    });
    const spaceNode = Lexical.$createTextNode(' ');
    selection.insertNodes([mentionNode, spaceNode]);
    spaceNode.select();
    inserted = true;
  });

  return inserted;
}

export function insertLexicalFileMention(editor: Lexical.LexicalEditor, file: FileMentionOption) {
  const insertedPath = formatFileMentionLabel(file.path);
  let inserted = false;

  editor.update(() => {
    const selection = Lexical.$getSelection();
    if (!Lexical.$isRangeSelection(selection) || !selection.isCollapsed()) return;

    const anchor = selection.anchor;
    const node = anchor.getNode();
    if (!Lexical.$isTextNode(node)) return;

    const text = node.getTextContent();
    const beforeCursor = text.slice(0, anchor.offset);
    const start = beforeCursor.lastIndexOf('@');
    if (start < 0) return;

    const token = beforeCursor.slice(start + 1);
    if (token.includes('@') || /\s/.test(token)) return;
    node.spliceText(start, anchor.offset - start, '');

    const mentionNode = createMentionNode({
      label: insertedPath,
      mentionType: 'file',
      name: file.path,
      path: file.path,
      displayName: insertedPath,
    });
    const spaceNode = Lexical.$createTextNode(' ');
    selection.insertNodes([mentionNode, spaceNode]);
    spaceNode.select();
    inserted = true;
  });

  return inserted;
}
