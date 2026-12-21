<script lang="ts">
  import type { Snippet } from 'svelte';
  import { CHAT_ATTENTION_RING_CLASS } from '@ririv/agent-ui';
  import LiquidGlassSurface from '$lib/components/ui/LiquidGlassSurface.svelte';
  import ComposerPetCanvas from './ComposerPetCanvas.svelte';

  export type ComposerSurfaceTone = 'default' | 'attention';

  let {
    tone = 'default',
    touchLifecycle = 'pointer',
    followPointer = false,
    showComposerPet = false,
    class: className = '',
    children,
  }: {
    tone?: ComposerSurfaceTone;
    touchLifecycle?: 'pointer' | 'android-touch';
    followPointer?: boolean;
    showComposerPet?: boolean;
    class?: string;
    children: Snippet;
  } = $props();
</script>

<div class="relative" data-composer-surface>
  <LiquidGlassSurface class="z-0 rounded-composer" renderer="css" {touchLifecycle} {followPointer} />
  <div
    class="group relative z-10 rounded-composer border border-border-subtle
      shadow-[0_2px_4px_-1px_rgba(0,0,0,0.08)]
      transition-shadow
      duration-200
      ease-out
      focus-within:shadow-[0_4px_8px_-2px_rgba(0,0,0,0.1)]
      {tone === 'attention' ? CHAT_ATTENTION_RING_CLASS : ''} {className}"
  >
    {@render children()}
  </div>
  {#if showComposerPet}
    <ComposerPetCanvas />
  {/if}
</div>
