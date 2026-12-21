<script lang="ts">
  let {
    value,
    disabled,
    min = 2,
    max = 44,
    label,
    onPreview,
    onCommit,
    onCancel,
  }: {
    value: number;
    disabled: boolean;
    min?: number;
    max?: number;
    label: string;
    onPreview?: (value: number) => void;
    onCommit?: () => void;
    onCancel?: () => void;
  } = $props();
  let mouseHover = $state(false);
  let activePointer = $state<number | null>(null);
  const expanded = $derived(!disabled && (mouseHover || activePointer !== null));
  const thumbPosition = $derived(`${((max - value) / (max - min)) * 100}%`);

  function pointerEnter(event: PointerEvent) {
    if (event.pointerType === 'mouse' && window.matchMedia('(any-hover: hover)').matches) {
      mouseHover = true;
    }
  }
  function pointerLeave(event: PointerEvent) {
    if (event.pointerType === 'mouse') mouseHover = false;
  }
  function start(event: PointerEvent) {
    if (!event.isPrimary || event.button !== 0) return;
    if (event.pointerType !== 'mouse') mouseHover = false;
    activePointer = event.pointerId;
  }
  function end(event: PointerEvent) {
    if (activePointer === event.pointerId) activePointer = null;
  }

  function cancel(event: PointerEvent) {
    if (activePointer !== event.pointerId) return;
    activePointer = null;
    onCancel?.();
  }
</script>

<svelte:window onpointerup={end} onpointercancel={cancel} />

<div class="stroke-width absolute z-10" class:expanded>
  <div class="travel" aria-hidden="true">
    <span class="track"></span>
    <span class="thumb" style:top={thumbPosition}></span>
  </div>
  <input
    type="range"
    aria-label={label}
    {min}
    {max}
    step={1}
    {value}
    {disabled}
    onpointerenter={pointerEnter}
    onpointerleave={pointerLeave}
    onpointerdown={start}
    onlostpointercapture={end}
    oninput={(event) => onPreview?.(event.currentTarget.valueAsNumber)}
    onchange={() => onCommit?.()}
  />
</div>

<style>
  .stroke-width {
    --thumb-size: 17px;
    top: 50%;
    left: calc(var(--sketch-safe-left) + 0.35rem);
    transform: translateY(-50%);
    width: 2rem;
    height: clamp(5rem, 22dvh, 10rem);
  }

  .travel {
    position: absolute;
    inset: calc(var(--thumb-size) / 2) 0;
    pointer-events: none;
  }

  .track {
    position: absolute;
    inset: 0 6px;
    clip-path: polygon(
      calc(50% - 1px) 0,
      calc(50% + 1px) 0,
      calc(50% + 1px) 100%,
      calc(50% - 1px) 100%
    );
    background: var(--sketch-slider-track);
    transition: clip-path var(--motion-fast);
  }

  .stroke-width.expanded .track {
    clip-path: polygon(0 0, 100% 0, 55% 100%, 45% 100%);
  }

  .thumb {
    position: absolute;
    left: 50%;
    box-sizing: border-box;
    width: var(--thumb-size);
    height: var(--thumb-size);
    transform: translate(-50%, -50%);
    border: 1px solid var(--sketch-slider-border);
    border-radius: 50%;
    background: var(--sketch-slider-thumb);
  }

  .stroke-width:has(input:focus-visible) .thumb {
    outline: 2px solid var(--sketch-focus-ring);
    outline-offset: 2px;
  }

  @media (prefers-reduced-motion: reduce) {
    .track {
      transition: none;
    }
  }

  input {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    margin: 0;
    appearance: none;
    writing-mode: vertical-lr;
    direction: rtl;
    background: transparent;
    opacity: 0;
    touch-action: none;
    cursor: ns-resize;
  }

  input::-webkit-slider-runnable-track {
    background: transparent;
  }
  input::-webkit-slider-thumb {
    appearance: none;
    width: var(--thumb-size);
    height: var(--thumb-size);
    background: transparent;
  }
  input::-moz-range-track {
    background: transparent;
  }
  input::-moz-range-thumb {
    width: var(--thumb-size);
    height: var(--thumb-size);
    border: none;
    background: transparent;
  }
</style>
