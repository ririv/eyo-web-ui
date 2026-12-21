/**
 * 浮层的返回栈。
 *
 * 上拉菜单、抽屉、对话框在视觉上压在当前页面之上，用户对返回键的预期是
 * 「关掉这一层」，而不是离开当前页面。浏览器并不知道这件事：返回键直接
 * 作用在路由上，浮层留在原地，底下的页面却被换掉了。
 *
 * 做法是给每个打开的浮层在历史里压一条哨兵记录。返回键先消费哨兵，我们
 * 据此关掉最上层浮层；浮层自己关闭（选中项、点遮罩、Esc）时再退掉一条
 * 哨兵，让历史深度和浮层层数始终对齐。
 *
 * 哨兵之间没有区别，只是计数，所以浮层不按开启顺序关闭也不会错位。
 */

/** 哨兵记录在 history.state 上的标记。 */
const OVERLAY_STATE_KEY = 'webUiOverlay';

/** 连续穿越死哨兵的上限，避免历史异常时空转。 */
const MAX_SENTINEL_SKIP = 32;

export type OverlayLayerOptions = {
  /** 关闭这一层。返回键消费掉哨兵后调用。 */
  dismiss: () => void;
};

export type OverlayStack = {
  /** 登记一个已经打开的浮层，返回注销函数（浮层自行关闭时调用）。 */
  register(options: OverlayLayerOptions): () => void;
  /** 关掉最上层浮层，没有浮层时返回 false。供宿主的返回键直接调用。 */
  dismissTop(): boolean;
  /** 当前层数，用于断言与调试。 */
  readonly depth: number;
  destroy(): void;
};

type Layer = {
  dismiss: () => void;
  /** 已经被返回键消费掉的层不再退哨兵，避免重复 back。 */
  settled: boolean;
};

export type OverlayStackHost = Pick<Window, 'addEventListener' | 'removeEventListener'> & {
  history: Pick<History, 'pushState' | 'back' | 'state'>;
};

function isSentinel(state: unknown): boolean {
  return typeof state === 'object' && state !== null && OVERLAY_STATE_KEY in state;
}

export function createOverlayStack(
  host: OverlayStackHost,
  onDepthChange?: (depth: number) => void,
): OverlayStack {
  const layers: Layer[] = [];
  let traversal: 'idle' | 'returning' = 'idle';
  let sentinelCount = 0;
  /** 路由跳转会把哨兵埋进历史，这些记录已经无法干净地退掉。 */
  let skippedSentinels = 0;

  function pushSentinel() {
    host.history.pushState({ [OVERLAY_STATE_KEY]: true }, '');
  }

  function syncSentinels() {
    // back 是异步的。菜单关闭后立即打开另一层时，必须等退栈完成再补哨兵，
    // 否则 pushState 会打断尚未完成的退栈，后续关闭可能退到聊天页之外。
    if (traversal === 'returning') return;
    // 浮层里的设置等操作会先写入新路由。关闭旧浮层时，不能 back 掉刚进入的页面。
    if (sentinelCount > layers.length && !isSentinel(host.history.state)) sentinelCount = 0;
    while (sentinelCount < layers.length) {
      sentinelCount += 1;
      pushSentinel();
    }
    if (sentinelCount > layers.length) {
      traversal = 'returning';
      host.history.back();
    }
  }

  function handlePopState(event: PopStateEvent) {
    if (traversal === 'returning') {
      sentinelCount -= 1;
      traversal = 'idle';
      syncSentinels();
      return;
    }

    const top = layers.pop();
    if (top) {
      onDepthChange?.(layers.length);
      sentinelCount -= 1;
      top.settled = true;
      top.dismiss();
      return;
    }

    // 没有浮层却落在哨兵上：路由跳转时留下的死记录。直接穿过去，
    // 否则用户要连按好几次返回键才能真正离开页面。
    if (isSentinel(event.state) && skippedSentinels < MAX_SENTINEL_SKIP) {
      skippedSentinels += 1;
      host.history.back();
      return;
    }
    skippedSentinels = 0;
  }

  host.addEventListener('popstate', handlePopState as EventListener);

  return {
    register({ dismiss }) {
      const layer: Layer = { dismiss, settled: false };
      layers.push(layer);
      onDepthChange?.(layers.length);
      syncSentinels();

      return () => {
        if (layer.settled) return;
        layer.settled = true;
        const index = layers.indexOf(layer);
        if (index === -1) return;
        layers.splice(index, 1);
        onDepthChange?.(layers.length);
        syncSentinels();
      };
    },
    dismissTop() {
      const top = layers.pop();
      if (!top) return false;
      onDepthChange?.(layers.length);
      top.settled = true;
      top.dismiss();
      // 这一层的哨兵还在历史里，退掉它让历史深度和层数继续对齐。
      syncSentinels();
      return true;
    },
    get depth() {
      return layers.length;
    },
    destroy() {
      host.removeEventListener('popstate', handlePopState as EventListener);
      layers.length = 0;
      onDepthChange?.(0);
    },
  };
}
