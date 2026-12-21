<script lang="ts">
  import { clickOutside } from '@ririv/shared-kit';
  import FormulaContent from './FormulaContent.svelte';
  import { formulaMarkdown } from '../../markdown/formulaMarkdown.js';
  import * as m from '../../paraglide/messages.js';
  import CopyButton from '../ui/CopyButton.svelte';

  let { source }: { source: string } = $props();
  const formula = $derived({ type: 'math', value: source } as const);
  let root = $state<HTMLDivElement>();
  let reveal = $state<'idle' | 'hovered' | 'tapped'>('idle');

  $effect(() => {
    if (!root || reveal !== 'tapped') return;
    return clickOutside(root, () => { reveal = 'idle'; }).destroy;
  });

  // 触摸点击只展示旁边的复制按钮，不把公式本身变成按钮；数学语义和选区保持不变。
  function tapToReveal(node: HTMLElement) {
    let touch = false;
    function down(event: PointerEvent) {
      touch = event.pointerType === 'touch' || event.pointerType === 'pen';
    }
    function cancel() {
      touch = false;
    }
    function click(event: MouseEvent) {
      const pointer = 'pointerType' in event ? event.pointerType : null;
      if (touch || pointer === 'touch' || pointer === 'pen') reveal = 'tapped';
      cancel();
    }
    node.addEventListener('pointerdown', down);
    node.addEventListener('pointercancel', cancel);
    node.addEventListener('click', click);
    return {
      destroy() {
        node.removeEventListener('pointerdown', down);
        node.removeEventListener('pointercancel', cancel);
        node.removeEventListener('click', click);
      },
    };
  }
</script>

<div bind:this={root} class="relative not-prose" role="group" data-markdown-display-formula
  onpointerenter={(event) => {
    if (event.pointerType === 'mouse') reveal = 'hovered';
  }}
  onpointerleave={(event) => {
    if (event.pointerType === 'mouse' && reveal === 'hovered') reveal = 'idle';
  }}
>
  <div class="text-center" data-message-formula={formulaMarkdown(formula)}
    data-message-formula-block use:tapToReveal>
    <FormulaContent {formula} presentation="message" />
  </div>
  <div class="copy-action absolute top-0 end-0 leading-none" class:revealed={reveal !== 'idle'}>
    <CopyButton content={source} title={m.formula_copy_latex()} />
  </div>
</div>

<style>
  .copy-action {
    opacity: 0;
    pointer-events: none;
    --copy-button-width: 32px;
    --copy-button-height: 32px;
    transition: opacity var(--motion-fast) ease;
  }
  .copy-action.revealed,
  .copy-action:has(:global(copy-button:focus-visible)) {
    opacity: 1;
    pointer-events: auto;
  }
  @media (pointer: coarse) {
    .copy-action {
      --copy-button-width: 44px;
      --copy-button-height: 44px;
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .copy-action { transition: none; }
  }
</style>
