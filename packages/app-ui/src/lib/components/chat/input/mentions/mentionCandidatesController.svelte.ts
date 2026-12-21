import type { BridgeClient } from '$lib/appServer';
import { safeErrorKind } from '@ririv/shared-kit';
import { skillDisplayInfo } from '$lib/skills';
import type {
  FileMentionOption,
  MentionHighlightSource,
  SkillMentionOption,
} from './mentionCandidates';

export type ActiveMentionToken = {
  query: string;
};

export type MentionCandidateSelection =
  | { type: 'skill'; skill: SkillMentionOption }
  | { type: 'file'; file: FileMentionOption };

export type MentionKeyResult =
  | { handled: false }
  | { handled: true; selection?: MentionCandidateSelection };

export type MentionCandidateKind = 'skill' | 'file';

export type BeforeHighlightChange = (kind: MentionCandidateKind, nextIndex: number) => void;

// 文件候选的互斥状态集中保存查询上下文，避免旧结果与新查询被组合成非法状态。
type FileCandidateState =
  | { type: 'closed' }
  | { type: 'loading'; requestId: number; query: string; root: string }
  | { type: 'ready'; requestId: number; query: string; root: string; options: FileMentionOption[] }
  | { type: 'failed'; requestId: number; query: string; root: string };

function nextMentionIndex(currentIndex: number, delta: -1 | 1, itemCount: number) {
  if (itemCount === 0) return 0;
  return (currentIndex + delta + itemCount) % itemCount;
}

function clampMentionIndex(currentIndex: number, itemCount: number) {
  return Math.min(currentIndex, Math.max(itemCount - 1, 0));
}

export class MentionCandidatesController {
  skillOptions = $state<SkillMentionOption[]>([]);
  isSkillOpen = $state(false);
  skillQuery = $state('');
  highlightedSkillIndex = $state(0);
  skillHighlightSource = $state<MentionHighlightSource>('keyboard');

  #fileState = $state<FileCandidateState>({ type: 'closed' });
  highlightedFileIndex = $state(0);
  fileHighlightSource = $state<MentionHighlightSource>('keyboard');
  #fileSearchRequestId = 0;

  constructor(private readonly bridge: BridgeClient) {}

  get fileOptions() {
    return this.#fileState.type === 'ready' ? this.#fileState.options : [];
  }

  get isFileOpen() {
    return this.#fileState.type !== 'closed';
  }

  get isFileSearchLoading() {
    return this.#fileState.type === 'loading';
  }

  get hasFileSearchFailed() {
    return this.#fileState.type === 'failed';
  }

  get fileQuery() {
    return this.#fileState.type === 'closed' ? '' : this.#fileState.query;
  }

  get filteredSkillOptions() {
    const query = this.skillQuery.toLowerCase();
    const matches = !query
      ? this.skillOptions
      : this.skillOptions.filter(
          (skill) =>
            skill.name.toLowerCase().startsWith(query) ||
            skill.displayName.toLowerCase().startsWith(query),
        );
    return matches.slice(0, 8);
  }

  async loadSkills() {
    try {
      const response = await this.bridge.skillsList();
      const enabledSkills = response.data.flatMap((entry) =>
        entry.skills.filter((skill) => skill.enabled),
      );
      this.skillOptions = await Promise.all(
        enabledSkills.map((skill) => skillDisplayInfo(this.bridge, skill)),
      );
    } catch (error) {
      console.error('Failed to load skill mentions', safeErrorKind(error));
      this.skillOptions = [];
    }
  }

  closeSkill() {
    this.isSkillOpen = false;
    this.skillQuery = '';
    this.highlightedSkillIndex = 0;
    this.skillHighlightSource = 'keyboard';
  }

  closeFile() {
    this.#fileSearchRequestId += 1;
    this.#fileState = { type: 'closed' };
    this.highlightedFileIndex = 0;
    this.fileHighlightSource = 'keyboard';
  }

  closeAll() {
    this.closeSkill();
    this.closeFile();
  }

  sync(
    skillToken: ActiveMentionToken | null,
    fileToken: ActiveMentionToken | null,
    fileSearchRoot: string | null,
  ) {
    if (skillToken) {
      this.closeFile();
      this.syncSkill(skillToken);
      return;
    }

    if (fileToken) {
      this.closeSkill();
      this.syncFile(fileToken, fileSearchRoot);
      return;
    }

    this.closeAll();
  }

  syncSkill(token: ActiveMentionToken) {
    if (this.skillOptions.length === 0) {
      this.closeSkill();
      return;
    }

    // 同一查询的响应式刷新保留用户高亮；查询变化才回到首项。
    const queryChanged = token.query !== this.skillQuery;
    this.skillQuery = token.query;
    this.isSkillOpen = this.filteredSkillOptions.length > 0;
    this.highlightedSkillIndex = queryChanged
      ? 0
      : clampMentionIndex(this.highlightedSkillIndex, this.filteredSkillOptions.length);
    if (queryChanged) this.skillHighlightSource = 'keyboard';
  }

  syncFile(token: ActiveMentionToken, fileSearchRoot: string | null) {
    if (!fileSearchRoot) {
      this.closeFile();
      return;
    }

    if (
      this.#fileState.type !== 'closed' &&
      this.#fileState.query === token.query &&
      this.#fileState.root === fileSearchRoot
    ) {
      return;
    }

    this.highlightedFileIndex = 0;
    this.fileHighlightSource = 'keyboard';
    void this.loadFiles(token.query, fileSearchRoot);
  }

