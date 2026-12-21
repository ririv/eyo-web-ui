<script lang="ts">
  import { randomId, safeErrorKind } from '@ririv/shared-kit';
  import type { SystemTextSelectionToolbar } from '../../host.js';
  import * as m from '../../paraglide/messages.js';
  import { messageCopyText, selectionToolbarBounds } from './messageTextRange.js';

  let { toolbar, range, bubble, controls, onClose, quote, lookup }: {
    toolbar: SystemTextSelectionToolbar;
    range: Range;
    bubble: HTMLElement;
    controls: HTMLElement | undefined;
    onClose: () => void;
    quote: { label: string; run: () => void } | null;
    lookup: { label: string; run: () => void } | null;
  } = $props();

  const id = randomId();
  let scrollEpoch = $state(0);

  function reportFailure(error: unknown) {
    console.error('系统文字工具栏请求失败：', safeErrorKind(error));
  }

  $effect(() => {
    const host = toolbar;
    const unsubscribe = host.onFinish(id, (result) => {
      if (result === 'quote') quote?.run();
      else if (result === 'lookup') lookup?.run();
      else onClose();
    });
    const win = bubble.ownerDocument.defaultView!;
    const viewport = win.visualViewport;
    let frame = 0;
    function invalidate() {
      if (frame) return;
      frame = win.requestAnimationFrame(() => {
        frame = 0;
        scrollEpoch += 1;
      });
    }
    const resize = new ResizeObserver(invalidate);
    resize.observe(bubble);
    win.addEventListener('scroll', invalidate, true);
    win.addEventListener('resize', invalidate);
    viewport?.addEventListener('resize', invalidate);
    viewport?.addEventListener('scroll', invalidate);
    return () => {
      if (frame) win.cancelAnimationFrame(frame);
      resize.disconnect();
      win.removeEventListener('scroll', invalidate, true);
      win.removeEventListener('resize', invalidate);
      viewport?.removeEventListener('resize', invalidate);
      viewport?.removeEventListener('scroll', invalidate);
      unsubscribe();
      void host.hide(id).catch(reportFailure);
    };
  });

  function syncPresentation(current: Range, _scrollEpoch: number) {
    const win = bubble.ownerDocument.defaultView!;
    const bounds = selectionToolbarBounds(current, win);
    if (!bounds) {
      void toolbar.hide(id).catch(reportFailure);
      return;
    }
    let anchor = bounds;
    if (toolbar.menuAnchor === 'range-and-handles') {
      if (!controls) return;
      // UIKit 可能把菜单放到选区下方；锚点必须包含手柄整块触摸区，而不只是蓝色圆点。
      let bottom = bounds.bottom;
      for (const handle of controls.querySelectorAll('[data-message-selection-edge]')) {
        bottom = Math.max(bottom, handle.getBoundingClientRect().bottom);
      }
      anchor = new DOMRect(bounds.left, bounds.top, bounds.width, bottom - bounds.top);
    }
    const actions = lookup ? [lookup.label] as const : [] as const;
    void toolbar.show(id, messageCopyText(current), anchor, win.innerWidth, quote?.label ?? null, m.chat_selection_copy(), ...actions)
      .catch(reportFailure);
  }

  $effect(() => syncPresentation(range, scrollEpoch));
</script>
