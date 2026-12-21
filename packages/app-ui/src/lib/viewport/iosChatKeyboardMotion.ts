import { COMPOSER_SAFE_BOTTOM, IOS_WINDOW_SAFE_BOTTOM } from './iosKeyboardSafeArea';
import { createKeyboardTrack, type KeyboardCurve } from './iosKeyboardSpring';
import { CHAT, FOLLOW, chatKeyboardTargets, scrollFloor, syncKeyboardFollowing } from './chatKeyboardTargets';
export const IOS_KEYBOARD_HISTORY_OVERLAP = '--app-ios-keyboard-history-overlap';

type ChatMotion = {
  currentHeight: number;
  targetHeight: number;
  windowHeight: number;
  windowInset: number;
  finishesAt: number;
  curve: KeyboardCurve;
  onComplete(): void;
} & (
  | { type: 'translate'; startsAt: number }
  | { type: 'measure'; composerInset: number }
);

function pinViewport(shell: HTMLElement, chat: HTMLElement | null, height: number,
  windowInset: number, composerInset: number) {
  const content = chat?.closest<HTMLElement>('.app-keyboard-content');
  shell.style.minBlockSize = shell.style.maxBlockSize = height + 'px';
  const consumers = chat?.querySelectorAll<HTMLElement>('[data-ios-keyboard-inset]') ?? [];
  const mask = chat?.querySelector<HTMLElement>('[data-keyboard-mask]');
  for (const element of consumers) element.style.setProperty(COMPOSER_SAFE_BOTTOM, composerInset + 'px');
  mask?.style.setProperty(IOS_WINDOW_SAFE_BOTTOM, windowInset + 'px');
  // 过渡用完整视口。临时测量和还原时都不继承停稳布局的历史栏延伸量。
  mask?.style.setProperty(IOS_KEYBOARD_HISTORY_OVERLAP, '0px');
  return {
    // 测量只调整内容区本身。遮罩覆盖整个窗口，不随内容区缩短。
    resize(next: number) {
      if (content) {
        content.style.blockSize = next + 'px';
        content.style.alignSelf = 'start';
      }
      if (mask) mask.style.maskSize = `100% calc(100% + ${height - next}px)`;
    },
    release() {
      shell.style.minBlockSize = shell.style.maxBlockSize = '';
      if (content) content.style.blockSize = content.style.alignSelf = '';
      for (const element of consumers) element.style.removeProperty(COMPOSER_SAFE_BOTTOM);
      mask?.style.removeProperty(IOS_WINDOW_SAFE_BOTTOM);
      mask?.style.removeProperty('mask-size');
      mask?.style.removeProperty(IOS_KEYBOARD_HISTORY_OVERLAP);
    },
  };
}

