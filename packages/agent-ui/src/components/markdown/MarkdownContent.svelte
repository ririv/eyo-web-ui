<script lang="ts">
  import { onDestroy, tick, untrack } from 'svelte';
  import { useAgentUiHost } from '../../host.js';
  import { useConversationUpdateMotion } from '../conversation/conversationInsertion.js';
  import { collectProseRuns, commitTermJobs, planTermJobs, projectTermRanges, provideProseTerms, type TermSnapshots } from './termAnnotations.js';
  import type { MarkdownBlock } from '../../markdown/index.js';
  import MarkdownBlockView from './MarkdownBlock.svelte';
  import { createMarkdownGrowth, isMarkdownStreamAppend, type MarkdownStreamFrame } from './markdownGrowth.js';

  let {
    blocks,
    class: className = '',
    streamFrame,
    annotateTerms = false,
  }: {
    blocks: MarkdownBlock[];
    class?: string;
    streamFrame?: MarkdownStreamFrame;
    annotateTerms?: boolean;
  } = $props();

  let viewport = $state<HTMLDivElement>();
  let root = $state<HTMLDivElement>();
  let renderedBlocks = $state.raw(untrack(() => blocks));
  const host = useAgentUiHost();
  const activeSources = $derived(annotateTerms ? host.markdownTermLookup?.sources() : undefined);
  const source = $derived(activeSources?.length ? activeSources : null);
  let observed = $state(false);
  const emptySnapshots: TermSnapshots = new Map();
  const runs = $derived(observed && source ? collectProseRuns(renderedBlocks) : []);
  let projection = $state.raw<{ source: readonly string[]; snapshots: TermSnapshots }>();
  const snapshots = $derived(projection && projection.source === source ? projection.snapshots : emptySnapshots);
  const published = $derived(projectTermRanges(runs, snapshots));
  let inFlight = $state(false);
  let timer: ReturnType<typeof setTimeout> | undefined;
  let active: AbortController | undefined;
  let failedFor = $state.raw<typeof runs>();
  provideProseTerms((node) => {
    const ranges = published.get(node);
    return source && ranges ? { sources: source, ranges } : undefined;
  });

  $effect(() => {
    const element = root;
    if (!element || !source || observed) return;
    const observer = new IntersectionObserver((entries) => {
      if (entries.some((entry) => entry.isIntersecting)) {
        observed = true;
        observer.disconnect();
      }
    }, { rootMargin: '96px 0px' });
    observer.observe(element);
    return () => observer.disconnect();
  });

  $effect(() => {
    const dictionary = source;
    if (!dictionary) return;
    return () => {
      if (timer !== undefined) clearTimeout(timer);
      timer = undefined;
      active?.abort();
    };
  });

  $effect(() => {
    if (!source || inFlight || failedFor === runs || planTermJobs(runs, snapshots).length === 0) return;
    // 按固定节奏取最新尾部，不能在每个 token 到来时取消本轮定时器。
    if (timer === undefined) timer = setTimeout(() => { timer = undefined; void pumpTerms(); }, 80);
  });

  async function pumpTerms() {
    const dictionary = source;
    const lookup = host.markdownTermLookup;
    if (!dictionary || !lookup || inFlight) return;
    const currentRuns = runs;
    const jobs = planTermJobs(currentRuns, snapshots);
    if (!jobs.length) return;
    const abort = new AbortController();
    active = abort;
    inFlight = true;
    try {
      const results = await lookup.match(dictionary, jobs.map((job) => job.input), abort.signal);
      if (!abort.signal.aborted && source === dictionary) {
        projection = { source: dictionary, snapshots: commitTermJobs(jobs, results, runs, snapshots) };
      }
    } catch (error: unknown) {
      if (!abort.signal.aborted) {
        failedFor = currentRuns;
        console.error('词典正文匹配失败', error);
      }
    } finally {
      if (active === abort) {
        active = undefined;
        inFlight = false;
      }
    }
  }

  const growth = createMarkdownGrowth();
  const updateMotion = useConversationUpdateMotion();
  let previousFrame: MarkdownStreamFrame | undefined;

  function prepareGrowth(node: HTMLElement, frame: HTMLElement, previous: MarkdownStreamFrame | undefined,
    next: MarkdownStreamFrame | undefined) {
    if (!previous && !next) return;
    if (updateMotion?.() === 'instant') {
      growth.cancel();
      return;
    }
    if (!isMarkdownStreamAppend(previous, next) || node.closest('[inert]')) {
      if (previous?.itemKey !== next?.itemKey || !next?.content.startsWith(previous?.content ?? ''))
        growth.cancel();
      return;
    }
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) {
      growth.cancel();
      return;
    }

    return growth.beforeAppend(frame, node);
  }

  $effect.pre(() => {
    const node = root;
    const frame = viewport;
    const incomingBlocks = blocks;
    const next = streamFrame;
    // 先量尚未替换的 DOM，再发布新的块；否则两次量到的都是新高度。
    const expand = node && frame ? prepareGrowth(node, frame, previousFrame, next) : undefined;
    previousFrame = next;
    renderedBlocks = incomingBlocks;
    if (!expand) return;
    let pending = true;
    void tick().then(() => {
      if (pending) expand();
    });
    return () => { pending = false; };
  });

  onDestroy(growth.cancel);
</script>

