<script lang="ts">
  import type { MarkdownFormulaData } from '../../markdown/formulaMarkdown.js';
  import { renderMath } from '../../markdown/index.js';
  import * as m from '../../paraglide/messages.js';
  import HorizontalOverlayScrollArea from '../ui/HorizontalOverlayScrollArea.svelte';

  let { formula, presentation }: {
    formula: MarkdownFormulaData;
    presentation: 'message' | 'preview';
  } = $props();

  const display = $derived(formula.type === 'math');
</script>

<!-- 行内公式和输入预览不让滑块拦截选词、轻点和纵向滑动。 -->
<HorizontalOverlayScrollArea
  label={m.scrollbar_formula_horizontal()}
  layout={display ? 'block' : 'inline'}
  mode={display && presentation === 'message' ? 'interactive' : 'indicator'}
  revealOnClick
  class="overscroll-x-contain"
  contentClass={display ? 'flow-root w-max min-w-full' : 'block w-max whitespace-nowrap'}
>
  {@html renderMath(formula.value, display)}
</HorizontalOverlayScrollArea>
