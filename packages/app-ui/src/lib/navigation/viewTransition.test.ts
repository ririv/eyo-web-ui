// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  viewEnter,
  viewLeave,
  viewPageEnter,
  viewPageLeave,
  revealPageBackdrop,
  shellPageTransition,
  motionDurationMs,
} from './viewTransition';
import { SPLIT_LAYOUT_MIN_WIDTH } from '../viewport/layoutMode';
import { appView } from '../stores/appState.svelte';

/**
 * 用视口宽度驱动 matchMedia，让测试按「多宽的屏幕」来表达，而不是直接摆布
 * 媒体查询的真假——后者容易和实际断点脱节。
 */
function setViewportWidth(width: number) {
  vi.stubGlobal('matchMedia', (query: string) => {
    const min = /min-width:\s*(\d+)px/.exec(query);
    const matches = query.includes('prefers-reduced-motion')
      ? false
      : min
        ? width >= Number(min[1])
        : false;
    return { matches } as MediaQueryList;
  });
}

const MOBILE_WIDTH = SPLIT_LAYOUT_MIN_WIDTH - 1;
const DESKTOP_WIDTH = SPLIT_LAYOUT_MIN_WIDTH;

const node = () => document.createElement('div');

/** 取转场中点的样式，此时位移和透明度都处在变化中，最能体现设计意图。 */
function cssAtMidpoint(config: ReturnType<typeof viewEnter>): string {
  return config.css?.(0.5, 0.5) ?? '';
}

