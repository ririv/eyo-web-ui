<script lang="ts">
  import { McpIcon } from '@ririv/agent-ui';
  import type { McpServerStatus } from '@ririv/codex-api/generated/v2/McpServerStatus';
  import { loadMcpServerIcon, type McpServerIconCache } from '$lib/plugins/mcpServerIcon';
  import { settings } from '$lib/stores/settings.svelte';

  let {
    status,
    iconCache,
    size,
    fallbackSize = size,
    class: className = '',
  }: {
    status: McpServerStatus | null;
    iconCache: McpServerIconCache;
    size: number;
    fallbackSize?: number;
    class?: string;
  } = $props();
  let src = $state<string | null>(null);

  $effect(() => {
    const scheme = settings.themeScheme;
    const cache = iconCache;
    src = cache.get(scheme) ?? null;
    // 未返回初始化信息时仅显示已验证的图片，不为禁用的服务请求图标。
    if (!status?.serverInfo) return;
    const controller = new AbortController();
    void loadMcpServerIcon(status, scheme, controller.signal).then((url) => {
      if (controller.signal.aborted) return;
      if (url) cache.set(scheme, url);
      else cache.delete(scheme);
      src = url;
    });
    return () => controller.abort();
  });
</script>

{#if src}
  <img
    {src}
    width={size}
    height={size}
    class="shrink-0 object-contain {className}"
    alt=""
    draggable="false"
    onerror={() => {
      iconCache.delete(settings.themeScheme);
      src = null;
    }}
  />
{:else}
  <McpIcon size={fallbackSize} class="shrink-0 {className}" />
{/if}
