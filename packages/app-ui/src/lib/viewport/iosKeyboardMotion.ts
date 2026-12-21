import { sameCurve, type KeyboardCurve } from './iosKeyboardSpring';
import { isMock } from '$lib/bridge/mockMode';
import type { KeyboardMotionScope } from './chatKeyboardTargets';
import { IOS_KEYBOARD_HISTORY_OVERLAP, prepareIosChatKeyboardMotion } from './iosChatKeyboardMotion';
import { createIosKeyboardRootPan } from './iosKeyboardRootPan';
import { observeIosKeyboardReentry, sameKeyboardGeometry } from './iosKeyboardReentry';
import { createIosKeyboardSafeArea } from './iosKeyboardSafeArea';

interface KeyboardTransitionGeometry {
  // 可用内容高度，不是键盘高度。宿主已扣除可见的历史栏，网页不能再扣一次。
  height: number;
  // 宿主发送这一条通知时的剩余毫秒数，不是总时长，也不是跨进程的绝对时间戳。
  durationMs: number;
  unoccludedHeight: number;
  bottomSafeArea: number;
  // 键盘上沿在宿主中的位置，不扣历史栏；收起时等于窗口高度。
  keyboardTop: number;
  curve: KeyboardCurve | { kind: 'stationary' };
}

export type DockedKeyboardTransition =
  | (KeyboardTransitionGeometry & { type: 'docked' })
  | (KeyboardTransitionGeometry & { type: 'dismissed' });

export const IOS_KEYBOARD_LAYOUT_ATTRIBUTE = 'data-ios-keyboard-layout';
export const IOS_KEYBOARD_PROGRESS = '--app-ios-keyboard-progress';
export const IOS_KEYBOARD_VIEWPORT_ATTRIBUTE = 'data-ios-keyboard-viewport';
export const IOS_KEYBOARD_HEIGHT = '--app-ios-keyboard-height';
export const IOS_UNOCCLUDED_HEIGHT = '--app-ios-unoccluded-height';
const IOS_DOCKED_KEYBOARD_HOST_ATTRIBUTE = 'data-ios-docked-keyboard-host';

