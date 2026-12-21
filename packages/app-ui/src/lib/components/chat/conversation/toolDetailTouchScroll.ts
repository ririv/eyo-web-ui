import { hasNestedScroll, scrollNestedBy } from '@ririv/agent-ui';

type Point = { x: number; y: number; at: number };
type DetailTouchMode = 'normal' | 'isolated';
type Chain = {
  /** 工具详情框；为空时整次手势按嵌套区规则推进正文和长思考。 */
  detail: HTMLElement | null;
  body: HTMLElement;
  nestedSelector: string | null;
  deceleration: number;
  mode: DetailTouchMode;
  owner: 'detail' | 'body';
  fraction: number;
};
type State =
  | { type: 'idle' }
  | { type: 'pending'; chain: Chain; finger: number; origin: Point }
  | { type: 'dragging'; chain: Chain; finger: number; last: Point; samples: Point[] }
  | { type: 'coasting'; chain: Chain; frame: number };

const DRAG_SLOP_PX = 8;
const VELOCITY_WINDOW_MS = 90;
const DECELERATION_MS = 170;
const MIN_VELOCITY = 0.07;
const MAX_VELOCITY = 3;
// 接管整页滚动时按 WebKit 默认减速率 0.998/ms 衰减（时间常数约 500ms），与原生惯性距离接近。
// https://developer.apple.com/documentation/uikit/uiscrollview/decelerationrate-swift.struct/normal
const PAGE_DECELERATION_MS = 500;
const ISOLATED_DETAIL_ATTRIBUTE = 'data-tool-detail-touch-isolated';
const ISOLATED_BODY_ATTRIBUTE = 'data-tool-detail-touch-body-isolated';

function scrollLimit(element: HTMLElement) {
  return Math.max(0, element.scrollHeight - element.clientHeight);
}

function clamp(value: number, max: number) {
  return Math.min(max, Math.max(0, value));
}

function releaseVelocity(samples: Point[], releasedAt: number) {
  const recent = samples.filter((sample) => releasedAt - sample.at <= VELOCITY_WINDOW_MS);
  const first = recent[0];
  const last = recent.at(-1);
  if (!first || !last || first.at === last.at) return 0;
  const speed = (first.y - last.y) / (last.at - first.at);
  return Math.max(-MAX_VELOCITY, Math.min(MAX_VELOCITY, speed));
}