<div bind:this={viewport} class="markdown-growth">
  <div bind:this={root} class={`markdown-content chat-body-text selectable-content ${className}`}>
    {#each renderedBlocks as block (block.renderKey)}
      <MarkdownBlockView {block} />
    {/each}
  </div>
</div>

<style>
  .markdown-growth {
    display: flow-root;
  }

  :global(.markdown-content) {
    color: var(--color-chat-markdown-body);
  }

  :global(.markdown-content p) {
    margin-block: var(--chat-markdown-flow-gap);
  }

  :global(.markdown-content > :first-child),
  :global(.markdown-content p:first-child) {
    margin-top: 0;
  }

  :global(.markdown-content > :last-child),
  :global(.markdown-content p:last-child) {
    margin-bottom: 0;
  }

  :global(.markdown-content h1),
  :global(.markdown-content h2),
  :global(.markdown-content h3),
  :global(.markdown-content h4),
  :global(.markdown-content h5),
  :global(.markdown-content h6) {
    color: var(--color-chat-markdown-heading);
    font-weight: var(--chat-markdown-heading-font-weight);
    line-height: var(--chat-markdown-heading-line-height);
  }

  :global(.markdown-content h1),
  :global(.markdown-content h2),
  :global(.markdown-content h3) {
    margin-block: var(--chat-markdown-heading-large-margin-block);
  }

  :global(.markdown-content h4),
  :global(.markdown-content h5),
  :global(.markdown-content h6) {
    margin-block: var(--chat-markdown-heading-small-margin-block);
  }

  :global(.markdown-content h1) {
    font-size: var(--chat-markdown-h1-font-size);
  }

  :global(.markdown-content h2) {
    font-size: var(--chat-markdown-h2-font-size);
  }

  :global(.markdown-content h3) {
    font-size: var(--chat-markdown-h3-font-size);
  }

  :global(.markdown-content h4) {
    font-size: var(--chat-markdown-h4-font-size);
  }

  :global(.markdown-content h5) {
    font-size: var(--chat-markdown-h5-font-size);
  }

  :global(.markdown-content h6) {
    font-size: var(--chat-markdown-h6-font-size);
  }

  :global(.markdown-content strong) {
    color: var(--color-chat-markdown-strong);
    font-weight: var(--chat-markdown-strong-font-weight);
  }

  :global(.markdown-content ul),
  :global(.markdown-content ol) {
    margin-block: var(--chat-markdown-flow-gap);
    padding-inline-start: var(--chat-markdown-list-padding-inline-start);
  }

  :global(.markdown-content li) {
    margin-block: var(--chat-markdown-list-item-gap);
  }

  :global(.markdown-content li > p) {
    margin-block: var(--chat-markdown-list-item-gap);
  }

  :global(.markdown-content li::marker) {
    color: var(--color-chat-markdown-list-marker);
  }

  :global(.markdown-content blockquote) {
    margin-block: var(--chat-markdown-contained-gap);
    border-inline-start-color: var(--color-chat-markdown-blockquote-border);
    border-inline-start-style: solid;
    border-inline-start-width: var(--chat-markdown-blockquote-border-width);
    color: var(--color-chat-markdown-blockquote);
    padding-inline-start: var(--chat-markdown-blockquote-padding-inline-start);
    font-style: var(--chat-markdown-blockquote-font-style);
    font-weight: var(--chat-markdown-blockquote-font-weight);
  }

  :global(.markdown-content a:not([data-markdown-reference])) {
    color: var(--color-chat-markdown-link);
    font-weight: var(--chat-markdown-link-font-weight);
    text-decoration: var(--chat-markdown-link-decoration);
  }

  @media (hover: hover) {
    :global(.markdown-content a:not([data-markdown-reference]):hover) {
      color: var(--color-chat-markdown-link-hover);
      text-decoration: var(--chat-markdown-link-hover-decoration);
    }
  }

  :global(.markdown-content .markdown-inline-code) {
    border-radius: var(--chat-markdown-inline-code-radius);
    background: var(--color-chat-markdown-inline-code-background);
    -webkit-backdrop-filter: var(--chat-markdown-inline-code-backdrop-filter);
    backdrop-filter: var(--chat-markdown-inline-code-backdrop-filter);
    color: var(--color-chat-markdown-inline-code);
    padding: var(--chat-markdown-inline-code-padding);
    font-family:
      ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, 'Liberation Mono', 'Courier New',
      monospace;
    font-size: var(--chat-markdown-inline-code-font-size);
    font-weight: var(--chat-markdown-inline-code-font-weight);
  }

  :global(.markdown-content .markdown-table) {
    font-size: var(--chat-markdown-table-font-size);
  }

  :global(.markdown-content .markdown-table-cell) {
    border: 1px solid var(--color-chat-markdown-table-border);
    padding: var(--chat-markdown-table-cell-padding);
  }

  :global(.markdown-content .markdown-table-header) {
    background: var(--color-chat-markdown-table-header-background);
    font-weight: var(--chat-markdown-table-header-font-weight);
  }

  :global(.markdown-content hr) {
    border-color: var(--color-chat-markdown-rule);
  }

  :global(.markdown-content pre) {
    line-height: var(--chat-code-line-height);
  }

  :global(.markdown-content > .not-prose) {
    margin-block: var(--chat-markdown-contained-gap);
  }
</style>
