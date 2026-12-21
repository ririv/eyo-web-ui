<script lang="ts">
  import { useMcpToolIcon } from '../../host.js';
  import McpIcon from '../ui/McpIcon.svelte';
  import { AGENT_EVENT_ICON_CLASS, AGENT_EVENT_ICON_SIZE } from './styles.js';

  let { name, environmentId }: { name: string; environmentId: string | null } = $props();
  const load = useMcpToolIcon();
  let loaded = $state.raw<{ name: string; environmentId: string | null; src: string } | null>(null);
  const src = $derived(loaded?.name === name && loaded.environmentId === environmentId ? loaded.src : null);

  $effect(() => {
    const server = { name, environmentId };
    const pending = load(server);
    if (!pending) {
      loaded = null;
      return;
    }
    // 同一服务切换主题时保留当前图片，加载完成再更换；不会把旧服务的图标用于新服务。
    let disposed = false;
    void pending.then((icon) => {
      if (!disposed) loaded = icon ? { ...server, src: icon } : null;
    });
    return () => { disposed = true; };
  });
</script>

{#if src}
  <img
    {src}
    width={AGENT_EVENT_ICON_SIZE}
    height={AGENT_EVENT_ICON_SIZE}
    class="shrink-0 object-contain"
    alt=""
    draggable="false"
    onerror={(event) => {
      if (event.currentTarget.getAttribute('src') === src) loaded = null;
    }}
  />
{:else}
  <McpIcon size={AGENT_EVENT_ICON_SIZE} class={AGENT_EVENT_ICON_CLASS.mcp} />
{/if}
