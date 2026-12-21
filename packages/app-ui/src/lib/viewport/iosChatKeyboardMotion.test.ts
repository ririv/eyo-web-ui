// @vitest-environment jsdom
import { expect, it, vi } from 'vitest';
import { prepareIosChatKeyboardMotion } from './iosChatKeyboardMotion';

it('短会话贴底时以最终滚动范围为准，正文不会在键盘动画结束时跳回', () => {
  const shell = document.createElement('section');
  shell.className = 'app-keyboard-content';
  shell.innerHTML = `<main data-keyboard-chat>
    <div data-keyboard-scroll data-keyboard-follow><article data-keyboard-flow></article></div>
    <div data-keyboard-shift></div>
  </main>`;
  document.body.append(shell);
  try {
    const list = shell.querySelector<HTMLElement>('[data-keyboard-scroll]')!;
    const flow = shell.querySelector<HTMLElement>('[data-keyboard-flow]')!;
    const input = shell.querySelector<HTMLElement>('[data-keyboard-shift]')!;
    const contentHeight = 409;
    const height = () => Number.parseFloat(shell.style.blockSize || '763');
    Object.defineProperties(list, {
      clientHeight: { get: height },
      scrollHeight: { get: () => Math.max(height(), contentHeight) },
    });
    vi.spyOn(flow, 'getBoundingClientRect').mockImplementation(() => new DOMRect(0, 64 - list.scrollTop));
    const listAnimation = { onfinish: null as (() => void) | null, cancel: vi.fn() };
    const listAnimate = vi.fn((_frames: Keyframe[]) => listAnimation);
    const inputAnimate = vi.fn((_frames: Keyframe[]) => ({ onfinish: null, cancel: vi.fn() }));
    Object.defineProperty(list, 'animate', { value: listAnimate });
    Object.defineProperty(input, 'animate', { value: inputAnimate });
    const done = vi.fn(() => { shell.style.blockSize = '366px'; });

    prepareIosChatKeyboardMotion(shell).play({
      curve: { kind: 'bezier', points: [0, 0, 1, 1] }, type: 'measure', currentHeight: 763, targetHeight: 366, windowHeight: 763,
      windowInset: 0, composerInset: 0, finishesAt: performance.now() + 350, onComplete: done,
    });

    expect(listAnimate.mock.calls[0]?.[0].at(-1)?.transform).toBe('translateY(-43px)');
    expect(inputAnimate.mock.calls[0]?.[0].at(-1)?.transform).toBe('translateY(-397px)');
    expect(list.scrollTop).toBe(0);
    listAnimation.onfinish?.();
    expect(list.scrollTop).toBe(43);
    expect(flow.getBoundingClientRect().top).toBe(21);
    expect(done).toHaveBeenCalledOnce();
  } finally {
    shell.remove();
  }
});
