<script lang="ts">
  import type { FoldPoint, SketchPaperFold } from './sketchPaperFold';
  import { sketchPaperLighting } from './sketchPaperLighting';
  import { SKETCH_PAPER, type SketchScheme } from './sketchAppearance';

  let {
    frame,
    source,
    paper,
    showReleaseCue,
  }: {
    frame: SketchPaperFold;
    source: HTMLCanvasElement;
    paper: SketchScheme;
    showReleaseCue: boolean;
  } = $props();
  let canvas = $state<HTMLCanvasElement>();
  const id = $props.id();
  const lighting = $derived(sketchPaperLighting(frame));
  const appearance = $derived(SKETCH_PAPER[paper]);
  const SHOW_THROUGH = 0.32;

  function path(context: CanvasRenderingContext2D, points: readonly FoldPoint[]) {
    context.beginPath();
    for (const point of points) context.lineTo(point.x, point.y);
    context.closePath();
  }

  $effect(() => {
    if (!canvas) return;
    const context = canvas.getContext('2d');
    if (!context) throw new Error('缺少纸背绘制上下文');
    const { width, height } = source;
    const size = canvas.getBoundingClientRect();
    if (size.width === 0 || size.height === 0) return;
    if (canvas.width !== width) canvas.width = width;
    if (canvas.height !== height) canvas.height = height;
    context.setTransform(width / size.width, 0, 0, height / size.height, 0, 0);
    context.clearRect(0, 0, size.width, size.height);

    path(context, frame.outerBack);
    context.fillStyle = appearance.back;
    context.fill();
    for (const { transform, outline } of frame.bands) {
      context.save();
      path(context, outline);
      context.clip();
      context.transform(...transform);
      // 背面没有印刷内容，正面的笔迹只透过纸背，不以原对比度显示。
      context.globalAlpha = SHOW_THROUGH;
      context.drawImage(source, 0, 0, size.width, size.height);
      context.restore();
    }

    const { x, y } = frame.normal;
    const gradient = context.createLinearGradient(
      x * frame.crease,
      y * frame.crease,
      x * (frame.crease + 2 * frame.bend),
      y * (frame.crease + 2 * frame.bend),
    );
    gradient.addColorStop(0, appearance.foldShade[0]);
    gradient.addColorStop(0.6, appearance.foldShade[1]);
    gradient.addColorStop(1, appearance.foldShade[2]);
    path(context, frame.outerBack);
    context.fillStyle = gradient;
    context.fill();
  });
</script>

<canvas
  bind:this={canvas}
  class="folded-paper pointer-events-none absolute inset-0 size-full"
  data-sketch-folded-paper
  class:light-paper={paper === 'light'}
  aria-hidden="true"
></canvas>

<svg
  class="paper-light-cue pointer-events-none absolute inset-0 size-full"
  class:ready={showReleaseCue}
  data-sketch-release-cue
  aria-hidden="true"
>
  <defs>
    <radialGradient
      id={id + '-light'}
      gradientUnits="userSpaceOnUse"
      cx="0"
      cy="0"
      r="1"
      gradientTransform={lighting.transform + ' translate(.32 0) scale(.61 1.12)'}
    >
      <stop offset="0" stop-color="#fff" stop-opacity={appearance.releaseLight} />
      <stop offset=".42" stop-color="#fff" stop-opacity={appearance.releaseLight * 0.625} />
      <stop offset=".75" stop-color="#fff" stop-opacity={appearance.releaseLight * 0.21} />
      <stop offset="1" stop-color="#fff" stop-opacity="0" />
    </radialGradient>
    <radialGradient
      id={id + '-shade'}
      gradientUnits="userSpaceOnUse"
      cx="0"
      cy="0"
      r="1"
      gradientTransform={lighting.transform + ' translate(.01 0) scale(.22 1.12)'}
    >
      <stop offset="0" stop-color="#000" stop-opacity={appearance.releaseShade} />
      <stop offset=".5" stop-color="#000" stop-opacity={appearance.releaseShade * (4 / 9)} />
      <stop offset="1" stop-color="#000" stop-opacity="0" />
    </radialGradient>
  </defs>
  <polygon points={lighting.outline} fill={'url(#' + id + '-light)'} />
  <polygon points={lighting.outline} fill={'url(#' + id + '-shade)'} />
</svg>

<style>
  .folded-paper {
    filter: drop-shadow(-2px 3px 4px rgb(0 0 0 / 33%));
  }

  .folded-paper.light-paper {
    filter: drop-shadow(-2px 3px 4px rgb(0 0 0 / 19%));
  }

  .paper-light-cue {
    opacity: 0;
    transition: opacity 110ms ease-out;
  }

  .paper-light-cue.ready {
    opacity: 1;
  }

  @media (prefers-reduced-motion: reduce) {
    .paper-light-cue {
      transition: none;
    }
  }
</style>