/** 过渡期间保留较大的滚动视口，键盘自己遮挡底部，最后一次性提交真实高度。 */
export function prepareIosChatKeyboardMotion(shell: HTMLElement) {
  const chat = shell.querySelector<HTMLElement>(CHAT);
  const { shifts, scroll, flow: content } = chat ? chatKeyboardTargets(chat)
    : { shifts: [], scroll: null, flow: null };
  const flow = scroll?.matches(FOLLOW) ? content : null;
  const animatedScroll = flow ? scroll : null;
  const targets = animatedScroll ? [...shifts, animatedScroll] : shifts;
  // 用正文位置对齐反向过渡；实际平移视口，避免动画撑大正文的可滚范围。
  const readTop = (element: HTMLElement) =>
    (element === animatedScroll && flow ? flow : element).getBoundingClientRect().top;
  const readTops = () => new Map(targets.map((element) => [element, readTop(element)]));
  const initialTops = readTops();

  // 先收齐几何再写安全区。WKWebView 里写完再读位置会强制刷新整棵会话树，
  // 首帧就可能晚一个刷新周期（见软键盘文档的长会话对照）。
  const floor = animatedScroll ? scrollFloor(animatedScroll) : 0;
  const scrollOffset = animatedScroll ? animatedScroll.scrollTop - floor : 0;

  return {
    // 已经溢出的长会话不需要临时缩小视口测量；首页和短会话仍按排版后的实际位置计算。
    canTranslate: shifts.every((el) => el.dataset.keyboardShift === 'bottom')
      && (!animatedScroll || floor > 0),
    play(motion: ChatMotion) {
      const { currentHeight, targetHeight, windowHeight, windowInset } = motion;
      const viewport = pinViewport(shell, chat, windowHeight, windowInset,
        motion.type === 'translate' ? windowInset : motion.composerInset);
      // 收起时先还原大视口，再用位移把真实元素放回屏幕上的起点。
      // 如果在原来的短视口里直接向下移，多行输入卡会在中途被裁掉。
      const layoutHeight = Math.max(currentHeight, targetHeight);
      const measured = shifts.filter((element) => element.getAttribute('data-keyboard-shift') === 'layout');
      // 测量时读两种布局的位置差，同一帧的合成位移会相消，不必撤掉当前动画。
      function measure(next: number) {
        const measuredTops = new Map<HTMLElement, number>();
        let settledFlowTop: number | undefined;
        if (motion.type === 'measure' && (measured.length || (animatedScroll && layoutHeight !== next))) {
          // 首页的输入栏和问候受弹性留白影响，位移不能用高度差的一半硬算。
          viewport.resize(next);
          for (const element of measured) measuredTops.set(element, element.getBoundingClientRect().top);
          if (animatedScroll) {
            // 短会话的内容盒有最小高度，会随视口一起缩小。用最终布局下的实际
            // 滚动范围推算贴底位置，避免动画结束时把正文反向拉回。
            settledFlowTop = readTop(animatedScroll) + animatedScroll.scrollTop - scrollFloor(animatedScroll);
          }
        }
        if (motion.type === 'measure') viewport.resize(layoutHeight);
        if (layoutHeight !== currentHeight) syncKeyboardFollowing(scroll);

        // 纯平移保留原布局，输入栏本来就避开了底部安全区。例如窗口缩短 403 pt、
        // 安全区 34 pt，只需上移 369 pt。测量路径已把安全区算在元素位置里。
        const delta = next - layoutHeight + (motion.type === 'translate' ? windowInset : 0);
        // 锁住原布局时起点不变；测量路径也先读完所有位置，再一起启动动画。
        const tops = motion.type === 'measure' ? readTops() : initialTops;
        function end(element: HTMLElement) {
          const top = tops.get(element)!;
          if (element === animatedScroll) {
            return motion.type === 'measure' ? (settledFlowTop ?? top) - top : delta + scrollOffset;
          }
          return measuredTops.has(element) ? measuredTops.get(element)! - top : delta;
        }
        return { tops, end };
      }
      const { tops, end } = measure(targetHeight);
      // 测量和排版也占用了原生通知给的剩余时间。所有元素从当前画面一起出发，
      // 共用截止时间；不倒拨起点追帧，也不在弹簧关键帧上叠加第二层缓动。
      const startTime = performance.now();
      const duration = motion.finishesAt - startTime;
      const hold = motion.type === 'translate' && duration > 0
        ? Math.max(0, motion.startsAt - startTime) / duration : 0;
      const tracks = targets.map(element => {
        const from = initialTops.get(element)! - tops.get(element)!;
        const to = end(element);
        return { element, from, to };
      });
      // 短会话可能在第二次报高才开始溢出，正文也要共用首条通知的时间轴。
      const moving = duration > 0 && tracks.some(({ from, to }) => Math.abs(from - to) > 0.5);
      const running = moving ? tracks.map(({ element, from, to }) => {
        const track = createKeyboardTrack(from, to, hold, motion.curve);
        const animation = element.animate(track.frames(), { duration, fill: 'both' });
        return { element, track, animation };
      }) : [];
      const animations = running.map(({ animation }) => animation);
      for (const animation of animations) animation.startTime = startTime;

      function retarget(height: number) {
        const layout = measure(height);
        const elapsed = Math.min(1, Math.max(0, Number(animations[0].currentTime) / duration));
        for (const { element, track, animation } of running) {
          const effect = animation.effect as KeyframeEffect;
          effect.setKeyframes(track.retarget(elapsed, layout.end(element)));
        }
      }

      let canceled = false;
      // 反转只 cancel，不能提交旧终点。正常结束才在释放临时布局后提交
      // 新高度，再按新滚动范围贴底；旧动画迟到的完成回调必须失效。
      function cancel() {
        canceled = true;
        scroll?.removeEventListener('pointerdown', finish);
        scroll?.removeEventListener('wheel', finish);
        for (const animation of animations) animation.cancel();
        viewport.release();
      }
      function finish() {
        if (canceled) return;
        cancel();
        motion.onComplete();
        syncKeyboardFollowing(scroll);
      }
      if (animations.length === 0) {
        finish();
      } else {
        // 用户开始翻阅时先同步实际视口，不让虚拟位移和用户滚动争用同一段内容。
        scroll?.addEventListener('pointerdown', finish, { passive: true });
        scroll?.addEventListener('wheel', finish, { passive: true });
        animations.at(-1)!.onfinish = finish;
      }
      function confirmStart(now: number) {
        // 上轮获焦到通知的间隔可能更长。只跳过尚未播放的静止段，
        // 不追赶已发生的位移，不取消重建，让输入栏和正文同刻起步。
        const waiting = motion.type === 'translate' ? Math.max(0, motion.startsAt - now) : 0;
        if (waiting > 0) {
          for (const animation of animations) animation.startTime = startTime - waiting;
        }
        return motion.finishesAt - waiting;
      }
      return { cancel, finish, layoutHeight, confirmStart, retarget };
    },
  };
}
