import { CHAT, FOLLOW, chatKeyboardTargets, syncKeyboardFollowing } from './chatKeyboardTargets';
import type { ImeTiming } from './androidImeTimeline';

/** 保留全高布局。定时开合和手势共用真实节点、位移约束和最终的布局交接。 */
export function createAndroidChatKeyboardMotion(shell: HTMLElement, resize: (height: number) => void) {
  type State = { type: 'idle' } | { type: 'reading' } | { type: 'moving'; motion: ReturnType<typeof attach> };
  let state: State = { type: 'idle' };
  function release() {
    if (state.type === 'moving') state.motion.dispose();
    state = { type: 'idle' };
  }
  function startReading(height: number) {
    // 手动翻阅必须使用当下的真实滚动范围；本次开合不再接管用户手势。
    resize(height);
    release();
    state = { type: 'reading' };
  }
  return {
    move(viewportHeight: number, visibleHeight: number, timing: ImeTiming) {
      if (state.type === 'reading') return resize(visibleHeight);
      // 新任务与已有会话共用同一个 section，发送首条消息可能原地更换全部目标。
      if (state.type === 'moving' && !state.motion.isCurrent()) release();
      if (state.type === 'idle') {
        const chat = shell.querySelector<HTMLElement>(CHAT);
        if (!chat) return resize(visibleHeight);
        state = { type: 'moving', motion: attach(chat, startReading) };
      }
      resize(viewportHeight);
      state.motion.move(viewportHeight, visibleHeight, timing);
    },
    release,
  };
}