/** Keeps one velocity across the tool detail, pinned areas and conversation. */
export function createToolDetailTouchScroll({
  onBodyHandoff,
  onBodyRelease,
}: {
  onBodyHandoff: () => void;
  onBodyRelease: () => void;
}) {
  let state: State = { type: 'idle' };

  function stop(reason: 'cancel' | 'release' = 'cancel') {
    const previous = state;
    state = { type: 'idle' };
    if (previous.type === 'coasting') cancelAnimationFrame(previous.frame);
    if (previous.type !== 'idle' && previous.chain.mode === 'isolated') {
      previous.chain.detail?.removeAttribute(ISOLATED_DETAIL_ATTRIBUTE);
      previous.chain.body.removeAttribute(ISOLATED_BODY_ATTRIBUTE);
    }
    if (reason === 'release' && previous.type !== 'idle' && previous.chain.owner === 'body') {
      onBodyRelease();
    }
  }

  function move(chain: Chain, distance: number) {
    if (chain.detail ? !chain.body.contains(chain.detail) : !chain.body.isConnected) {
      stop();
      return false;
    }
    const accumulated = distance + chain.fraction;
    let delta = Math.trunc(accumulated);
    chain.fraction = accumulated - delta;
    if (delta === 0) return true;
    if (chain.owner === 'detail' && chain.detail) {
      const limit = scrollLimit(chain.detail);
      const start = clamp(chain.detail.scrollTop, limit);
      const end = clamp(start + delta, limit);
      if (end !== start) chain.detail.scrollTop = end;
      delta -= end - start;
      if (delta === 0) return true;
    }

    if (chain.nestedSelector) {
      // 只在整条路径已走不动时停止；不要把两层 scrollTop 的像素取整当成惯性结束。
      const moved = scrollNestedBy(chain.body, chain.nestedSelector, delta);
      if (Math.sign(moved) !== Math.sign(delta)) return false;
    } else {
      const limit = scrollLimit(chain.body);
      const start = clamp(chain.body.scrollTop, limit);
      const end = clamp(start + delta, limit);
      if (end === start) return false;
      chain.body.scrollTop = end;
      if (Math.sign(clamp(chain.body.scrollTop, limit) - start) !== Math.sign(delta)) return false;
    }
    // 只把真正消费了位移的正文记为所有者；此后同一次手势不能再回到内框。
    // https://searchfox.org/firefox-main/source/gfx/layers/apz/src/AsyncPanZoomController.cpp
    if (chain.owner === 'detail') {
      chain.owner = 'body';
      onBodyHandoff();
    }
    return true;
  }

  /**
   * 手势从工具详情框开始时先滚框再接力正文；有长思考等嵌套区时，
   * 整次手势和惯性都按嵌套区规则推进，正文滚到停靠处后才把位移交给嵌套区。
   */
  function start(
    event: TouchEvent,
    body: HTMLElement | undefined,
    mode: DetailTouchMode,
    nestedSelector?: string,
  ) {
    stop();
    if (!body || event.touches.length !== 1 || !(event.target instanceof Element)) return;
    const found = event.target.closest<HTMLElement>('[data-tool-detail-scroll="overflow"]');
    const detail = found && body.contains(found) && scrollLimit(found) > 1 ? found : null;
    // 原生惯性可跨越多屏，松手后无法再接管，不能按起点到标题的距离筛选。
    const nested = nestedSelector && hasNestedScroll(body, nestedSelector) ? nestedSelector : null;
    if (!detail && !nested) return;
    const finger = event.touches[0];
    if (mode === 'isolated') {
      detail?.setAttribute(ISOLATED_DETAIL_ATTRIBUTE, '');
      body.setAttribute(ISOLATED_BODY_ATTRIBUTE, '');
    }
    state = {
      type: 'pending',
      chain: {
        detail,
        body,
        nestedSelector: nested,
        deceleration: detail ? DECELERATION_MS : PAGE_DECELERATION_MS,
        mode,
        owner: 'detail',
        fraction: 0,
      },
      finger: finger.identifier,
      origin: { x: finger.clientX, y: finger.clientY, at: event.timeStamp },
    };
  }

  function drag(event: TouchEvent): boolean {
    if (state.type === 'idle' || state.type === 'coasting') return false;
    const current = state;
    const finger = event.touches[0];
    if (event.touches.length !== 1 || finger.identifier !== current.finger) {
      stop();
      return true;
    }
    const point = { x: finger.clientX, y: finger.clientY, at: event.timeStamp };
    // 嵌套手势没有 touch-action 兜底：纵向移动要在原生滚动开始前取消，横向手势和捏合不受影响。
    if (
      current.chain.nestedSelector &&
      event.cancelable &&
      (current.type === 'dragging' ||
        Math.abs(current.origin.y - point.y) >= Math.abs(point.x - current.origin.x))
    )
      event.preventDefault();
    if (current.type === 'pending') {
      const dy = current.origin.y - point.y;
      // 不因第一帧略偏横向就锁死整次手势；只扣掉固定触摸阈值。
      if (Math.abs(dy) < DRAG_SLOP_PX || Math.abs(dy) < Math.abs(point.x - current.origin.x)) {
        return true;
      }
      state = { type: 'dragging', chain: current.chain, finger: current.finger,
        last: point, samples: [current.origin, point] };
      move(current.chain, dy - Math.sign(dy) * DRAG_SLOP_PX);
      return true;
    }
    const delta = current.last.y - point.y;
    if (delta !== 0) {
      const prior = current.samples.at(-2);
      // 反向后重新估算速度，松手时不沿之前的方向冲回去。
      current.samples = prior && Math.sign(prior.y - current.last.y) !== Math.sign(delta)
        ? [current.last, point]
        : [...current.samples.filter((sample) => point.at - sample.at <= VELOCITY_WINDOW_MS), point];
      current.last = point;
      move(current.chain, delta);
    }
    return true;
  }

  function end(event: TouchEvent, reducedMotion: boolean) {
    const current = state;
    if (current.type !== 'pending' && current.type !== 'dragging') return;
    if (event.type === 'touchcancel' || event.touches.length !== 0) {
      stop();
      return;
    }
    const speed = current.type === 'dragging' && !reducedMotion
      ? releaseVelocity(current.samples, event.timeStamp)
      : 0;
    if (Math.abs(speed) < MIN_VELOCITY) {
      stop('release');
      return;
    }
    let previous = performance.now();
    let velocity = speed;
    const frame = (now: number) => {
      if (state.type !== 'coasting' || state.chain !== current.chain) return;
      const elapsed = Math.max(0, now - previous);
      previous = now;
      const decay = Math.exp(-elapsed / current.chain.deceleration);
      const distance = velocity * current.chain.deceleration * (1 - decay);
      velocity *= decay;
      if (!move(current.chain, distance) || Math.abs(velocity) < MIN_VELOCITY) {
        stop('release');
        return;
      }
      state = { type: 'coasting', chain: current.chain, frame: requestAnimationFrame(frame) };
    };
    state = { type: 'coasting', chain: current.chain, frame: requestAnimationFrame(frame) };
  }

  return {
    start,
    drag,
    end,
    stop,
    get ownsBody() { return state.type !== 'idle' && state.chain.owner === 'body'; },
  };
}
