<script lang="ts">
  import { CodeXml } from '@lucide/svelte';
  import { useToolArgumentsSheet, type ToolArgumentsSheet } from '../../../host.js';
  import * as m from '../../../paraglide/messages.js';
  import { AGENT_EVENT_ICON_SIZE } from '../styles.js';
  import type { RawToolArguments } from './arguments.js';
  import RawToolArgumentsDialog from './RawToolArgumentsDialog.svelte';

  let { source, touch, onPanelActiveChange }: {
    source: RawToolArguments;
    touch: boolean;
    onPanelActiveChange: (active: boolean) => void;
  } = $props();
  const selectSheet = useToolArgumentsSheet();
  type Panel = { type: 'closed' } | { type: 'open' | 'closing'; Sheet: ToolArgumentsSheet | undefined };
  type TouchPress = Pick<Touch, 'identifier' | 'clientX' | 'clientY'>;
  const TAP_SLOP = 10;
  let panel = $state<Panel>({ type: 'closed' });
  const Sheet = $derived(panel.type === 'closed' ? selectSheet() : panel.Sheet);
  let press: TouchPress | null = null;

  function open(buttonToBlur?: HTMLButtonElement) {
    if (panel.type !== 'closed') return;
    buttonToBlur?.blur();
    panel = { type: 'open', Sheet };
    onPanelActiveChange(true);
  }

  function startTouchTap(event: TouchEvent) {
    press = touch && panel.type === 'closed' && event.touches.length === 1 ? event.touches[0] : null;
  }

  function isSameTap(point: Touch | undefined, start: TouchPress) {
    return point?.identifier === start.identifier &&
      Math.hypot(point.clientX - start.clientX, point.clientY - start.clientY) <= TAP_SLOP;
  }

  function moveTouchTap(event: TouchEvent) {
    if (press && (event.touches.length !== 1 || !isSameTap(event.touches[0], press))) cancelTouchTap();
  }

  function cancelTouchTap() {
    press = null;
  }

  // 现象：快速左滑露出 </> 后，按钮收到了触摸按下和抬起，却收不到 click。
  // 原因：Android WebView 的 Chromium 会过滤打断惯性滑动的点按（FilterTapSuppression）。
  // 处理：只在已露出的按钮上确认单指点按，以 touchend 打开并阻止浏览器重复合成 click；
  // 滚动、移出和取消不拦截，鼠标、键盘与辅助技术仍使用原生 click。
  function finishTouchTap(event: TouchEvent & { currentTarget: HTMLButtonElement }) {
    const start = press;
    press = null;
    if (!start || !touch || panel.type !== 'closed' || event.touches.length !== 0 ||
        event.changedTouches.length !== 1) return;
    const point = event.changedTouches[0];
    if (!isSameTap(point, start)) return;
    const button = event.currentTarget;
    if (!button.contains(button.ownerDocument.elementFromPoint(point.clientX, point.clientY))) return;
    event.preventDefault();
    open(button);
  }

  function close() {
    if (panel.type === 'open') panel = { type: 'closing', Sheet: panel.Sheet };
  }

  function finishClose() {
    panel = { type: 'closed' };
    onPanelActiveChange(false);
  }
</script>

<button
  type="button"
  title={m.msg_tool_view_raw_arguments()}
  aria-label={m.msg_tool_view_raw_arguments()}
  data-tool-arguments-active={panel.type !== 'closed' ? '' : undefined}
  class="agent-event-arguments-button flex h-6 w-full cursor-pointer items-center justify-center rounded-control border-0 bg-transparent p-0 text-text-muted transition-colors duration-[var(--motion-fast)] hover:text-text-primary focus-visible:ring-1 focus-visible:ring-border-strong focus-visible:outline-none"
  ontouchstart={startTouchTap}
  ontouchmove={moveTouchTap}
  ontouchcancel={cancelTouchTap}
  ontouchend={finishTouchTap}
  oncontextmenu={cancelTouchTap}
  onclick={(event) => open(event.detail > 0 ? event.currentTarget : undefined)}
>
  <CodeXml size={AGENT_EVENT_ICON_SIZE} class="shrink-0" />
</button>
<!-- 先挂载表面，打开时只切换可见性，现有抽屉的本地入场动画才能执行。 -->
<RawToolArgumentsDialog
  phase={panel.type} {source} {Sheet} onClose={close}
  onAfterClose={finishClose}
/>
