// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { foregroundPress } from './foregroundPress';

let node: HTMLButtonElement;
let feedback: ReturnType<typeof foregroundPress>;

function pointer(
  type: string,
  target: EventTarget = node,
  { id = 1, x = 0, kind = 'touch', primary = true } = {},
) {
  const event = new MouseEvent(type, { bubbles: true, cancelable: true, clientX: x, button: 0 });
  Object.defineProperties(event, {
    pointerId: { value: id },
    pointerType: { value: kind },
    isPrimary: { value: primary },
  });
  target.dispatchEvent(event);
  return event;
}

beforeEach(() => {
  node = document.createElement('button');
  document.body.append(node);
  feedback = foregroundPress(node);
});

afterEach(() => {
  feedback.destroy();
  node.remove();
});

describe('前景按压反馈', () => {
  it('按下即反馈，其他指针抬起不清除，原指针在控件外松手时恢复', () => {
    const click = vi.fn();
    node.addEventListener('click', click);
    expect(pointer('pointerdown', node, { kind: 'mouse' }).defaultPrevented).toBe(false);
    expect(node.dataset.foregroundPress).toBe('neutral');
    expect(node.dataset.foregroundHover).toBeUndefined();
    expect(node.hasAttribute('data-foreground-pressed')).toBe(true);
    pointer('pointerup', window, { id: 2 });
    expect(node.hasAttribute('data-foreground-pressed')).toBe(true);
    pointer('pointerup', window);
    expect(node.hasAttribute('data-foreground-pressed')).toBe(false);
    node.click();
    expect(click).toHaveBeenCalledOnce();
  });

  it('触摸滑动、笔取消和鼠标移出都清除反馈', () => {
    pointer('pointerdown');
    pointer('pointermove', node, { x: 12 });
    expect(node.hasAttribute('data-foreground-pressed')).toBe(false);
    pointer('pointerdown', node, { kind: 'pen' });
    pointer('pointercancel', window, { kind: 'pen' });
    expect(node.hasAttribute('data-foreground-pressed')).toBe(false);
    pointer('pointerdown', node, { kind: 'mouse' });
    pointer('pointerleave', node, { kind: 'mouse' });
    expect(node.hasAttribute('data-foreground-pressed')).toBe(false);
  });

  it('支持键盘和色调更新，松键或失焦后恢复', () => {
    feedback.update('accent');
    node.dispatchEvent(new KeyboardEvent('keydown', { key: ' ' }));
    expect(node.dataset.foregroundPress).toBe('accent');
    expect(node.hasAttribute('data-foreground-pressed')).toBe(true);
    window.dispatchEvent(new KeyboardEvent('keyup', { key: ' ' }));
    expect(node.hasAttribute('data-foreground-pressed')).toBe(false);
    node.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
    node.dispatchEvent(new FocusEvent('blur'));
    expect(node.hasAttribute('data-foreground-pressed')).toBe(false);
  });

  it('禁用控件和非主指针都没有反馈', () => {
    node.disabled = true;
    pointer('pointerdown');
    node.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
    expect(node.hasAttribute('data-foreground-pressed')).toBe(false);
    node.disabled = false;
    node.setAttribute('aria-disabled', 'true');
    pointer('pointerdown');
    expect(node.hasAttribute('data-foreground-pressed')).toBe(false);
    node.removeAttribute('aria-disabled');
    pointer('pointerdown', node, { primary: false });
    expect(node.hasAttribute('data-foreground-pressed')).toBe(false);
  });
});
