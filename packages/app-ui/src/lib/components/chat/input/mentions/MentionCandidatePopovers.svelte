<script lang="ts">
  import { Popover } from '@ririv/shared-kit-svelte';
  import * as m from '$lib/paraglide/messages.js';
  import SkillIcon from '$lib/components/skills/SkillIcon.svelte';
  import { OverlayScrollbar } from '@ririv/agent-ui';
  import type {
    FileMentionOption,
    MentionHighlightSource,
    SkillMentionOption,
  } from './mentionCandidates';
  import type { MentionCandidateKind } from './mentionCandidatesController.svelte';

  let {
    editorRef,
    isSkillOpen,
    skillOptions,
    highlightedSkillIndex,
    skillHighlightSource,
    onCloseSkill,
    onSkillPointerMove,
    onSkillSelect,
    isFileOpen,
    fileOptions,
    isFileSearchLoading,
    hasFileSearchFailed,
    fileQuery,
    highlightedFileIndex,
    fileHighlightSource,
    onCloseFile,
    onFilePointerMove,
    onFileSelect,
  }: {
    editorRef?: HTMLDivElement;
    isSkillOpen: boolean;
    skillOptions: SkillMentionOption[];
    highlightedSkillIndex: number;
    skillHighlightSource: MentionHighlightSource;
    onCloseSkill: () => void;
    onSkillPointerMove: (index: number) => void;
    onSkillSelect: (skill: SkillMentionOption) => void;
    isFileOpen: boolean;
    fileOptions: FileMentionOption[];
    isFileSearchLoading: boolean;
    hasFileSearchFailed: boolean;
    fileQuery: string;
    highlightedFileIndex: number;
    fileHighlightSource: MentionHighlightSource;
    onCloseFile: () => void;
    onFilePointerMove: (index: number) => void;
    onFileSelect: (file: FileMentionOption) => void;
  } = $props();

  let skillOptionsContainer = $state<HTMLDivElement>();
  let skillOptionsContent = $state<HTMLDivElement>();
  let fileOptionsContainer = $state<HTMLDivElement>();
  let fileOptionsContent = $state<HTMLDivElement>();
  const candidatePopoverId = $props.id();
  const skillOptionsControlId = `${candidatePopoverId}-skills`;
  const fileOptionsControlId = `${candidatePopoverId}-files`;

  function keepCandidateVisible(container: HTMLDivElement | undefined, selector: string) {
    const element = container?.querySelector<HTMLElement>(selector);
    if (!container || !element) return;

    // 键盘导航采用 active item 视口锚定：高亮项到达可视边界后位置不跳，只滚动列表内容。
    const itemTop = element.offsetTop;
    const itemBottom = itemTop + element.offsetHeight;
    const visibleTop = container.scrollTop;
    const visibleBottom = visibleTop + container.clientHeight;

    if (itemBottom > visibleBottom) {
      container.scrollTop = itemBottom - container.clientHeight;
      return;
    }

    if (itemTop < visibleTop) {
      container.scrollTop = itemTop;
    }
  }

  export function anchorCandidate(kind: MentionCandidateKind, index: number) {
    if (kind === 'skill') {
      keepCandidateVisible(skillOptionsContainer, `[data-skill-index="${index}"]`);
      return;
    }

    keepCandidateVisible(fileOptionsContainer, `[data-file-index="${index}"]`);
  }

  $effect(() => {
    if (!isSkillOpen || skillHighlightSource !== 'keyboard') return;
    keepCandidateVisible(skillOptionsContainer, `[data-skill-index="${highlightedSkillIndex}"]`);
  });

  $effect(() => {
    if (!isFileOpen || fileHighlightSource !== 'keyboard') return;
    keepCandidateVisible(fileOptionsContainer, `[data-file-index="${highlightedFileIndex}"]`);
  });
</script>

<Popover
  isOpen={isSkillOpen}
  side="top"
  align="start"
  radius="menu"
  exclude={[editorRef]}
  onClose={onCloseSkill}
  class="mb-2 w-full p-[var(--menu-inset)]"
