import type { LexicalEditor } from 'lexical';
import type { BridgeClient } from '$lib/appServer';
import type {
  EditorContent,
  NativeEditorMutation,
  NativeEditorSnapshot,
} from '$lib/bridge/nativeEditor.svelte';
import {
  formatFileMentionLabel,
  type FileMentionOption,
  type SkillMentionOption,
} from './mentionCandidates';
import {
  MentionCandidatesController,
  type MentionCandidateKind,
  type MentionCandidateSelection,
} from './mentionCandidatesController.svelte';
import {
  activeLexicalMentionToken,
  activeNativeMentionToken,
  insertLexicalFileMention,
  insertLexicalSkillMention,
} from './composerMentionEditing';

/** 统一提及候选与键盘动作；原生和 Lexical 各自写入自己的编辑器。 */
export function createComposerMentions(
  bridge: BridgeClient,
  options: {
    isNative: () => boolean;
    nativeSnapshot: () => NativeEditorSnapshot | null;
    lexicalEditor: () => LexicalEditor | undefined;
    writeNative: (action: NativeEditorMutation) => void;
    fileSearchRoot: () => string | null;
    anchorCandidate: (kind: MentionCandidateKind, index: number) => void;
    runPrimary: () => void;
  },
) {
  const mentionCandidates = new MentionCandidatesController(bridge);

  function activeTextToken(trigger: '$' | '@') {
    const editor = options.lexicalEditor();
    return options.isNative()
      ? activeNativeMentionToken(options.nativeSnapshot(), trigger)
      : editor
        ? activeLexicalMentionToken(editor, trigger)
        : null;
  }

  function syncMentionPopovers() {
    mentionCandidates.sync(activeTextToken('$'), activeTextToken('@'), options.fileSearchRoot());
  }

  function insertSkillMention(skill: SkillMentionOption) {
    if (options.isNative()) {
      return insertNativeMention('$', {
        mentionType: 'skill',
        label: `$${skill.name}`,
        name: skill.name,
        path: skill.path,
        displayName: skill.displayName,
        iconSrc: skill.iconSrc,
        brandColor: skill.brandColor,
      });
    }
    const editor = options.lexicalEditor();
    const inserted = editor ? insertLexicalSkillMention(editor, skill) : false;
    if (inserted) mentionCandidates.closeSkill();
    return inserted;
  }

  function insertFileMention(file: FileMentionOption) {
    if (options.isNative()) {
      const label = formatFileMentionLabel(file.path);
      return insertNativeMention('@', {
        mentionType: 'file',
        label,
        name: file.path,
        path: file.path,
        displayName: label,
      });
    }
    const editor = options.lexicalEditor();
    const inserted = editor ? insertLexicalFileMention(editor, file) : false;
    if (inserted) mentionCandidates.closeFile();
    return inserted;
  }

  function insertMentionSelection(selection: MentionCandidateSelection | null | undefined) {
    if (!selection) return false;
    if (selection.type === 'skill') {
      return insertSkillMention(selection.skill);
    }
    return insertFileMention(selection.file);
  }

  function insertNativeMention(
    trigger: '$' | '@',
    data: EditorContent['mentions'][number]['data'],
  ) {
    const snapshot = options.nativeSnapshot();
    const token = activeTextToken(trigger);
    if (!snapshot || !token) return false;
    options.writeNative({
      action: 'insert',
      start: snapshot.selectionStart - token.query.length - 1,
      end: snapshot.selectionEnd,
      data,
    });
    if (trigger === '$') mentionCandidates.closeSkill();
    else mentionCandidates.closeFile();
    return true;
  }

  function consumeComposerKey(e: KeyboardEvent) {
    e.preventDefault();
    e.stopPropagation();
    e.stopImmediatePropagation();
  }

  function handleKeydown(e: KeyboardEvent) {
    if (e.isComposing) return;

    const mentionKeyResult = mentionCandidates.handleKey(e.key, (kind, nextIndex) => {
      options.anchorCandidate(kind, nextIndex);
    });
    if (mentionKeyResult.handled) {
      // 选项状态可能晚于真实选区；插入失败时必须把按键交还编辑器，不能静默吞掉。
      const applied =
        mentionKeyResult.selection === undefined ||
        insertMentionSelection(mentionKeyResult.selection);
      if (applied) {
        consumeComposerKey(e);
        return;
      }
    }

    if (
      (e.key === 'Enter' || e.key === 'Tab') &&
      insertMentionSelection(
        mentionCandidates.confirmActive(activeTextToken('$'), activeTextToken('@')),
      )
    ) {
      consumeComposerKey(e);
      return;
    }

    if (e.key === 'Enter' && !e.shiftKey) {
      consumeComposerKey(e);
      options.runPrimary();
    }
  }

  return {
    mentionCandidates,
    syncMentionPopovers,
    insertSkillMention,
    insertFileMention,
    handleKeydown,
  };
}
