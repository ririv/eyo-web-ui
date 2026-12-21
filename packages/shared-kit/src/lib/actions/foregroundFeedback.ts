import type { ForegroundFeedbackTone } from './foregroundFeedbackTone';
import { foregroundHover } from './foregroundHover';
import { foregroundPress } from './foregroundPress';

/** 给同一个控件启用悬浮和按压反馈；两种状态的优先级由 CSS 决定。 */
export function foregroundFeedback(node: HTMLElement, tone: ForegroundFeedbackTone = 'neutral') {
  const hover = foregroundHover(node, tone);
  const press = foregroundPress(node, tone);

  return {
    update(next: ForegroundFeedbackTone = 'neutral') {
      hover.update(next);
      press.update(next);
    },
    destroy() {
      press.destroy();
      hover.destroy();
    },
  };
}
