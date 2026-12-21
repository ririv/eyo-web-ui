<script lang="ts">
  import type { Snippet } from 'svelte';
  import { Popover } from '@ririv/shared-kit-svelte';

  let {
    label,
    children,
  }: {
    label: string;
    children: Snippet;
  } = $props();

  let open = $state(false);
  let anchor = $state<HTMLSpanElement>();

  function close() {
    open = false;
  }

  $effect(() => {
    if (!open) return;
    const handleScroll = () => {
      close();
      if (anchor && document.activeElement === anchor) anchor.blur();
    };
    window.addEventListener('scroll', handleScroll, { capture: true, passive: true });
    return () => window.removeEventListener('scroll', handleScroll, true);
  });
</script>

<span
  bind:this={anchor}
  class="chat-agent-event-meta-badge group/agent-event-meta relative inline-flex shrink-0 items-center justify-center align-middle outline-none"
  role="button"
  tabindex="0"
  aria-label={label}
  aria-expanded={open}
  onpointerenter={(event) => {
    if (event.pointerType === 'mouse') open = true;
  }}
  onpointerleave={(event) => {
    if (event.pointerType === 'mouse') open = false;
  }}
  onfocus={() => (open = true)}
  onclick={(event) => event.stopPropagation()}
  onpointerdown={(event) => {
    if (event.pointerType !== 'mouse') open = !open;
  }}
  onkeydown={(event) => {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      event.stopPropagation();
      open = !open;
    }
    if (event.key === 'Escape') open = false;
  }}
  onblur={() => {
    open = false;
  }}
>
  {@render children()}
  <Popover
    isOpen={open}
    portalAnchor={anchor}
    exclude={[anchor]}
    onClose={close}
    side="top"
    align="end"
    class="pointer-events-none w-max max-w-[min(20rem,calc(100vw-1.25rem))] px-2 py-1 font-sans text-[11px] font-medium [overflow-wrap:anywhere] whitespace-normal text-text-primary"
  >
    <span role="tooltip">{label}</span>
  </Popover>
</span>
