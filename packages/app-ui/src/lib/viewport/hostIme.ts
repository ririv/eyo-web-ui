import { setViewportGeometrySource } from './visualViewport';
import { imeTimeline, timelineInset, type ImeCurve, type ImeTiming } from './androidImeTimeline';

const APP_HOST_SAFE_BOTTOM_VAR = '--app-host-safe-bottom';
const APP_HOST_GESTURE_LEFT_VAR = '--app-host-gesture-left';

export type HostImeAnimationDetail = {
  // adjustNothing 宿主的完整布局高度，不是已经扣除键盘的 visualViewport 高度（css px）。
  viewportHeight: number;
  // 键盘与导航栏都从同一宿主底边计量（css px），不能把两者相加。
  bottom: number;
  safeBottom: number;
  // 只用于从左边缘起手的控件，不能作为整个 WebView 的留白。
  gestureLeft: number;
  progress: number;
  running: boolean;
};

export type HostImeTransition = ImeCurve & { gestureLeft: number };
type HostGeometry = { type: 'unavailable' } | { type: 'available'; frame: HostImeAnimationDetail; timing: ImeTiming };
// Playback 只管理网页采样。idle 表示没有待执行的 rAF，不代表宿主已经确认终点：
// 曲线先播完时 latest 仍保持 running，直到收到静止帧才把平移交还给布局。
type Playback =
  | { type: 'idle' }
  | { type: 'playing'; frame: number }
  | { type: 'finishing'; frame: number; end: HostImeAnimationDetail };
let playback: Playback = { type: 'idle' };

function stopPlayback() {
  if (playback.type !== 'idle') cancelAnimationFrame(playback.frame);
  playback = { type: 'idle' };
}

let latest: HostGeometry = { type: 'unavailable' };
let geometryOwner: 'web' | 'nativeFloating' = 'web';
let layoutScope: 'shell' | 'sidebar' = 'shell';

export function isHostImeAnimating() {
  return geometryOwner === 'web' && latest.type === 'available' && latest.frame.running;
}

function readLayoutScope() {
  const active = document.activeElement;
  if (active?.matches('[data-ime-scope="sidebar"]')) return 'sidebar';
  const hasEditor = active instanceof HTMLElement && (
    active.isContentEditable ||
    active.matches('textarea, input:is(:not([type]), [type=text], [type=search], [type=password], [type=email], [type=url], [type=tel], [type=number])')
  );
  // 只有另一个编辑器能接手；关闭动画开始时，宿主可能在进度帧之前先报无遮挡。
  return hasEditor ? 'shell' : layoutScope;
}

export function installHostImeFocusTracking() {
  function focusChanged() {
    if (geometryOwner !== 'web' || latest.type !== 'available') return;
    if (readLayoutScope() !== layoutScope) writeGeometry();
  }
  document.addEventListener('focusin', focusChanged);
  return () => document.removeEventListener('focusin', focusChanged);
}

export function setViewportGeometryOwner(owner: 'web' | 'nativeFloating') {
  geometryOwner = owner;
  if (owner === 'nativeFloating') layoutScope = 'shell';
  writeGeometry();
}

function writeGeometry() {
  const root = document.documentElement;
  const frame = geometryOwner === 'web' && latest.type === 'available' ? latest.frame : null;
  function writeInset(name: string, inset: number) {
    const value = `${inset}px`;
    if (root.style.getPropertyValue(name) !== value) root.style.setProperty(name, value);
  }
  writeInset(APP_HOST_SAFE_BOTTOM_VAR, frame ? frame.safeBottom : 0);
  writeInset(APP_HOST_GESTURE_LEFT_VAR, frame ? frame.gestureLeft : 0);
  if (geometryOwner === 'nativeFloating') {
    setViewportGeometrySource({ type: 'nativeFloating' });
  } else if (latest.type === 'available') {
    const { viewportHeight, bottom, safeBottom, running } = latest.frame;
    const keyboardInset = Math.max(0, bottom - safeBottom);
    layoutScope = readLayoutScope();
    setViewportGeometrySource({
      type: 'host',
      height: Math.max(0, viewportHeight - keyboardInset),
      layout: layoutScope === 'sidebar' && keyboardInset > 0
        ? { type: 'sidebar', shellHeight: viewportHeight }
        : layoutScope === 'shell' && running
          ? { type: 'shell-motion', viewportHeight, timing: latest.timing } : { type: 'shell' },
    });
  } else {
    setViewportGeometrySource({ type: 'browser' });
  }
}

