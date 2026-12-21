import { getContext, setContext } from 'svelte';
import type { MarkdownTermInput, MarkdownTermRange, MarkdownTermResult } from '../../host.js';
import type { MarkdownBlock } from '../../markdown/index.js';

const PROSE_TERMS = Symbol('prose-terms');
type TermProjection = Readonly<{ sources: readonly string[]; ranges: readonly MarkdownTermRange[] }>;

export function provideProseTerms(read: (node: object) => TermProjection | undefined) {
  setContext(PROSE_TERMS, read);
}

export function useProseTerms() {
  return getContext<((node: object) => TermProjection | undefined) | undefined>(PROSE_TERMS);
}

const unmarked = new Set([
  'code', 'inlineCode', 'math', 'inlineMath', 'link', 'linkReference',
  'image', 'imageReference', 'footnoteReference', 'definition', 'html',
]);

export type ProseRun = MarkdownTermInput & { id: string; node: object };
type ProseNode = { type: string; value?: string; children?: unknown[]; tagName?: string };

export function collectProseRuns(blocks: readonly MarkdownBlock[]): ProseRun[] {
  const runs: ProseRun[] = [];
  function visit(node: ProseNode, id: string, complete: boolean) {
    if (unmarked.has(node.type)) return;
    if (node.type === 'htmlElement' && node.tagName !== 'u') return;
    if (node.type === 'text' && node.value?.trim()) {
      runs.push({ id, node, text: node.value, complete });
    }
    node.children?.forEach((child, index) => visit(child as ProseNode, `${id}.${index}`, complete));
  }
  for (const block of blocks) {
    visit(block.node, block.renderKey, block.status === 'completed');
  }
  return runs;
}

type Snapshot = MarkdownTermInput & MarkdownTermResult;
export type TermSnapshots = ReadonlyMap<string, Snapshot>;
export type TermJob = { run: ProseRun; base: Snapshot | undefined; input: MarkdownTermInput };

function isAppend(run: ProseRun, previous: Snapshot) {
  return run.text.startsWith(previous.text) && (!previous.complete || previous.text === run.text);
}

export function planTermJobs(runs: readonly ProseRun[], snapshots: TermSnapshots): TermJob[] {
  return runs.flatMap((run) => {
    const previous = snapshots.get(run.id);
    if (previous?.text === run.text && previous.complete === run.complete) return [];
    const base = previous && isAppend(run, previous) ? previous : undefined;
    return [{ run, base, input: { text: run.text.slice(base?.settled ?? 0), complete: run.complete } }];
  });
}

export function commitTermJobs(
  jobs: readonly TermJob[], results: readonly MarkdownTermResult[],
  activeRuns: readonly ProseRun[], before: TermSnapshots,
): TermSnapshots {
  const active = new Map(activeRuns.map((run) => [run.id, run]));
  const after = new Map([...before].filter(([id]) => active.has(id)));
  jobs.forEach(({ run, base }, index) => {
    const activeRun = active.get(run.id);
    if (!activeRun || !activeRun.text.startsWith(run.text) || (run.complete && activeRun.text !== run.text))
      return;
    const result = results[index];
    const offset = base?.settled ?? 0;
    after.set(run.id, {
      text: run.text,
      complete: run.complete,
      settled: offset + result.settled,
      ranges: [...(base?.ranges ?? []), ...result.ranges.map(({ start, end }) => ({
        start: start + offset,
        end: end + offset,
      }))],
    });
  });
  return after;
}

export function projectTermRanges(runs: readonly ProseRun[], snapshots: TermSnapshots) {
  const byNode = new WeakMap<object, readonly MarkdownTermRange[]>();
  for (const run of runs) {
    const snapshot = snapshots.get(run.id);
    if (snapshot && isAppend(run, snapshot) && snapshot.ranges.length)
      byNode.set(run.node, snapshot.ranges);
  }
  return byNode;
}
