<script lang="ts">
  import { mountComposerPetCanvas } from '$lib/viewport/composerPetWebEngine';

  function animate(canvas: HTMLCanvasElement) {
    return { destroy: mountComposerPetCanvas(canvas) };
  }
</script>

<canvas
  id="composer-pet-canvas"
  width="360"
  height="196"
  tabindex="-1"
  aria-hidden="true"
  data-composer-pet-canvas
  class="pointer-events-none absolute right-[9px] bottom-[calc(100%_-_10px)] z-20 h-auto w-[138px]"
  use:animate
></canvas>