  async loadFiles(query: string, fileSearchRoot: string) {
    // 每轮查询使用单调递增标识；只允许最后一轮请求写回候选状态。
    const requestId = ++this.#fileSearchRequestId;
    this.#fileState = { type: 'loading', requestId, query, root: fileSearchRoot };
    try {
      const response = await this.bridge.fuzzyFileSearch({
        query,
        roots: [fileSearchRoot],
        cancellationToken: null,
      });
      if (requestId !== this.#fileSearchRequestId) return;
      const options = response.files.slice(0, 8).map((file) => ({
        root: file.root,
        path: file.path,
        displayName: file.path,
        matchType: file.match_type,
      }));
      this.#fileState = { type: 'ready', requestId, query, root: fileSearchRoot, options };
      this.highlightedFileIndex = clampMentionIndex(this.highlightedFileIndex, options.length);
    } catch (error) {
      if (requestId !== this.#fileSearchRequestId) return;
      console.error('搜索文件失败', safeErrorKind(error));
      this.#fileState = { type: 'failed', requestId, query, root: fileSearchRoot };
    }
  }

  pointSkill(index: number) {
    this.skillHighlightSource = 'pointer';
    this.highlightedSkillIndex = index;
  }

  pointFile(index: number) {
    this.fileHighlightSource = 'pointer';
    this.highlightedFileIndex = index;
  }

  handleKey(key: string, beforeHighlightChange?: BeforeHighlightChange): MentionKeyResult {
    if (this.isSkillOpen) return this.handleSkillKey(key, beforeHighlightChange);
    if (this.isFileOpen) return this.handleFileKey(key, beforeHighlightChange);
    return { handled: false };
  }

  confirmActive(
    skillToken: ActiveMentionToken | null,
    fileToken: ActiveMentionToken | null,
  ): MentionCandidateSelection | null {
    if (
      skillToken &&
      this.isSkillOpen &&
      skillToken.query === this.skillQuery &&
      this.filteredSkillOptions.length > 0
    ) {
      const skill =
        this.filteredSkillOptions[this.highlightedSkillIndex] ?? this.filteredSkillOptions[0];
      return skill ? { type: 'skill', skill } : null;
    }

    if (!fileToken || this.#fileState.type !== 'ready') return null;
    if (fileToken.query !== this.#fileState.query) return null;

    const file = this.#fileState.options[this.highlightedFileIndex] ?? this.#fileState.options[0];
    return file ? { type: 'file', file } : null;
  }

  handleSkillKey(key: string, beforeHighlightChange?: BeforeHighlightChange): MentionKeyResult {
    if (key === 'ArrowDown') {
      if (this.filteredSkillOptions.length > 0) {
        const nextIndex = nextMentionIndex(
          this.highlightedSkillIndex,
          1,
          this.filteredSkillOptions.length,
        );
        beforeHighlightChange?.('skill', nextIndex);
        this.skillHighlightSource = 'keyboard';
        this.highlightedSkillIndex = nextIndex;
      }
      return { handled: true };
    }

    if (key === 'ArrowUp') {
      if (this.filteredSkillOptions.length > 0) {
        const nextIndex = nextMentionIndex(
          this.highlightedSkillIndex,
          -1,
          this.filteredSkillOptions.length,
        );
        beforeHighlightChange?.('skill', nextIndex);
        this.skillHighlightSource = 'keyboard';
        this.highlightedSkillIndex = nextIndex;
      }
      return { handled: true };
    }

    if (key === 'Enter' || key === 'Tab') {
      const skill = this.filteredSkillOptions[this.highlightedSkillIndex];
      return { handled: true, selection: skill ? { type: 'skill', skill } : undefined };
    }

    if (key === 'Escape') {
      this.closeSkill();
      return { handled: true };
    }

    return { handled: false };
  }

  handleFileKey(key: string, beforeHighlightChange?: BeforeHighlightChange): MentionKeyResult {
    if (key === 'Escape') {
      this.closeFile();
      return { handled: true };
    }

    if (this.fileOptions.length === 0) return { handled: false };

    if (key === 'ArrowDown') {
      if (this.fileOptions.length > 0) {
        const nextIndex = nextMentionIndex(this.highlightedFileIndex, 1, this.fileOptions.length);
        beforeHighlightChange?.('file', nextIndex);
        this.fileHighlightSource = 'keyboard';
        this.highlightedFileIndex = nextIndex;
      }
      return { handled: true };
    }

    if (key === 'ArrowUp') {
      if (this.fileOptions.length > 0) {
        const nextIndex = nextMentionIndex(this.highlightedFileIndex, -1, this.fileOptions.length);
        beforeHighlightChange?.('file', nextIndex);
        this.fileHighlightSource = 'keyboard';
        this.highlightedFileIndex = nextIndex;
      }
      return { handled: true };
    }

    if (key === 'Enter' || key === 'Tab') {
      const file = this.fileOptions[this.highlightedFileIndex];
      return { handled: true, selection: file ? { type: 'file', file } : undefined };
    }

    return { handled: false };
  }
}
