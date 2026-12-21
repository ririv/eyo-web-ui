import { describe, expect, it } from 'vitest';
import {
  cardSheetHeight,
  resolveCardDropTarget,
  resolveCardReleaseTarget,
  resolveCardSheetRelease,
  shouldDetachCard,
} from './agentViewportCardDrag';

const viewport = { width: 400, height: 800 };
const still = { x: 0, y: 0 };

describe('resolveCardDropTarget', () => {
  it('上半区放回原位，下半区停靠成半屏，靠底停靠成底部栏', () => {
    expect(resolveCardDropTarget({ x: 200, y: 300 }, viewport)).toEqual({ type: 'cancel' });
    expect(resolveCardDropTarget({ x: 200, y: 500 }, viewport)).toEqual({
      type: 'dock',
      panel: 'currentTurn',
    });
    expect(resolveCardDropTarget({ x: 200, y: 700 }, viewport)).toEqual({
      type: 'dock',
      panel: 'composer',
    });
  });

  it('顶部两角不是最小化落点', () => {
    expect(resolveCardDropTarget({ x: 10, y: 10 }, viewport)).toEqual({ type: 'cancel' });
  });
});

describe('resolveCardReleaseTarget', () => {
  it('不甩动时以松手位置为准', () => {
    expect(resolveCardReleaseTarget({ x: 200, y: 500 }, still, viewport)).toEqual({
      type: 'dock',
      panel: 'currentTurn',
    });
  });

  it('向上甩动时投射到上半区，放回聊天卡片', () => {
    expect(resolveCardReleaseTarget({ x: 200, y: 600 }, { x: 0, y: -1500 }, viewport)).toEqual({
      type: 'cancel',
    });
  });

  it('朝角落甩动时最小化到该角', () => {
    expect(resolveCardReleaseTarget({ x: 200, y: 600 }, { x: 1200, y: 900 }, viewport)).toEqual({
      type: 'corner',
      corner: 'bottom-right',
    });
  });
});

describe('抽屉段', () => {
  const sheet = { startHeight: 0, maxHeight: 300 };

  it('高度跟手并限制在收起与展开之间', () => {
    expect(cardSheetHeight(0, -120, 300)).toBe(120);
    expect(cardSheetHeight(0, -500, 300)).toBe(300);
    expect(cardSheetHeight(300, 400, 300)).toBe(0);
  });

  it('拉满前即使到了上半区也不脱离，拉满后再上拉一段、横向拖开或进入角落才脱离', () => {
    expect(shouldDetachCard({ x: 200, y: 300 }, { x: 0, y: -320 }, viewport, sheet)).toBe(false);
    expect(shouldDetachCard({ x: 200, y: 200 }, { x: 0, y: -360 }, viewport, sheet)).toBe(true);
    expect(shouldDetachCard({ x: 260, y: 600 }, { x: 60, y: 0 }, viewport, sheet)).toBe(true);
    expect(shouldDetachCard({ x: 10, y: 790 }, { x: -20, y: 20 }, viewport, sheet)).toBe(true);
  });

  it('松手看是否过半，甩动按方向', () => {
    expect(resolveCardSheetRelease(200, 300, 0)).toBe('currentTurn');
    expect(resolveCardSheetRelease(100, 300, 0)).toBe('composer');
    expect(resolveCardSheetRelease(40, 300, -0.8)).toBe('currentTurn');
    expect(resolveCardSheetRelease(260, 300, 0.8)).toBe('composer');
    expect(resolveCardSheetRelease(0, 0, -0.8)).toBe('composer');
  });
});
