<script lang="ts">
  let {
    class: className = '',
    circle = false,
    shimmer = true,
  }: {
    class?: string;
    circle?: boolean;
    shimmer?: boolean;
  } = $props();
</script>

<div
  class="skeleton {circle ? 'aspect-square rounded-full' : 'rounded'} {shimmer
    ? 'shimmer'
    : ''} {className}"
  aria-hidden="true"
></div>

<style>
  .skeleton {
    display: inline-block;
    background-color: color-mix(
      in srgb,
      var(--color-bg-tertiary, #e5e7eb) 94%,
      var(--color-text-muted, #64748b)
    );
    position: relative;
    overflow: hidden;
    pointer-events: none;
  }

  /* 兼容亮色/暗色模式下的底色 */
  :global(.dark) .skeleton {
    background-color: color-mix(
      in srgb,
      var(--color-bg-tertiary, #2a2b2f) 94%,
      var(--color-text-muted, #94a3b8)
    );
  }

  /* 流光微光效果 (Shimmer)，采用硬件加速的 translateX 动画，避免引起页面回流 */
  .shimmer::after {
    position: absolute;
    top: 0;
    right: 0;
    bottom: 0;
    left: 0;
    transform: translateX(-100%);
    background-image: linear-gradient(
      90deg,
      rgba(255, 255, 255, 0) 0%,
      rgba(255, 255, 255, 0.22) 20%,
      rgba(255, 255, 255, 0.55) 60%,
      rgba(255, 255, 255, 0) 100%
    );
    animation: shimmer-anim 1.6s infinite;
    content: '';
  }

  :global(.dark) .shimmer::after {
    background-image: linear-gradient(
      90deg,
      rgba(255, 255, 255, 0) 0%,
      rgba(255, 255, 255, 0.04) 20%,
      rgba(255, 255, 255, 0.18) 60%,
      rgba(255, 255, 255, 0) 100%
    );
  }

  @keyframes shimmer-anim {
    100% {
      transform: translateX(100%);
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .shimmer::after {
      animation: none;
      display: none;
    }
  }
</style>
