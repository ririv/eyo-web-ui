import * as Lexical from 'lexical';
import {
  initLexical,
  installContainedSelectionScroll,
  installMentionDeletion,
  installMentionLineEndCaret,
} from '$lib/editor/lexicalConfig';
import { onComposerDraftCleared, readComposerDraft, writeComposerDraft } from './composerDrafts';
import { installComposerImeLineBreak } from './composerImeLineBreak';
import { installComposerImeHeight } from './composerImeHeight';
import { installComposerEmptyLineCaret } from './composerEmptyLineCaret';
import { installComposerCaretResume } from './composerCaretResume';
import { installComposerMentionCaret } from './composerMentionCaret';
import { installConversationLinkMentions } from './conversationLinkMentions';
import { $editingFormula } from './composerMathSelection';

/** 绑定 Web 编辑器并将编辑器的生命周期限制在当前草稿。 */
export function mountLexicalComposer({
  key,
  editorRef,
  editorScrollRef,
  conversationTitle,
  onEmptyChange,
  onFormulaChange,
  syncMentionPopovers,
}: {
  key: string;
  editorRef: HTMLElement;
  editorScrollRef: HTMLElement;
  conversationTitle: (threadId: string) => string | undefined;
  onEmptyChange: (empty: boolean) => void;
  onFormulaChange: (formula: string | null) => void;
  syncMentionPopovers: () => void;
}) {
  const editor = initLexical(editorRef, onEmptyChange);
  // 高度合并先读取旧布局，再由换行处理更新 Lexical。
  const unregisterImeHeight = Lexical.IS_IOS ? installComposerImeHeight(editorRef, editorScrollRef) : undefined;
  const unregisterImeLineBreak = installComposerImeLineBreak(editor, editorRef);
  const unregisterEmptyLineCaret = Lexical.IS_IOS ? installComposerEmptyLineCaret(editorRef) : undefined;
  const unregisterCaretResume = Lexical.IS_IOS ? installComposerCaretResume(editorRef) : undefined;
  const unregisterMentionCaret = Lexical.IS_ANDROID ? installComposerMentionCaret(editorRef) : undefined;
  const unregisterContainedSelectionScroll = installContainedSelectionScroll(
    editor,
    editorRef,
    editorScrollRef,
  );
  const unregisterMentionDeletion = installMentionDeletion(editor, editorRef);
  const unregisterMentionLineEndCaret = installMentionLineEndCaret(editor);
  const unregisterConversationLinkMentions = installConversationLinkMentions(editor, conversationTitle);

  const savedDraft = readComposerDraft(key);
  if (savedDraft) {
    editor.setEditorState(editor.parseEditorState(savedDraft.content));
  }

  const currentEditor = editor;
  onFormulaChange(currentEditor.getEditorState().read($editingFormula));
  const unregisterEditorUpdate = editor.registerUpdateListener(
    ({ editorState, dirtyElements, dirtyLeaves }) => {
      if (dirtyElements.size > 0 || dirtyLeaves.size > 0) {
        writeComposerDraft(key, editorState.toJSON());
      }
      onFormulaChange(editorState.read($editingFormula));
      syncMentionPopovers();
    },
  );
  const unregisterDraftClear = onComposerDraftCleared(key, () => {
    const rootElement = currentEditor.getRootElement();
    currentEditor.update(
      () => {
        // 已离开编辑器时，清稿不能通过 Lexical 的 DOM 选区重新聚焦。
        if (rootElement && rootElement.ownerDocument.activeElement !== rootElement) {
          Lexical.$addUpdateTag(Lexical.SKIP_DOM_SELECTION_TAG);
        }
        Lexical.$getRoot().clear();
      },
      { discrete: true },
    );
  });
  const dispose = () => {
    unregisterDraftClear();
    unregisterEditorUpdate();
    unregisterConversationLinkMentions();
    unregisterMentionDeletion();
    unregisterMentionLineEndCaret();
    unregisterContainedSelectionScroll();
    unregisterImeLineBreak();
    unregisterImeHeight?.();
    unregisterEmptyLineCaret?.();
    unregisterCaretResume?.();
    unregisterMentionCaret?.();
    currentEditor.setRootElement(null);
  };
  return { editor, dispose };
}
