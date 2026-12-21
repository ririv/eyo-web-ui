type AnchorRect = {
  left: number;
  top: number;
  right: number;
  bottom: number;
  scale: number;
  glyphSize: number;
};

export type ViewportHeaderAnchorUpdate =
  | { action: 'clear'; threadId: string }
  | { action: 'place'; threadId: string; rect: AnchorRect };

function viewportHeaderAnchorRect(element: HTMLElement, glyphSize: number): AnchorRect {
  const { left, top, right, bottom } = element.getBoundingClientRect();
  return { left, top, right, bottom, scale: window.devicePixelRatio, glyphSize };
}

/** 标题栏位置属于 DOM 槽位与会话，不属于聊天内容的响应式更新。 */
export function createViewportHeaderAnchor(glyphSize: number, publish: (update: ViewportHeaderAnchorUpdate) => void) {
  return (element: HTMLElement, initialThreadId: string | null) => {
    let threadId: string | null = null;
    let stop: (() => void) | undefined;

    function register(nextThreadId: string | null) {
      // 不随流式回复重注册同一个槽位：clear 会立即移除原生气泡和点击区，place 则要等下一帧测量。
      if (nextThreadId === threadId) return;
      stop?.();
      stop = undefined;
      threadId = nextThreadId;
      if (nextThreadId === null) return;
      const owner = nextThreadId;

      const header = element.closest('[data-chat-header]');
      const viewport = window.visualViewport;
      const observer = new ResizeObserver(update);
      let frame: number | undefined;
      let last = '';
      function update() {
        if (frame !== undefined) return;
        frame = requestAnimationFrame(() => {
          frame = undefined;
          if (!element.isConnected) return;
          const rect = viewportHeaderAnchorRect(element, glyphSize);
          if (rect.right <= rect.left || rect.bottom <= rect.top) return;
          const signature = JSON.stringify(rect);
          if (signature === last) return;
          last = signature;
          publish({ action: 'place', threadId: owner, rect });
        });
      }
      observer.observe(element);
      if (header) observer.observe(header);
      if (element.parentElement) observer.observe(element.parentElement);
      window.addEventListener('resize', update);
      viewport?.addEventListener('resize', update);
      update();

      stop = () => {
        if (frame !== undefined) cancelAnimationFrame(frame);
        observer.disconnect();
        window.removeEventListener('resize', update);
        viewport?.removeEventListener('resize', update);
        publish({ action: 'clear', threadId: owner });
      };
    }

    register(initialThreadId);
    return { update: register, destroy: () => register(null) };
  };
}
