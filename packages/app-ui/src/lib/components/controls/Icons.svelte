<script lang="ts">
  let {
    name,
    size = '18',
    strokeWidth = 2,
    class: className = '',
    ...rest
  } = $props<{
    name: 'sidebar-open' | 'workspace-box';
    size?: string | number;
    strokeWidth?: string | number;
    class?: string;
    [key: string]: unknown;
  }>();
</script>

<!-- 统一的 SVG 控制包装器 -->
<svg
  xmlns="http://www.w3.org/2000/svg"
  width={size}
  height={size}
  viewBox="0 0 24 24"
  fill="none"
  stroke="currentColor"
  stroke-width={strokeWidth}
  stroke-linecap="round"
  stroke-linejoin="round"
  class={className}
  {...rest}
>
  {#if name === 'sidebar-open'}
    {@render sidebar_open()}
  {:else if name === 'workspace-box'}
    {@render workspace_box()}
  {/if}
</svg>

<!-- 纯路径 Snippets -->
{#snippet sidebar_open()}
  <rect x="3" y="3" width="18" height="18" rx="2" />
  <path d="M9 3v18" />
  <path d="M3 5a2 2 0 0 1 2-2h4v18H5a2 2 0 0 1-2-2V5z" fill="currentColor" stroke="none" />
{/snippet}

{#snippet workspace_box()}
  <rect x="2" y="4" width="20" height="16" rx="3" />
  <path d="M7 10l3 3-3 3" stroke-width="2.5" />
  <path d="M14 16h3" stroke-width="2.5" />
{/snippet}
