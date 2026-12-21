<script lang="ts">
  import { renderJsonDetail } from '../../format/jsonDetail.js';

  let {
    label,
    content,
    tone = 'default',
  }: {
    label: string;
    content: string;
    tone?: 'default' | 'error';
  } = $props();

  // 详情只在展开时挂载；内容不变时复用派生值，不跟随运行时长重复高亮。
  const rendered = $derived(renderJsonDetail(content));
</script>

<!-- ToolDetailCard 内的一个分段：标签在卡片内，段间分隔由卡片统一绘制。 -->
<section aria-label={label} class="px-3 py-2 first:pt-2.5 last:pb-2.5">
  <div class="mb-1 font-mono text-[11px] tracking-tight text-text-muted">{label}</div>
  <pre
    class="m-0 overflow-x-auto font-mono text-[13px] leading-5 break-words whitespace-pre-wrap {tone ===
    'error'
      ? 'text-danger'
      : 'text-[var(--color-chat-event-detail)]'}">{#if rendered.type === 'json'}<code
        class="hljs !bg-transparent">{@html rendered.html}</code
      >{:else}{rendered.text}{/if}</pre>
</section>
