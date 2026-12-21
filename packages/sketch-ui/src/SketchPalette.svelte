<script lang="ts">
  import { IconButton, overflowFade } from '@ririv/shared-kit-svelte';
  import type { SketchBoardLabels } from './sketchBoardContract';
  import { INK, type Ink } from './sketchDocument';
  import { COLOR_SWATCHES } from './sketchToolOptions';

  let {
    color,
    disabled,
    labels,
    neutralInk,
    onChange,
  }: {
    color: Ink;
    disabled: boolean;
    labels: Pick<SketchBoardLabels, 'colors' | 'customColor' | 'colorNames'>;
    neutralInk: 'black' | 'white';
    onChange: (color: Ink) => void;
  } = $props();

  const swatches = $derived([neutralInk, ...COLOR_SWATCHES]);
  const custom = $derived(!swatches.some((ink) => INK[ink] === color));
</script>

<div
  use:overflowFade
  class="swatches flex items-center gap-0.5 overflow-x-auto p-1"
  role="group"
  aria-label={labels.colors}
>
  <label
    class="custom relative grid size-7 shrink-0 place-items-center rounded-full"
    class:selected={custom}
    title={labels.customColor}
  >
    <span class="rainbow size-5 rounded-full" aria-hidden="true"></span>
    <input
      type="color"
      aria-label={labels.customColor}
      value={color}
      {disabled}
      class="absolute inset-0 size-full cursor-pointer opacity-0"
      oninput={(event) => onChange(event.currentTarget.value.toUpperCase() as Ink)}
    />
  </label>
  {#each swatches as ink, index (index === 0 ? 'neutral' : ink)}
    <IconButton
      title={labels.colorNames[ink]}
      size="sm"
      ariaPressed={color === INK[ink]}
      {disabled}
      class="size-7! rounded-full! {color === INK[ink] ? 'selected' : ''}"
      onclick={() => onChange(INK[ink])}
    >
      <span
        class="swatch block size-5 rounded-full border"
        aria-hidden="true"
        style:background-color={INK[ink]}
      ></span>
    </IconButton>
  {/each}
</div>

<style>
  .swatches {
    scrollbar-width: none;
    overscroll-behavior-inline: contain;
    touch-action: pan-x;
  }

  .swatches::-webkit-scrollbar {
    display: none;
  }

  .rainbow {
    background: conic-gradient(#e859f4, #056bff, #3fe0c5, #8be51a, #ffa51b, #ee256d, #e859f4);
  }

  .swatch {
    border-color: var(--sketch-swatch-line);
  }

  @media (hover: hover) {
    .swatches :global(button:hover) {
      background: var(--sketch-hover-overlay);
    }
  }

  .swatches :global(button:focus-visible) {
    outline: 2px solid var(--sketch-focus-ring);
    outline-offset: -1px;
  }

  .swatches :global(.selected),
  .custom:focus-within {
    box-shadow: inset 0 0 0 2px #3478d6;
  }
</style>
