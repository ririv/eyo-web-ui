import type { ForegroundFeedbackTone } from './foregroundFeedbackTone';

const HOVER_ATTRIBUTE = 'data-foreground-hover';

/** 启用 CSS 悬浮反馈，无需监听指针事件。 */
export function foregroundHover(node: HTMLElement, tone: ForegroundFeedbackTone = 'neutral') {
  function update(next: ForegroundFeedbackTone = 'neutral') {
    node.setAttribute(HOVER_ATTRIBUTE, next);
  }

  update(tone);
  return {
    update,
    destroy() {
      node.removeAttribute(HOVER_ATTRIBUTE);
    },
  };
}
