export type KeyboardMotionScope = 'chat' | 'settings' | 'none';

/** 两端只共享真实的布局节点，各自决定动画的时钟和位移。 */
export function chatKeyboardTargets(chat: HTMLElement) {
  const shifts = [...chat.querySelectorAll<HTMLElement>('[data-keyboard-shift]')];
  const scroll = chat.querySelector<HTMLElement>('[data-keyboard-scroll]');
  const flow = scroll?.querySelector<HTMLElement>('[data-keyboard-flow]');
  return { shifts, scroll, flow };
}

export const CHAT = '[data-keyboard-chat]';
export const FOLLOW = '[data-keyboard-follow]';

export function scrollFloor(element: HTMLElement) {
  return Math.max(0, element.scrollHeight - element.clientHeight);
}

/** 高度交接与贴底必须在同一次更新中完成。阅读历史时不改变阅读位置。 */
export function syncKeyboardFollowing(scroll: HTMLElement | null) {
  if (scroll?.isConnected && scroll.matches(FOLLOW)) {
    scroll.scrollTop = scrollFloor(scroll);
  }
}
