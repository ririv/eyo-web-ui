import { createIncremarkParser, type ParsedBlock } from '@incremark/core';

export type MarkdownBlock = ParsedBlock & { readonly renderKey: string };

export class MarkdownStreamPresenter {
  private parser = createIncremarkParser({ gfm: true, math: true, htmlTree: true });
  private currentItemKey: string | null = null;
  private renderedContent = '';
  private renderedAsStreaming = false;
  private completedBlocks: ParsedBlock[] = [];
  private pendingBlocks: ParsedBlock[] = [];
  private readonly projectedBlocks = new WeakMap<ParsedBlock, MarkdownBlock>();
  private readonly onUpdate: (output: { blocks: MarkdownBlock[] }) => void;

  constructor(onUpdate: (output: { blocks: MarkdownBlock[] }) => void) {
    this.onUpdate = onUpdate;
  }

  update(input: { itemKey: string; content: string; streaming: boolean }): void {
    if (
      this.currentItemKey === input.itemKey &&
      this.renderedContent === input.content &&
      this.renderedAsStreaming === input.streaming
    ) {
      return;
    }

    if (this.currentItemKey !== input.itemKey) this.resetParser(input.itemKey);

    if (input.content.startsWith(this.renderedContent) && this.renderedAsStreaming) {
      const delta = input.content.slice(this.renderedContent.length);
      if (delta.length > 0) this.applyIncrementalUpdate(this.parser.append(delta));
      if (!input.streaming) this.applyIncrementalUpdate(this.parser.finalize());
    } else if (input.streaming) {
      this.resetParser(input.itemKey);
      this.applyIncrementalUpdate(this.parser.append(input.content));
    } else {
      this.resetParser(input.itemKey);
      this.parser.render(input.content);
      this.completedBlocks = this.parser.getCompletedBlocks();
      this.pendingBlocks = [];
    }

    this.renderedContent = input.content;
    this.renderedAsStreaming = input.streaming;

    this.emit();
  }

  reset(): void {
    this.resetParser(null);
    this.emit();
  }

  dispose(): void {}

  private resetParser(itemKey: string | null): void {
    this.parser.reset();
    this.currentItemKey = itemKey;
    this.renderedContent = '';
    this.renderedAsStreaming = false;
    this.completedBlocks = [];
    this.pendingBlocks = [];
  }

  private emit(): void {
    // 解析器用起点作 ID；HTML 转换后的多个节点可能共用起点。
    // 同一位置的块按解析顺序分配渲染键，不删除内容，也不依赖整个列表的下标。
    const ordinals = new Map<string, number>();
    const blocks = [...this.completedBlocks, ...this.pendingBlocks].map((block) => {
      const ordinal = ordinals.get(block.id) ?? 0;
      ordinals.set(block.id, ordinal + 1);
      const renderKey = `${block.id}:${ordinal}`;
      const previous = this.projectedBlocks.get(block);
      if (previous?.renderKey === renderKey) return previous;
      const projected = { ...block, renderKey };
      this.projectedBlocks.set(block, projected);
      return projected;
    });
    this.onUpdate({ blocks });
  }

  private applyIncrementalUpdate(update: {
    completed: ParsedBlock[];
    updated: ParsedBlock[];
    pending: ParsedBlock[];
  }): void {
    // 用解析器完成增量合并后的顺序；按 ID 自己合并或按起点排序会误伤同起点的兄弟块。
    if (update.updated.length > 0 || update.completed.length > 0) {
      this.completedBlocks = this.parser.getCompletedBlocks();
    }
    this.pendingBlocks = update.pending;
  }
}