function validateGeometry(detail: Pick<HostImeAnimationDetail, 'bottom' | 'safeBottom' | 'gestureLeft' | 'viewportHeight'>) {
  if (
    !Number.isFinite(detail.viewportHeight) ||
    detail.viewportHeight <= 0 ||
    !Number.isFinite(detail.bottom) ||
    detail.bottom < 0 ||
    !Number.isFinite(detail.safeBottom) ||
    detail.safeBottom < 0 ||
    !Number.isFinite(detail.gestureLeft) ||
    detail.gestureLeft < 0
  ) {
    throw new Error('宿主 IME 视口几何无效');
  }
}

function commitMeasurement(detail: HostImeAnimationDetail) {
  stopPlayback();
  latest = { type: 'available', frame: detail, timing: { type: 'measured' } };
  writeGeometry();
}

function sameWindow(detail: HostImeTransition | HostImeAnimationDetail) {
  return latest.type === 'available' && latest.frame.viewportHeight === detail.viewportHeight &&
    latest.frame.safeBottom === detail.safeBottom && latest.frame.gestureLeft === detail.gestureLeft;
}

export function applyHostImeAnimation(detail: HostImeAnimationDetail) {
  validateGeometry(detail);
  // 实机快速返回会先收到弹出的终点，随后才收到收起通知。终点确认和动画播放
  // 是两个条件：同一目标尚在播放时只记确认，反向可以直接接手；实测纠偏则立即生效。
  if (!detail.running && playback.type !== 'idle' && sameWindow(detail) && latest.type === 'available' &&
      latest.timing.type === 'timed' && latest.timing.insets.at(-1) === Math.max(0, detail.bottom - detail.safeBottom)) {
    playback = { type: 'finishing', frame: playback.frame, end: detail };
    return;
  }
  commitMeasurement(detail);
}

/** 聊天元素由浏览器直接播放。菜单、侧栏和阅读中断仍能从同一时间轴取当前可用高度。 */
export function startHostImeTransition(detail: HostImeTransition) {
  validateGeometry(detail);
  // 先用旧时间轴算出交接位置，再取消旧采样（包括提前到达的终点确认）。
  // 换窗口后坐标不同，不能把上一个窗口的位移带入新曲线。
  const timing = imeTimeline(detail, latest.type === 'available' && sameWindow(detail)
    ? latest.timing : { type: 'measured' });
  stopPlayback();
  const { viewportHeight, gestureLeft, safeBottom } = detail;
  function sample(now: number) {
    const progress = Math.min(1, Math.max(0, (now - timing.startTime) / timing.duration));
    if (progress === 1 && playback.type === 'finishing') return commitMeasurement(playback.end);
    const bottom = safeBottom + timelineInset(timing.insets, progress);
    const frame = { viewportHeight, gestureLeft, safeBottom, bottom, running: true, progress };
    latest = { type: 'available', frame, timing };
    // 停在最后一个样本，直到宿主发来真实终点；不能在网页计时结束时抢先提交布局。
    if (progress < 1) {
      const frameId = requestAnimationFrame(sample);
      playback = playback.type === 'finishing'
        ? { ...playback, frame: frameId }
        : { type: 'playing', frame: frameId };
    } else playback = { type: 'idle' };
    writeGeometry();
  }
  sample(performance.now());
}

/** 仅在明确退出模拟宿主时解除几何所有权，不因迟到的浏览器事件隐式切换。 */
export function clearMockHostImeGeometry() {
  stopPlayback();
  latest = { type: 'unavailable' };
  layoutScope = 'shell';
  writeGeometry();
}
