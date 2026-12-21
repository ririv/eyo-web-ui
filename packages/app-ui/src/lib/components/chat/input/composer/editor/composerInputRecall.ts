import type { AppServerTurn } from '@ririv/codex-api';
import * as Lexical from 'lexical';
import { $composerText } from './composerQuote';

/** Reads only user-entered text from the loaded turns of the active conversation. */
export function sentInputHistory(turns: readonly AppServerTurn[]): string[] {
  const entries: string[] = [];
  for (const turn of turns) {
    for (const item of turn.items) {
      if (item.type !== 'userMessage') continue;
      const text = item.content
        .flatMap((input) => (input.type === 'text' ? [input.text] : []))
        .join('')
        .replace(/\r\n?/g, '\n');
      if (text.trim()) entries.push(text);
    }
  }
  return entries.reverse();
}

type Recall =
  | { type: 'idle' }
  | {
      type: 'browsing';
      editor: Lexical.LexicalEditor;
      draft: Lexical.EditorState;
      entries: readonly string[];
      index: number;
    };

export type ComposerRecallDirection = 'previous' | 'next';
type RecallOptions = { preserveNonEmptyDraft?: boolean };

function replaceText(editor: Lexical.LexicalEditor, text: string) {
  editor.update(
    () => {
      const root = Lexical.$getRoot();
      const paragraph = Lexical.$createParagraphNode();
      for (const [index, line] of text.split(/\r\n?|\n/).entries()) {
        if (index > 0) paragraph.append(Lexical.$createLineBreakNode());
        if (line) paragraph.append(Lexical.$createTextNode(line));
      }
      root.clear().append(paragraph);
      paragraph.selectEnd();
    },
    { discrete: true },
  );
}

/** Browses existing messages in place without entering history-message edit mode. */
export function createComposerInputRecall() {
  let state: Recall = { type: 'idle' };

  function inspect(editor: Lexical.LexicalEditor) {
    const snapshot = editor.getEditorState();
    const { text, hasSelection } = snapshot.read(() => {
      const selection = Lexical.$getSelection();
      return {
        text: $composerText(),
        hasSelection:
          selection !== null && (!Lexical.$isRangeSelection(selection) || !selection.isCollapsed()),
      };
    });
    // 用户修改了回填内容，或换了输入框，就退出浏览；普通方向键不会截获这份新草稿。
    if (
      state.type === 'browsing' &&
      (state.editor !== editor || state.entries[state.index] !== text)
    ) {
      state = { type: 'idle' };
    }
    return { snapshot, text, blocked: hasSelection || editor.isComposing() };
  }

  function move(
    direction: ComposerRecallDirection,
    editor: Lexical.LexicalEditor,
    readEntries: () => readonly string[],
    options: RecallOptions = {},
  ): boolean {
    const { snapshot, text, blocked } = inspect(editor);
    if (blocked) return false;
    if (state.type === 'idle') {
      if (direction !== 'previous' || (!options.preserveNonEmptyDraft && text.trim())) return false;
      const entries = readEntries();
      if (!entries.length) return false;
      state = { type: 'browsing', editor, draft: snapshot, entries, index: 0 };
      replaceText(editor, entries[0]);
      return true;
    }

    if (direction === 'previous') {
      if (state.index + 1 < state.entries.length) replaceText(editor, state.entries[++state.index]);
    } else if (state.index > 0) {
      replaceText(editor, state.entries[--state.index]);
    } else {
      const { draft } = state;
      state = { type: 'idle' };
      if (draft.isEmpty()) replaceText(editor, '');
      else editor.setEditorState(draft);
    }
    return true;
  }

  return {
    reset() {
      state = { type: 'idle' };
    },
    move,
    availability(editor: Lexical.LexicalEditor, readEntries: () => readonly string[]) {
      if (inspect(editor).blocked) return { canGoPrevious: false, canGoNext: false };
      return state.type === 'browsing'
        ? { canGoPrevious: state.index + 1 < state.entries.length, canGoNext: true }
        : { canGoPrevious: readEntries().length > 0, canGoNext: false };
    },
    handleKey(
      event: KeyboardEvent,
      editor: Lexical.LexicalEditor,
      readEntries: () => readonly string[],
    ): boolean {
      if (
        (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') ||
        event.isComposing ||
        event.keyCode === 229 ||
        event.altKey ||
        event.ctrlKey ||
        event.metaKey ||
        event.shiftKey
      )
        return false;
      return move(event.key === 'ArrowUp' ? 'previous' : 'next', editor, readEntries);
    },
  };
}
