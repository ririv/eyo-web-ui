import { describe, expect, it } from 'vitest';
import {
  isInReturnDropZone,
  estimateReturnFlingVelocity,
  projectReturnFling,
  returnCornerRect,
  returnDockRect,
  returnWindowRect,
  resolveReturnDropTarget,
} from './agentViewportReturnDrag';
import { NO_SAFE_AREA } from '$lib/viewport/safeArea';

/** iPhone 竖屏常见安全区：顶部刘海与底部横条。 */
const PHONE_SAFE_AREA = { top: 47, right: 0, bottom: 34, left: 0 };

const box = { top: 100, left: 0, width: 400, height: 1000 };

describe('agentViewportReturnDrag', () => {
  it('只有窗口下半区是放置区', () => {
    expect(isInReturnDropZone({ x: 200, y: 590 }, box)).toBe(false);
    expect(isInReturnDropZone({ x: 200, y: 610 }, box)).toBe(true);
    expect(isInReturnDropZone({ x: 420, y: 900 }, box)).toBe(false);
  });

  it('停靠卡片贴底居中，宽高受上限约束', () => {
    expect(
      returnDockRect({ width: 400, height: 800, safeArea: NO_SAFE_AREA }, 'currentTurn'),
    ).toEqual({
      left: 12,
      top: 430,
      width: 376,
      height: 360,
    });
    expect(
      returnDockRect({ width: 1200, height: 1400, safeArea: NO_SAFE_AREA }, 'currentTurn'),
    ).toEqual({
      left: 216,
      top: 910,
      width: 768,
      height: 480,
    });
  });

  it('底部栏估算只占输入框高度', () => {
    expect(returnDockRect({ width: 400, height: 800, safeArea: NO_SAFE_AREA }, 'composer')).toEqual(
      {
        left: 12,
        top: 694,
        width: 376,
        height: 96,
      },
    );
  });

  it('视口尺寸未变时使用卡片实测位置，变化后回退估算', () => {
    const box = { left: 20, top: 300, width: 360, height: 490 };
    const recorded = { box, viewport: { width: 400, height: 800 } };
    expect(
      returnDockRect({ width: 400, height: 800, safeArea: NO_SAFE_AREA }, 'currentTurn', recorded),
    ).toBe(box);
    expect(
      returnDockRect({ width: 500, height: 800, safeArea: NO_SAFE_AREA }, 'currentTurn', recorded)
        .width,
    ).toBe(476);
  });

  it('底部两角优先于下半区，下半区靠底落成底部栏，上半区（含顶部两角）不放置', () => {
    const viewport = { width: 400, height: 800 };
    expect(resolveReturnDropTarget({ x: 20, y: 790 }, viewport)).toEqual({
      type: 'corner',
      corner: 'bottom-left',
    });
    expect(resolveReturnDropTarget({ x: 390, y: 10 }, viewport)).toBeNull();
    expect(resolveReturnDropTarget({ x: 200, y: 500 }, viewport)).toEqual({
      type: 'dock',
      panel: 'currentTurn',
    });
    expect(resolveReturnDropTarget({ x: 200, y: 700 }, viewport)).toEqual({
      type: 'dock',
      panel: 'composer',
    });
    expect(resolveReturnDropTarget({ x: 20, y: 300 }, viewport)).toBeNull();
  });

  it('角落图标与紧凑控件贴边位置一致', () => {
    expect(
      returnCornerRect('bottom-right', { width: 400, height: 800, safeArea: NO_SAFE_AREA }),
    ).toEqual({
      left: 344,
      top: 744,
      width: 48,
      height: 48,
    });
  });

  it('落点预告避开手机安全区，与真实界面的位置一致', () => {
    const phone = { width: 390, height: 844, safeArea: PHONE_SAFE_AREA };
    expect(returnWindowRect(phone)).toEqual({ left: 0, top: 47, width: 390, height: 763 });
    expect(returnDockRect(phone, 'composer')).toEqual({
      left: 12,
      top: 844 - 34 - 96,
      width: 366,
      height: 96,
    });
    expect(returnCornerRect('bottom-right', phone)).toEqual({
      left: 390 - 8 - 48,
      top: 844 - 34 - 8 - 48,
      width: 48,
      height: 48,
    });
  });

  it('甩动按近期轨迹估速并投射落点，慢速不投射', () => {
    const velocity = estimateReturnFlingVelocity([
      { x: 0, y: 0, time: 0 },
      { x: 100, y: 300, time: 200 },
      { x: 200, y: 400, time: 300 },
    ]);
    expect(velocity).toEqual({ x: 1000, y: 1000 });
    const viewport = { width: 400, height: 800 };
    const projected = projectReturnFling({ x: 200, y: 300 }, { x: 1000, y: 1000 }, viewport);
    expect(projected?.x).toBe(400);
    expect(projected?.y).toBeCloseTo(799);
    expect(projectReturnFling({ x: 200, y: 300 }, { x: 300, y: 0 }, viewport)).toBeNull();
  });
});