function attach(chat: HTMLElement, startReading: (height: number) => void) {
  const { shifts, scroll, flow } = chatKeyboardTargets(chat);
  const spacer = chat.querySelector<HTMLElement>('[data-keyboard-spacer]');
  const recent = chat.querySelector<HTMLElement>('[data-keyboard-recent]');
  const mask = scroll?.closest<HTMLElement>('[data-keyboard-mask]');
  const reserve = flow?.querySelector<HTMLElement>('.chat-flow-bottom-reserve');
  // 收起时恢复全高会立即缩短可滚范围。扩展布局之前先记录历史锚点，不能把
  // 浏览器自动截掉的 scrollTop 当成用户一次性滚到底部。
  const readingTop = scroll && !scroll.matches(FOLLOW) ? scroll.scrollTop : null;
  let clippedReading = 0;
  let viewportHeight = 0;
  let visibleHeight = 0;
  let centerTravel = 0;
  let freeSpace = 0;
  let timing: ImeTiming = { type: 'measured' };
  const animations: Animation[] = [];

  function cancelAnimations() {
    for (const animation of animations) animation.cancel();
    animations.length = 0;
  }

  function measure() {
    const previous = [centerTravel, freeSpace, clippedReading];
    // 首页上下两个等分留白均有最小高度，耗尽后标题和最近任务不能再向上走。
    if (spacer) {
      const minimum = parseFloat(getComputedStyle(spacer).minHeight);
      centerTravel = Math.max(0, spacer.getBoundingClientRect().height - minimum);
    }
    // min-h-full 会吞掉短会话的剩余空间。用末尾占位的真实底边测量，不把空白当成消息。
    freeSpace = 0;
    if (scroll && readingTop !== null) clippedReading = Math.max(0, readingTop - scroll.scrollTop);
    if (scroll && reserve && scroll.scrollHeight <= scroll.clientHeight) {
      freeSpace = Math.max(0, scroll.getBoundingClientRect().bottom - reserve.getBoundingClientRect().bottom
        - parseFloat(getComputedStyle(scroll).paddingBottom));
    }
    return previous[0] !== centerTravel || previous[1] !== freeSpace || previous[2] !== clippedReading;
  }

  function paint() {
    cancelAnimations();
    const inset = viewportHeight - visibleHeight;
    // 采样同一批键盘高度，每个节点再套自己的位移上限。不能只在首末两帧做
    // clamp，否则短会话会提前移动，首页最小留白也会过早耗尽。
    function project(el: HTMLElement, property: 'translate' | 'clipPath' | 'maskSize',
      value: (inset: number) => string) {
      if (timing.type === 'measured') {
        el.style[property] = value(inset);
        return;
      }
      const frames = timing.insets.map(n => ({ [property]: value(n) }));
      // 样本已经包含系统缓动，不再加 easing。重测后也沿用原起点，否则流式更新
      // 会让正文从头播放。fill 保持末帧，直到宿主确认并由 dispose 交给常驻布局。
      const animation = el.animate(frames, { duration: timing.duration, fill: 'both' });
      animation.startTime = timing.startTime;
      animations.push(animation);
    }
    for (const element of shifts) {
      const bottom = element.dataset.keyboardShift === 'bottom';
      project(element, 'translate', n => `0 ${-(bottom ? n : Math.min(n / 2, centerTravel))}px`);
    }
    if (recent) {
      project(recent, 'clipPath', n => {
        const clipped = Math.max(0, n - 2 * centerTravel);
        return clipped || timing.type === 'timed' ? `inset(0 0 ${clipped}px)` : '';
      });
    }
    // 移动滚动视口而非内容盒，避免改变滚动范围。翻阅历史时只移动输入栏。
    if (scroll) {
      const follow = scroll.matches(FOLLOW);
      project(scroll, 'translate', n => {
        const travel = Math.max(0, n - freeSpace);
        const shift = follow ? travel : Math.min(travel, clippedReading);
        return shift || timing.type === 'timed' ? `0 ${-shift}px` : '';
      });
    }
    if (mask) project(mask, 'maskSize', n => `100% calc(100% - ${n}px)`);
  }

  const interrupt = () => startReading(visibleHeight);
  scroll?.addEventListener('pointerdown', interrupt, true);
  scroll?.addEventListener('wheel', interrupt, { passive: true, capture: true });
  // 只在流式输出、输入栏换行或窗口变化时重测，不在每个 IME 进度帧读取几何。
  const observer = new ResizeObserver(() => {
    if (measure()) paint();
  });
  for (const element of [spacer, scroll, reserve, reserve?.previousElementSibling]) {
    if (element) observer.observe(element);
  }
  mask?.setAttribute('data-android-ime-motion', '');
  return {
    move(full: number, visible: number, next: ImeTiming) {
      const changed = viewportHeight !== full;
      if (changed) measure();
      viewportHeight = full;
      visibleHeight = visible;
      // 每次本地采样都更新手势接管所需的高度，但同一时间轴只创建一组动画；
      // 在此处反复 cancel/animate 会把浏览器播放重新变成 JS 逐帧驱动。
      if (!changed && next.type === 'timed' && timing === next) return;
      timing = next;
      paint();
    },
    isCurrent: () => chat.isConnected && shifts.length > 0 && shifts.every(el => el.isConnected),
    dispose() {
      cancelAnimations();
      observer.disconnect();
      scroll?.removeEventListener('pointerdown', interrupt, true);
      scroll?.removeEventListener('wheel', interrupt, true);
      recent?.style.removeProperty('clip-path');
      for (const el of shifts) el.style.removeProperty('translate');
      scroll?.style.removeProperty('translate');
      mask?.style.removeProperty('mask-size');
      mask?.removeAttribute('data-android-ime-motion');
      // Android 的 rAF 可以先于 ResizeObserver 读到新高度和旧 scrollTop。
      // 与 iOS 一样，在清除位移的这一刻按真实滚动范围贴底，不等下一次尺寸回调。
      syncKeyboardFollowing(scroll);
      if (scroll?.isConnected && clippedReading > 0 && readingTop !== null && !scroll.matches(FOLLOW)) {
        scroll.scrollTop = readingTop;
      }
    },
  };
}