function translatePercent(css: string): number | null {
  const match = /translate3d\((-?[\d.]+)%/.exec(css);
  return match ? Number(match[1]) : null;
}

function zIndex(css: string): number | null {
  const match = /z-index:\s*(\d+)/.exec(css);
  return match ? Number(match[1]) : null;
}

function clippedRightPercent(css: string): number | null {
  const match = /clip-path: inset\(0 ([\d.]+)% 0 0\)/.exec(css);
  return match ? Number(match[1]) : null;
}

beforeEach(() => {
  setViewportWidth(MOBILE_WIDTH);
});

describe('移动端的方向性转场', () => {
  it.each(['forward', 'backward'] as const)('共用背景：%s 时后页的可见边缘始终贴着前页', (direction) => {
    const params = { direction, layout: 'stacked' as const };
    const enter = viewPageEnter(node(), params);
    const leave = viewPageLeave(node(), params);
    for (const progress of [0.2, 0.5, 0.8]) {
      const incoming = enter.css!(progress, 1 - progress);
      const outgoing = leave.css!(1 - progress, progress);
      const [front, back] = direction === 'forward' ? [incoming, outgoing] : [outgoing, incoming];
      expect(front).not.toContain('clip-path');
      expect(clippedRightPercent(back)).not.toBeNull();
      expect(100 + translatePercent(back)! - clippedRightPercent(back)!)
        .toBeCloseTo(translatePercent(front)!);
    }
  });

  it.each(['设置', '插件'] as const)('从聊天打开一级%s再返回时，裁掉前景下方的正文', (page) => {
    appView.switchToChat(true);
    try {
      if (page === '设置') appView.switchToSettings();
      else appView.switchToPlugins('mcp');
      const params = () => ({
        direction: appView.navDirection,
        animation: appView.navigationAnimation,
        layout: 'stacked' as const,
      });
      expect(appView.navDirection).toBe('forward');
      expect(clippedRightPercent(cssAtMidpoint(viewPageLeave(node(), params())))).toBe(35);
      expect(clippedRightPercent(cssAtMidpoint(viewPageEnter(node(), params())))).toBeNull();
      appView.navigateUp();
      expect(appView.navDirection).toBe('backward');
      expect(clippedRightPercent(cssAtMidpoint(viewPageEnter(node(), params())))).toBe(35);
      expect(clippedRightPercent(cssAtMidpoint(viewPageLeave(node(), params())))).toBeNull();
    } finally {
      appView.switchToChat(true);
    }
  });

  it.each(['forward', 'backward', 'none'] as const)(
    '浏览器已提供 %s 转场时不产生第二套 CSS 动画',
    (direction) => {
      expect(viewEnter(node(), { direction, animation: 'browser' })).toEqual({
        duration: 0,
      });
      expect(viewLeave(node(), { direction, animation: 'browser' })).toEqual({
        duration: 0,
      });
    },
  );

  it('应用负责导航时仍播放原有动画', () => {
    expect(viewEnter(node(), { direction: 'backward', animation: 'app' }).duration).toBeGreaterThan(
      0,
    );
  });

  it('前进时新页从右侧推入并压在旧页之上', () => {
    const enter = cssAtMidpoint(viewEnter(node(), { direction: 'forward' }));
    const leave = cssAtMidpoint(viewLeave(node(), { direction: 'forward' }));

    expect(translatePercent(enter)).toBeGreaterThan(0);
    expect(translatePercent(leave)).toBeLessThan(0);
    // 盖上来的一侧必须在上，否则「推进」会看成「被揭开」。
    expect(zIndex(enter)).toBeGreaterThan(zIndex(leave)!);
  });

  it('后退时旧页向右滑走，露出下面的上一页', () => {
    const enter = cssAtMidpoint(viewEnter(node(), { direction: 'backward' }));
    const leave = cssAtMidpoint(viewLeave(node(), { direction: 'backward' }));

    expect(translatePercent(leave)).toBeGreaterThan(0);
    expect(translatePercent(enter)).toBeLessThan(0);
    expect(zIndex(leave)).toBeGreaterThan(zIndex(enter)!);
  });

  it('前进与后退互为镜像', () => {
    const forwardEnter = translatePercent(
      cssAtMidpoint(viewEnter(node(), { direction: 'forward' })),
    );
    const backwardLeave = translatePercent(
      cssAtMidpoint(viewLeave(node(), { direction: 'backward' })),
    );

    expect(forwardEnter).toBe(backwardLeave);
  });

  it('离场页脱离文档流，避免和入场页在 flex 行里并排挤扁', () => {
    const leave = cssAtMidpoint(viewLeave(node(), { direction: 'forward' }));
    expect(leave).toContain('position: absolute');
  });

  it('detach 为 false 时不改写定位，交给调用方自己管', () => {
    const leave = cssAtMidpoint(viewLeave(node(), { direction: 'forward', detach: false }));
    expect(leave).not.toContain('position:');
  });
});

describe('桌面端退化为淡入', () => {
  beforeEach(() => {
    setViewportWidth(DESKTOP_WIDTH);
  });

  it('不产生任何横向位移', () => {
    const enter = cssAtMidpoint(viewEnter(node(), { direction: 'forward' }));
    const leave = cssAtMidpoint(viewLeave(node(), { direction: 'forward' }));

    expect(enter).not.toContain('translate3d');
    expect(leave).not.toContain('translate3d');
    expect(enter).toContain('opacity');
  });

  it('stacked 显式传入时覆盖断点判断，供用别的断点的浮层使用', () => {
    const enter = cssAtMidpoint(viewEnter(node(), { direction: 'forward', stacked: true }));
    expect(translatePercent(enter)).toBeGreaterThan(0);
  });
});

describe('同深度切换', () => {
  it('没有前进后退语义时只淡入，不假装有方向', () => {
    const enter = cssAtMidpoint(viewEnter(node(), { direction: 'none' }));
    expect(enter).not.toContain('translate3d');
  });
});

describe('共享页面转场', () => {
  it.each(['forward', 'backward'] as const)('一级页 %s 时只显露固定背景，并与前景边缘同步', (direction) => {
    const params = { direction, layout: 'stacked' as const };
    const foreground = direction === 'forward' ? viewPageEnter(node(), params) : viewPageLeave(node(), params);
    const backdrop = revealPageBackdrop(node(), params);
    expect(backdrop.duration).toBe(foreground.duration);
    expect(backdrop.easing).toBe(foreground.easing);
    for (const t of [0, 0.25, 0.5, 0.75, 1]) {
      const edge = translatePercent(foreground.css!(t, 1 - t));
      expect(backdrop.css?.(t, 1 - t)).toBe(`clip-path: inset(0 0 0 ${edge}%);`);
    }
  });

  it('宽屏、同级切换和浏览器接手导航时不额外播放背景动画', () => {
    expect(revealPageBackdrop(node(), { direction: 'forward', layout: 'split' }).duration).toBe(0);
    expect(revealPageBackdrop(node(), { direction: 'none', layout: 'stacked' }).duration).toBe(0);
    expect(revealPageBackdrop(node(), { direction: 'forward', animation: 'browser', layout: 'stacked' }).duration).toBe(0);
  });

  it.each(['forward', 'backward'] as const)('栈式布局 %s 时使用带裁切的进出场', (direction) => {
    for (const [page, base] of [
      [viewPageEnter, viewEnter],
      [viewPageLeave, viewLeave],
    ] as const) {
      const actual = page(node(), { direction, layout: 'stacked' });
      const expected = base(node(), { direction, stacked: true, clipOverlap: true });
      expect(actual.duration).toBe(expected.duration);
      expect(actual.easing).toBe(expected.easing);
      for (const t of [0, 0.5, 1]) expect(actual.css?.(t, 1 - t)).toBe(expected.css?.(t, 1 - t));
    }
  });

  it.each(['forward', 'backward'] as const)(
    '并排布局 %s 时只在原位淡入，不淡到空白',
    (direction) => {
      const enter = viewPageEnter(node(), { direction, layout: 'split' });
      expect(enter.duration).toBe(140);
      expect(enter.css?.(0, 1)).toBe('opacity: 0.65;');
      expect(enter.css?.(1, 0)).toBe('opacity: 1;');
      expect(cssAtMidpoint(enter)).not.toContain('transform');
      expect(viewPageLeave(node(), { direction, layout: 'split' }).duration).toBe(0);
    },
  );

  it('浏览器已转场或同深度切换时不额外播放', () => {
    expect(
      viewPageEnter(node(), {
        direction: 'forward',
        animation: 'browser',
        layout: 'stacked',
      }).duration,
    ).toBe(0);
    expect(viewPageEnter(node(), { direction: 'none', layout: 'split' }).duration).toBe(0);
    expect(viewPageLeave(node(), { direction: 'none', layout: 'stacked' }).duration).toBe(0);
    expect(
      viewPageLeave(node(), {
        direction: 'backward',
        animation: 'browser',
        layout: 'stacked',
      }).duration,
    ).toBe(0);
  });
});

describe('尊重系统的减少动效偏好', () => {
  it('开启后时长归零', () => {
    vi.stubGlobal('matchMedia', (query: string) => ({
      matches: query.includes('prefers-reduced-motion'),
    }));

    expect(viewEnter(node(), { direction: 'forward' }).duration).toBe(0);
    expect(viewPageEnter(node(), { direction: 'forward', layout: 'stacked' }).duration).toBe(0);
    expect(viewPageEnter(node(), { direction: 'forward', layout: 'split' }).duration).toBe(0);
    expect(viewPageLeave(node(), { direction: 'backward', layout: 'stacked' }).duration).toBe(0);
    expect(revealPageBackdrop(node(), { direction: 'forward', layout: 'stacked' }).duration).toBe(0);
    expect(viewPageEnter(node(), {
      direction: 'forward', layout: 'stacked', durationMs: 240,
    }).duration).toBe(0);
  });
});

it.each(['forward', 'backward'] as const)('整页 %s 转场的三层共用预读时长，不在开场刷新样式', (direction) => {
  const computed = vi.spyOn(window, 'getComputedStyle');
  try {
    const params = { direction, layout: 'stacked', durationMs: 236 } as const;
    const configs = [viewPageEnter, viewPageLeave, revealPageBackdrop].map((transition) => transition(node(), params));
    expect(computed).not.toHaveBeenCalled();
    for (const config of configs) {
      expect(config.duration).toBe(236);
      expect(config.delay ?? 0).toBe(0);
    }
    expect(configs[1].css?.(1, 0)).toContain('position: absolute');
  } finally {
    computed.mockRestore();
  }
});

it.each([
  ['forward', 'enter', 'enter-front'],
  ['forward', 'leave', 'leave-back'],
  ['backward', 'enter', 'enter-back'],
  ['backward', 'leave', 'leave-front'],
] as const)('整页 %s %s 的固定层样式不进入关键帧', (direction, role, layer) => {
  const target = node();
  const config = shellPageTransition(target, { direction, layout: 'stacked', durationMs: 240 }, role);
  expect(target.getAttribute('data-shell-motion-layer')).toBe(layer);
  const midpoint = cssAtMidpoint(config);
  expect(midpoint).toContain('transform:');
  expect(midpoint).not.toMatch(/position:|inset:|z-index:|box-shadow:/);
  if (layer.endsWith('front')) {
    expect(midpoint).not.toMatch(/opacity:|clip-path:/);
  } else {
    expect(midpoint).toContain('opacity:');
    expect(midpoint).toContain('clip-path:');
  }
});

it('系统接管整页转场时不添加层样式', () => {
  const target = node();
  expect(shellPageTransition(target, {
    direction: 'forward', layout: 'stacked', animation: 'browser', durationMs: 240,
  }, 'enter').duration).toBe(0);
  expect(target.hasAttribute('data-shell-motion-layer')).toBe(false);
});

describe('动效时长取自 CSS 变量', () => {
  it('读得到就用变量值，让节奏只有 app.css 一个出处', () => {
    const root = document.createElement('div');
    root.style.setProperty('--motion-slow', '500ms');
    document.body.append(root);

    expect(motionDurationMs('--motion-slow', 240, root)).toBe(500);
  });

  it('读不到时回落到兜底值', () => {
    expect(motionDurationMs('--motion-missing', 240, document.createElement('div'))).toBe(240);
  });
});
