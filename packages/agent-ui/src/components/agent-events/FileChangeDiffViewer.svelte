<script lang="ts">
  import { onMount } from 'svelte';
  import {
    codeLanguageHintFromFileName,
    highlightCode,
    subscribeCodeHighlightLanguages,
  } from '@ririv/shared-kit';
  import type { FileChangeEntry } from '../../model/index.js';
  import * as m from '../../paraglide/messages.js';
  import CodeSurface from '../code/CodeSurface.svelte';
  import CopyButton from '../ui/CopyButton.svelte';
  import HorizontalOverlayScrollArea from '../ui/HorizontalOverlayScrollArea.svelte';
  import { AGENT_EVENT_CODE_COPY_CLASS, AGENT_EVENT_CODE_TEXT_CLASS } from './styles.js';

  let {
    changes,
    mode = 'raw',
  }: {
    changes: FileChangeEntry[];
    mode?: 'raw' | 'summary';
  } = $props();

  let languageRevision = $state(0);

  onMount(() =>
    subscribeCodeHighlightLanguages(() => {
      languageRevision += 1;
    }),
  );

  function kindLabel(change: FileChangeEntry) {
    switch (change.kind.type) {
      case 'add':
        return m.msg_file_change_added();
      case 'delete':
        return m.msg_file_change_deleted();
      case 'update':
        return m.msg_file_change_updated();
    }
  }

  function fileName(path: string) {
    return path.split('/').pop() || path;
  }

  function highlightedContent(path: string, content: string) {
    void languageRevision;
    const source = content || ' ';
    const language = codeLanguageHintFromFileName(path);
    return highlightCode(source, language);
  }

  function lineClass(line: string) {
    if (line.startsWith('+++') || line.startsWith('---')) {
      return 'text-text-muted';
    }
    if (line.startsWith('@@')) {
      return 'bg-info/10';
    }
    if (line.startsWith('+')) {
      return 'bg-success/10';
    }
    if (line.startsWith('-')) {
      return 'bg-danger/10';
    }
    return 'text-text-tertiary';
  }

  function gutterBorderClass(line: string) {
    if (line.startsWith('+')) return 'border-success/25';
    if (line.startsWith('-')) return 'border-danger/20';
    return 'border-border-subtle';
  }

  function gutterTextClass(line: string) {
    if (line.startsWith('+')) return 'text-success';
    if (line.startsWith('-')) return 'text-danger';
    return 'text-text-muted';
  }

  function shouldShowLine(line: string) {
    if (mode === 'raw') return true;
    if (line.startsWith('@@')) return false;
    if (line.startsWith('+++') || line.startsWith('---')) return false;
    if (line.startsWith('diff --git ') || line.startsWith('index ')) return false;
    return line.startsWith('+') || line.startsWith('-');
  }

  function displayLine(line: string) {
    if (mode === 'raw') return line || ' ';
    if (line.startsWith('+') || line.startsWith('-')) return line.slice(1) || ' ';
    return line || ' ';
  }

  type SummaryDiffLine = {
    key: string;
    line: string;
    oldLine: number | null;
    newLine: number | null;
  };

  function splitContentLines(content: string): string[] {
    const lines = content.split('\n');
    if (lines.length > 1 && lines.at(-1) === '') {
      return lines.slice(0, -1);
    }
    return lines;
  }

  function contentLines(diff: string, prefix: '+' | '-'): SummaryDiffLine[] {
    return splitContentLines(diff).map((line, index) => ({
      key: `${index}:${prefix === '+' ? 'add' : 'delete'}`,
      line: `${prefix}${line}`,
      oldLine: prefix === '-' ? index + 1 : null,
      newLine: prefix === '+' ? index + 1 : null,
    }));
  }

  function parseHunkHeader(line: string) {
    const match = line.match(/^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@/);
    if (!match) return null;
    return {
      oldLine: Number(match[1]),
      newLine: Number(match[2]),
    };
  }

  function summaryLines(diff: string): SummaryDiffLine[] {
    let oldLine = 0;
    let newLine = 0;
    const lines: SummaryDiffLine[] = [];

    for (const [index, line] of diff.split('\n').entries()) {
      const hunk = parseHunkHeader(line);
      if (hunk) {
        oldLine = hunk.oldLine;
        newLine = hunk.newLine;
        continue;
      }

      if (line.startsWith('+++') || line.startsWith('---')) continue;
      if (line.startsWith('diff --git ') || line.startsWith('index ')) continue;

      if (line.startsWith('+')) {
        lines.push({ key: `${index}:add`, line, oldLine: null, newLine });
        newLine += 1;
        continue;
      }

      if (line.startsWith('-')) {
        lines.push({ key: `${index}:delete`, line, oldLine, newLine: null });
        oldLine += 1;
        continue;
      }

      oldLine += 1;
      newLine += 1;
    }

    return lines;
  }

  function changeSummaryLines(change: FileChangeEntry): SummaryDiffLine[] {
    switch (change.kind.type) {
      case 'add':
        return contentLines(change.diff, '+');
      case 'delete':
        return contentLines(change.diff, '-');
      case 'update':
        return summaryLines(change.diff);
    }
  }

  function lineNumberLabel(line: SummaryDiffLine) {
    return String(line.newLine ?? line.oldLine ?? '');
  }
</script>

{#snippet highlightedLine(path: string, content: string, className = '')}
  {@const highlighted = highlightedContent(path, content)}
  <span class="{className} {highlighted.type === 'highlighted' ? 'hljs !bg-transparent' : ''}"
    >{#if highlighted.type === 'highlighted'}{@html highlighted.html}{:else}{highlighted.code}{/if}</span
  >
{/snippet}

<div class="space-y-2">
  {#each changes as change (`${change.kind.type}:${change.path}`)}
    <CodeSurface>
      {#snippet title()}
        <span
          class="block truncate font-mono text-xs font-medium text-text-secondary"
          title={change.path}
        >
          {fileName(change.path)}
        </span>
      {/snippet}
      {#snippet actions()}
        <span
          class="chat-caption-text shrink-0 rounded-full bg-surface-selected px-1.5 leading-4 font-medium text-text-tertiary"
        >
          {kindLabel(change)}
        </span>
      {/snippet}
      {#snippet copyAction()}
        <CopyButton content={change.diff} title={m.common_copy()} class={AGENT_EVENT_CODE_COPY_CLASS} />
      {/snippet}
      <HorizontalOverlayScrollArea
        label={m.scrollbar_diff_horizontal()}
        revealOnClick
        class="overscroll-x-contain {AGENT_EVENT_CODE_TEXT_CLASS}"
        contentClass="flow-root w-max min-w-full"
      >
        {#if mode === 'summary'}
          {#each changeSummaryLines(change) as line (line.key)}
            <div class="grid w-full grid-cols-[2.5rem_1fr] whitespace-pre {lineClass(line.line)}">
              <span
                class="border-r px-2 text-right select-none {gutterBorderClass(
                  line.line,
                )} {gutterTextClass(line.line)}"
              >
                {lineNumberLabel(line)}
              </span>
              {@render highlightedLine(change.path, displayLine(line.line), 'px-2')}
            </div>
          {/each}
        {:else}
          {#each change.diff.split('\n') as line, index (`${index}:${line}`)}
            {#if shouldShowLine(line)}
              <div class="w-full px-2 whitespace-pre {lineClass(line)}">
                {@render highlightedLine(change.path, displayLine(line))}
              </div>
            {/if}
          {/each}
        {/if}
      </HorizontalOverlayScrollArea>
    </CodeSurface>
  {/each}
</div>