/** 根壳保持全高，只过渡需要避让键盘的内容区。 */
export function installIosKeyboardMotion(
  shell: HTMLElement,
  readMotionScope: () => KeyboardMotionScope,
  observeHostHeight: (listener: (height: number) => void) => () => void,
) {
  function setProgress(progress: number) {
    shell.setAttribute(IOS_KEYBOARD_LAYOUT_ATTRIBUTE, '');
    shell.style.setProperty(IOS_KEYBOARD_PROGRESS, String(progress));
  }
  function clearLayout() {
    shell.removeAttribute(IOS_KEYBOARD_LAYOUT_ATTRIBUTE);
    shell.style.removeProperty(IOS_KEYBOARD_PROGRESS);
  }
  function setKeyboardViewport(unoccludedHeight: number, height: number, keyboardTop: number) {
    shell.style.setProperty(IOS_UNOCCLUDED_HEIGHT, `${unoccludedHeight}px`);
    shell.style.setProperty(IOS_KEYBOARD_HEIGHT, `${height}px`);
    shell.style.setProperty(IOS_KEYBOARD_HISTORY_OVERLAP, `${keyboardTop - height}px`);
    shell.setAttribute(IOS_KEYBOARD_VIEWPORT_ATTRIBUTE, '');
  }
  function clearKeyboardViewport() {
    shell.removeAttribute(IOS_KEYBOARD_VIEWPORT_ATTRIBUTE);
    shell.style.removeProperty(IOS_UNOCCLUDED_HEIGHT);
    shell.style.removeProperty(IOS_KEYBOARD_HEIGHT);
    shell.style.removeProperty(IOS_KEYBOARD_HISTORY_OVERLAP);
  }
  // Mock 布局预览只模拟停靠状态，不弹出键盘或伪造键盘动画。
  const mockDocked = isMock ? new URLSearchParams(window.location.search).get('ipadKeyboardDocked') : null;
  if (mockDocked !== null) {
    const unoccludedHeight = Number(mockDocked);
    const height = shell.getBoundingClientRect().height;
    if (Number.isFinite(unoccludedHeight) && unoccludedHeight >= height && height > 0) {
      setKeyboardViewport(unoccludedHeight, height, height);
    }
    setProgress(1);
    return () => { clearKeyboardViewport(); clearLayout(); };
  }
  const bridge = window.codexBridge;
  if (bridge?.platform !== 'ios' || !bridge.onDockedKeyboardTransition) return () => {};
  const root = shell.ownerDocument.documentElement;
  root.setAttribute(IOS_DOCKED_KEYBOARD_HOST_ATTRIBUTE, '');
  const rootPan = createIosKeyboardRootPan(shell.ownerDocument);
  const composerSafeArea = createIosKeyboardSafeArea(shell);

  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  let active: {
    cancel(): void;
    finish(): void;
    transition: DockedKeyboardTransition;
    finishesAt: number;
  } & ({ scope: 'chat'; layoutHeight: number; retarget(height: number): void } | { scope: 'settings' }) | undefined;
  let dismissedHeight: number | undefined;
  let hostHeight = shell.getBoundingClientRect().height;
  function cancel() {
    active?.cancel();
    active = undefined;
  }
  function releaseViewportWhenRestored() {
    if (active || dismissedHeight === undefined || Math.abs(hostHeight - dismissedHeight) > 0.5) return;
    dismissedHeight = undefined;
    clearKeyboardViewport();
  }
  const unobserveHostHeight = observeHostHeight((height) => {
    hostHeight = height;
    releaseViewportWhenRestored();
  });
  // 搜狗再次唤起时，原生通知后的前两帧之间实测可停顿 67 ms。
  // 预先交给合成器的只是平移，不改变视口；没有本次通知就不能提交停靠布局。
  let prepared: {
    target: DockedKeyboardTransition;
    confirm(now: number, done: () => void): void;
    discard(): void;
  } | undefined;
  const reentry = bridge.onKeyboardInputModeChange && observeIosKeyboardReentry(shell, {
    onInputModeChange: bridge.onKeyboardInputModeChange,
    enabled: () => !active && !reducedMotion.matches && readMotionScope() === 'chat'
      && !shell.hasAttribute(IOS_KEYBOARD_VIEWPORT_ATTRIBUTE),
    discard: () => prepared?.discard(),
    prepare(target, startsAt) {
      if (target.curve.kind === 'stationary') return;
      const motion = prepareIosChatKeyboardMotion(shell);
      if (!motion.canTranslate) return;
      const finishesAt = startsAt + target.durationMs;
      // 外接键盘可能只有焦点。静止段结束时仍未收到停靠通知就撤销。
      function check(now: number) {
        if (now < startsAt) frame = requestAnimationFrame(check);
        else prepared?.discard();
      }
      let frame = requestAnimationFrame(check);
      let completed = false;
      let complete = () => {
        completed = true;
        cancelAnimationFrame(frame);
        prepared = undefined;
      };
      const controls = motion.play({
        type: 'translate', startsAt, finishesAt, currentHeight: target.unoccludedHeight, curve: target.curve,
        targetHeight: target.height, windowHeight: target.unoccludedHeight,
        windowInset: target.bottomSafeArea, onComplete: () => complete(),
      });
      // 没有位移时 play 会同步完成，不能留下等待确认的旧动画。
      if (completed) return;
      prepared = {
        target,
        confirm(now, done) {
          cancelAnimationFrame(frame);
          complete = done;
          active = { ...controls, scope: 'chat', transition: target, finishesAt: controls.confirmStart(now) };
          prepared = undefined;
        },
        discard() {
          cancelAnimationFrame(frame);
          controls.cancel();
          prepared = undefined;
        },
      };
    },
  });
  const unsubscribe = bridge.onDockedKeyboardTransition((transition) => {
    const { type, height, durationMs, unoccludedHeight, bottomSafeArea, keyboardTop } = transition;
    if ((type !== 'docked' && type !== 'dismissed')
      || !Number.isFinite(keyboardTop) || keyboardTop < height || keyboardTop > unoccludedHeight
      || !Number.isFinite(height)
      || height < 0 || !Number.isFinite(durationMs)
      || !Number.isFinite(unoccludedHeight) || unoccludedHeight <= 0 || height > unoccludedHeight
      || !Number.isFinite(bottomSafeArea) || bottomSafeArea < 0 || bottomSafeArea > unoccludedHeight) return;
    const now = performance.now();
    reentry?.accept(transition, now);
    rootPan.setDocked(type === 'docked');
    const scope = readMotionScope();
    if (prepared && (scope !== 'chat' || reducedMotion.matches || durationMs <= 0
      // 提前准备只是预排；只有本轮首条通知确认曲线一致，才能沿用预排的关键帧。
      || transition.curve.kind === 'stationary' || prepared.target.curve.kind === 'stationary'
      || !sameCurve(prepared.target.curve, transition.curve)
      || prepared.target.keyboardTop !== keyboardTop || !sameKeyboardGeometry(prepared.target, transition))) prepared.discard();
    // 同一终点的重复通知可能已无剩余时长，不能用它提前截断正在合成的位移。
    // 页面或高度真正改变时，仍从当前位置接管。
    if (active?.scope === scope && sameKeyboardGeometry(active.transition, transition)) {
      active.transition = transition;
      return;
    }
    // 搜狗首开实测在 115 ms 内依次报 755 → 539 → 471。窗口和安全区没变时，
    // 同向增高只修改原动画的终点，不能按后两条通知重新播放或改动首次截止时间。
    if (scope === 'chat' && active?.scope === 'chat' && active.transition.type === 'docked'
      && type === 'docked' && height < active.transition.height && now < active.finishesAt
      && active.transition.unoccludedHeight === unoccludedHeight
      && active.transition.bottomSafeArea === bottomSafeArea && !reducedMotion.matches) {
      active.transition = transition;
      active.retarget(height);
      return;
    }
    const style = getComputedStyle(shell);
    const current = active?.scope === 'chat' ? active.layoutHeight
      : shell.hasAttribute(IOS_KEYBOARD_VIEWPORT_ATTRIBUTE)
        ? Number.parseFloat(style.getPropertyValue(IOS_KEYBOARD_HEIGHT))
        : shell.getBoundingClientRect().height;
    const currentProgress = Number(style.getPropertyValue(IOS_KEYBOARD_PROGRESS));
    // 其它停靠几何变化只允许缩短剩余时间。反向时必须用新通知的时长，否则临近停稳时
    // 收键盘会把整段退场挤进进场的最后几毫秒。
    const finishesAt = scope === 'chat' && type === 'docked'
      && active?.scope === 'chat' && active.transition.type === 'docked'
      ? Math.min(active.finishesAt, now + durationMs)
      : now + durationMs;
    dismissedHeight = type === 'dismissed' ? unoccludedHeight : undefined;
    const progress = type === 'docked' ? 1 : 0;
    function writeComposerSafeArea() {
      if (scope !== 'chat') composerSafeArea.dispose();
      else if (type === 'docked') composerSafeArea.dock(bottomSafeArea);
      else composerSafeArea.dismiss(bottomSafeArea);
    }
    if (scope === 'none' || transition.curve.kind === 'stationary' || reducedMotion.matches || finishesAt <= now) {
      cancel();
      writeComposerSafeArea();
      setKeyboardViewport(unoccludedHeight, height, keyboardTop);
      setProgress(progress);
      composerSafeArea.settle();
      releaseViewportWhenRestored();
      return;
    }
    if (scope === 'chat') {
      let completed = false;
      function onComplete() {
        const final = active?.scope === 'chat' ? active.transition : transition;
        completed = true;
        active = undefined;
        writeComposerSafeArea();
        setProgress(progress);
        setKeyboardViewport(unoccludedHeight, final.height, final.keyboardTop);
        composerSafeArea.settle();
        releaseViewportWhenRestored();
      }
      if (prepared) return prepared.confirm(now, onComplete);
      // 先记录呈现位置，再取消旧动画，保证快速反转不会跳到上一次终点。
      const motion = prepareIosChatKeyboardMotion(shell);
      // iPad 的首帧里写根样式会触发整棵会话树重排。首次停靠先只提交合成位移，
      // 等动画结束再把高度和安全区交给布局；中途反转仍按当前呈现位置接管。
      const translate = !active && type === 'docked' && current === unoccludedHeight && motion.canTranslate;
      cancel();
      const controls = motion.play({
        ...translate
          ? { type: 'translate' as const, startsAt: now }
          : { type: 'measure' as const, composerInset: type === 'dismissed' ? bottomSafeArea : 0 },
        currentHeight: current, targetHeight: height, windowHeight: unoccludedHeight,
        windowInset: bottomSafeArea, finishesAt, curve: transition.curve,
        onComplete,
      });
      // 无位移或测量时已过截止点，play 会同步完成。不要再把已释放的布局记为进行中。
      if (!completed) active = { ...controls, transition, scope, finishesAt };
      return;
    }
    // 反向收起时从当前呈现高度起步，不能先跳到前一段动画的终点。
    cancel();
    writeComposerSafeArea();
    setKeyboardViewport(unoccludedHeight, height, keyboardTop);
    setProgress(progress);
    if (Math.abs(current - height) <= 0.5 && currentProgress === progress) {
      composerSafeArea.settle();
      releaseViewportWhenRestored();
      return;
    }
    const animation = shell.animate(
      [
        { [IOS_KEYBOARD_HEIGHT]: `${current}px`, [IOS_KEYBOARD_PROGRESS]: String(currentProgress) },
        { [IOS_KEYBOARD_HEIGHT]: `${height}px`, [IOS_KEYBOARD_PROGRESS]: String(progress) },
      ],
      { duration: durationMs, fill: 'both', easing: 'cubic-bezier(0.25, 0.8, 0.25, 1)' },
    );
    const currentMotion = {
      cancel: () => animation.cancel(),
      finish() {
        if (active !== currentMotion) return;
        cancel();
        composerSafeArea.settle();
        releaseViewportWhenRestored();
      },
      transition,
      scope,
      finishesAt,
    };
    active = currentMotion;
    animation.onfinish = currentMotion.finish;
  });
  const onMotionPreferenceChange = () => {
    prepared?.discard();
    if (!reducedMotion.matches || !active) return;
    active.finish();
  };
  reducedMotion.addEventListener('change', onMotionPreferenceChange);
  return () => {
    reentry?.dispose();
    rootPan.dispose();
    unsubscribe();
    unobserveHostHeight();
    reducedMotion.removeEventListener('change', onMotionPreferenceChange);
    cancel();
    composerSafeArea.dispose();
    clearKeyboardViewport();
    clearLayout();
    root.removeAttribute(IOS_DOCKED_KEYBOARD_HOST_ATTRIBUTE);
  };
}