>
  <div class="relative">
    <div
      bind:this={skillOptionsContainer}
      id={skillOptionsControlId}
      class="overlay-scrollbar-target max-h-64 overflow-y-auto"
    >
      <div bind:this={skillOptionsContent}>
        <!-- 只响应真实指针移动，避免弹层出现在静止指针下方时意外改写键盘高亮。 -->
        {#each skillOptions as skill, index (skill.path)}
          <button
            type="button"
            data-skill-index={index}
            class="flex w-full items-start gap-2 rounded-menu-item px-3 py-2 text-left {index ===
            highlightedSkillIndex
              ? 'bg-surface-selected'
              : skillHighlightSource === 'pointer'
                ? 'transition-colors hover:bg-surface-hover'
                : ''}"
            onpointerdown={(event) => event.preventDefault()}
            onpointermove={() => onSkillPointerMove(index)}
            onclick={() => onSkillSelect(skill)}
          >
            <span class="mt-0.5">
              <SkillIcon
                src={skill.iconSrc}
                brandColor={skill.brandColor}
                label={skill.displayName}
              />
            </span>
            <span class="flex min-w-0 flex-col gap-0.5 sm:flex-row sm:items-baseline sm:gap-2">
              <span class="shrink-0 text-[13px] font-semibold text-text-primary"
                >{skill.displayName}</span
              >
              {#if skill.description}
                <span class="min-w-0 text-[11px] text-text-tertiary sm:truncate"
                  >{skill.description}</span
                >
              {/if}
            </span>
          </button>
        {/each}
      </div>
    </div>
    <OverlayScrollbar
      container={skillOptionsContainer}
      content={skillOptionsContent}
      controls={skillOptionsControlId}
      label={m.scrollbar_skill_candidates()}
    />
  </div>
</Popover>

<Popover
  isOpen={isFileOpen}
  side="top"
  align="start"
  radius="menu"
  exclude={[editorRef]}
  onClose={onCloseFile}
  class="mb-2 w-full p-[var(--menu-inset)]"
>
  <div class="relative">
    <div
      bind:this={fileOptionsContainer}
      id={fileOptionsControlId}
      class="overlay-scrollbar-target max-h-64 overflow-y-auto"
    >
      <div bind:this={fileOptionsContent}>
        {#if isFileSearchLoading && fileOptions.length === 0}
          <div class="px-3 py-2 text-[13px] text-text-tertiary">
            {m.chat_loading()}
          </div>
        {:else if hasFileSearchFailed}
          <div class="px-3 py-2 text-[13px] text-danger">
            {m.file_search_failed()}
          </div>
        {:else if fileOptions.length === 0}
          <div class="px-3 py-2 text-[13px] text-text-tertiary">
            {fileQuery ? m.file_search_no_matches() : m.file_search_type_to_search()}
          </div>
        {:else}
          {#each fileOptions as file, index (`${file.root}/${file.path}`)}
            <button
              type="button"
              data-file-index={index}
              class="flex w-full items-center gap-2 rounded-menu-item px-3 py-2 text-left {index ===
              highlightedFileIndex
                ? 'bg-surface-selected'
                : fileHighlightSource === 'pointer'
                  ? 'transition-colors hover:bg-surface-hover'
                  : ''}"
              onpointerdown={(event) => event.preventDefault()}
              onpointermove={() => onFilePointerMove(index)}
              onclick={() => onFileSelect(file)}
            >
              <span
                class="min-w-0 flex-1 truncate font-mono text-[12px] font-medium text-text-primary"
                >{file.displayName}</span
              >
              <span
                class="shrink-0 text-[10px] tracking-wide text-text-muted uppercase"
                >{file.matchType}</span
              >
            </button>
          {/each}
        {/if}
      </div>
    </div>
    <OverlayScrollbar
      container={fileOptionsContainer}
      content={fileOptionsContent}
      controls={fileOptionsControlId}
      label={m.scrollbar_file_candidates()}
    />
  </div>
</Popover>
