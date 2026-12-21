<script lang="ts">
  let { percent, class: className }: { percent: number | null; class: string } = $props();

  const RADIUS = 7;
  const RING_STROKE_WIDTH = 1.7;
  const CIRCUMFERENCE = 2 * Math.PI * RADIUS;
  const usedProgressOffset = $derived(
    percent === null ? 0 : CIRCUMFERENCE * (Math.max(0, Math.min(100, percent)) / 100),
  );
</script>

<svg class={className} viewBox="0 0 20 20" aria-hidden="true">
  <circle
    cx="10"
    cy="10"
    r={RADIUS}
    fill="none"
    stroke="currentColor"
    stroke-width={RING_STROKE_WIDTH}
    class="text-border-strong"
  />
  {#if percent != null}
    <circle
      cx="10"
      cy="10"
      r={RADIUS}
      fill="none"
      stroke="currentColor"
      stroke-width={RING_STROKE_WIDTH}
      stroke-linecap="round"
      stroke-dasharray={CIRCUMFERENCE}
      stroke-dashoffset={usedProgressOffset}
      class="origin-center -rotate-90 transition-[stroke-dashoffset]"
    />
  {:else}
    <circle cx="10" cy="10" r="2" fill="currentColor" />
  {/if}
</svg>
