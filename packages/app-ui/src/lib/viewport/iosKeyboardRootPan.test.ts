// @vitest-environment jsdom
import { expect, it } from 'vitest';
import { createIosKeyboardRootPan } from './iosKeyboardRootPan';

it('键盘打开后只阻止不能在内层滚动的纵向手势，关闭后停止拦截', () => {
  document.documentElement.setAttribute('data-ios-docked-keyboard-host', '');
  const shell = document.createElement('section');
  shell.setAttribute('data-ios-keyboard-layout', '');
  shell.style.setProperty('--app-ios-keyboard-progress', '1');
  shell.innerHTML = `<main data-keyboard-chat>
    <div id="messages" style="overflow-y:auto"></div><div id="composer"></div>
  </main>`;
  document.body.append(shell);
  const messages = shell.querySelector<HTMLElement>('#messages')!;
  const composer = shell.querySelector<HTMLElement>('#composer')!;
  Object.defineProperties(messages, {
    scrollHeight: { value: 600 }, clientHeight: { value: 300 }, scrollTop: { value: 100, writable: true },
  });
  const rootPan = createIosKeyboardRootPan(document);
  function swipe(target: HTMLElement, dx: number, dy: number) {
    function send(type: string, x: number, y: number) {
      const event = new Event(type, { bubbles: true, cancelable: true });
      Object.defineProperty(event, 'touches', { value: [{ identifier: 0, clientX: x, clientY: y }] });
      target.dispatchEvent(event);
      return event.defaultPrevented;
    }
    send('touchstart', 100, 100);
    const blocked = send('touchmove', 100 + dx, 100 + dy);
    send('touchend', 100 + dx, 100 + dy);
    return blocked;
  }
  try {
    expect(swipe(composer, 0, -40)).toBe(false);
    rootPan.setDocked(true);
    expect(swipe(composer, 0, -40)).toBe(true);
    expect(swipe(composer, 40, 0)).toBe(false);
    expect(swipe(messages, 0, -40)).toBe(false);
    messages.scrollTop = 300;
    expect(swipe(messages, 0, -40)).toBe(true);
    expect(swipe(messages, 0, 40)).toBe(false);
    rootPan.setDocked(false);
    expect(swipe(composer, 0, -40)).toBe(false);
  } finally {
    rootPan.dispose();
    shell.remove();
    document.documentElement.removeAttribute('data-ios-docked-keyboard-host');
  }
});
