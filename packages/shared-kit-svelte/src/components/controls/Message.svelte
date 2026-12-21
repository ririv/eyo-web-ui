<script lang="ts">
  import { cubicOut } from 'svelte/easing';
  import { onMount } from 'svelte';
  import { CircleCheck, CircleX, Info, TriangleAlert, X } from '@lucide/svelte';

  // 直接在组件中定义并导出类型
  export type MessageType = 'SUCCESS' | 'INFO' | 'WARNING' | 'ERROR';

  export interface Message {
    id: number;
    text: string;
    type: MessageType;
    duration?: number;
  }

  interface Props extends Message {
    onClose: () => void;
  }

  let { text, type, duration = 3000, onClose }: Props = $props();

  const icons = { SUCCESS: CircleCheck, INFO: Info, WARNING: TriangleAlert, ERROR: CircleX };
  const Icon = $derived(icons[type]);

  // 上滑超过该距离即视为关闭，与系统横幅的手势一致。
  const DISMISS_DISTANCE = 24;

  let timer: ReturnType<typeof setTimeout> | undefined;
  let remaining = 0;
  let startTime = 0;
  let dragStartY = $state<number | null>(null);
  let dragOffset = $state(0);

  function startTimer() {
    if (remaining <= 0) return;
    startTime = Date.now();
    clearTimeout(timer);
    timer = setTimeout(() => onClose(), remaining);
  }

  function pauseTimer() {
    clearTimeout(timer);
    remaining = Math.max(0, remaining - (Date.now() - startTime));
  }

  function handlePointerDown(event: PointerEvent) {
    if (event.pointerType === 'mouse' || (event.target as Element).closest('button')) return;
    dragStartY = event.clientY;
    (event.currentTarget as Element).setPointerCapture(event.pointerId);
    pauseTimer();
  }

  function handlePointerMove(event: PointerEvent) {
    if (dragStartY === null) return;
    const delta = event.clientY - dragStartY;
    // 向上跟手，向下加阻尼，避免通知被拖离顶部。
    dragOffset = delta < 0 ? delta : delta * 0.2;
  }

  function handlePointerEnd() {
    if (dragStartY === null) return;
    dragStartY = null;
    if (dragOffset <= -DISMISS_DISTANCE) {
      onClose();
      return;
    }
    dragOffset = 0;
    startTimer();
  }

  function reducedMotion() {
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  }

  // 进入：从上方轻微下落并放大到原尺寸。
  function enter(_node: Element) {
    if (reducedMotion()) return { duration: 120, css: (t: number) => `opacity: ${t}` };
    return {
      duration: 260,
      easing: cubicOut,
      css: (t: number, u: number) =>
        `opacity: ${Math.min(1, t * 1.6)}; transform: translateY(${-10 * u}px) scale(${0.94 + 0.06 * t});`,
    };
  }

  // 退出：淡出缩小的同时收起占位高度，让下方通知平滑补位而不是瞬跳。
  function leave(node: Element) {
    const height = (node as HTMLElement).offsetHeight;
    const gap = parseFloat(getComputedStyle(node).marginBottom) || 0;
    if (reducedMotion()) return { duration: 100, css: (t: number) => `opacity: ${t}` };
    return {
      duration: 200,
      easing: cubicOut,
      css: (t: number, u: number) =>
        `opacity: ${t}; transform: translateY(${dragOffset - 8 * u}px) scale(${0.96 + 0.04 * t});` +
        `height: ${height * t}px; margin-bottom: ${gap * t}px;`,
    };
  }

  onMount(() => {
    remaining = duration;
    startTimer();
    return () => clearTimeout(timer);
  });
</script>

<div
  role="status"
  class="message {type.toLowerCase()}"
  class:dragging={dragStartY !== null}
  style:transform={dragOffset ? `translateY(${dragOffset}px)` : undefined}
  in:enter
  out:leave
  onpointerenter={(event) => {
    if (event.pointerType === 'mouse') pauseTimer();
  }}
  onpointerleave={(event) => {
    if (event.pointerType === 'mouse') startTimer();
  }}
  onpointerdown={handlePointerDown}
  onpointermove={handlePointerMove}
  onpointerup={handlePointerEnd}
  onpointercancel={handlePointerEnd}
>
  <span class="icon"><Icon size={16} strokeWidth={2.25} /></span>
  <span class="text">{text}</span>
  <button type="button" class="close-btn" onclick={() => onClose()} aria-label="Close notification">
    <X size={12} strokeWidth={2.5} />
  </button>
</div>

<style>
  .message {
    pointer-events: auto;
    display: flex;
    align-items: center;
    gap: 8px;
    max-width: 100%;
    min-height: 40px;
    margin-bottom: 8px;
    padding: 8px 8px 8px 14px;
    box-sizing: border-box;
    overflow: hidden;
    /* 单行时呈胶囊形，多行时退化为大圆角卡片 */
    border-radius: 20px;
    box-shadow:
      0 0 0 0.5px rgb(15 23 42 / 0.08),
      0 8px 24px -8px rgb(15 23 42 / 0.18),
      0 2px 6px -2px rgb(15 23 42 / 0.08);
    /* 只声明标准属性，避免手写前缀触发 Lightning CSS #1327。 */
    backdrop-filter: blur(12px);
    touch-action: none;
    user-select: none;
    -webkit-user-select: none;
    transition: transform 240ms cubic-bezier(0.2, 0.8, 0.2, 1);
    -webkit-font-smoothing: antialiased;
    -moz-osx-font-smoothing: grayscale;
  }

  .message.dragging {
    transition: none;
  }

  :global(.dark) .message {
    box-shadow:
      inset 0 0 0 0.5px rgb(255 255 255 / 0.1),
      0 8px 24px -8px rgb(0 0 0 / 0.5);
  }

  .icon {
    display: flex;
    flex-shrink: 0;
  }

  .text {
    min-width: 0;
    font-size: 13px;
    font-weight: 600;
    line-height: 18px;
    letter-spacing: -0.005em;
    overflow-wrap: anywhere;
  }

  .close-btn {
    display: grid;
    flex-shrink: 0;
    place-items: center;
    width: 24px;
    height: 24px;
    padding: 0;
    border: none;
    border-radius: 999px;
    background: none;
    color: inherit;
    opacity: 0.4;
    cursor: pointer;
    transition:
      opacity 150ms ease,
      background-color 150ms ease,
      transform 150ms ease;
  }

  .close-btn:active {
    transform: scale(0.9);
  }

  .close-btn:focus-visible {
    opacity: 1;
    outline: 2px solid var(--color-accent, #8e51ff);
    outline-offset: 1px;
  }

  @media (hover: hover) {
    .close-btn:hover {
      opacity: 0.8;
      background-color: color-mix(in srgb, currentColor 10%, transparent);
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .message,
    .close-btn {
      transition: none;
    }
  }

  /* 沿用原有的语义背景色与文字色，通过 CSS 变量响应 app-ui 的主题切换 */
  .success {
    background-color: rgba(34, 197, 94, 0.1);
    color: #16a34a;
  }
  .info {
    background-color: var(--color-accent-soft);
    color: var(--color-accent);
  }
  .warning {
    background-color: rgba(245, 158, 11, 0.1);
    color: #d97706;
  }
  .error {
    background-color: rgba(239, 68, 68, 0.1);
    color: #dc2626;
  }
  :global(.dark) .success {
    color: #4ade80;
  }
  :global(.dark) .warning {
    color: #fbbf24;
  }
  :global(.dark) .error {
    color: #f87171;
  }
</style>
