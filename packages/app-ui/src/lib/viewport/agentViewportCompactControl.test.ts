import { describe, expect, it } from 'vitest';
import {
  anchorAgentViewportCompactControlToComposer,
  DEFAULT_AGENT_VIEWPORT_COMPACT_CONTROL_GEOMETRY,
  placeAgentViewportCompactControl,
  resolveAgentViewportCompactControlCenter,
} from './agentViewportCompactControl';
import { NO_SAFE_AREA } from '$lib/viewport/safeArea';

describe('resolveAgentViewportCompactControlCenter', () => {
  it('按输入栏底部偏移恢复默认位置', () => {
    expect(
      resolveAgentViewportCompactControlCenter(
        { type: 'composer-anchor', bottomOffset: 39 },
        400,
        800,
        DEFAULT_AGENT_VIEWPORT_COMPACT_CONTROL_GEOMETRY,
        NO_SAFE_AREA,
      ),
    ).toEqual({ x: 200, y: 761 });
  });

  it('按视口比例恢复自由位置并限制在可见区域', () => {
    expect(
      resolveAgentViewportCompactControlCenter(
        { type: 'free', xRatio: 0.5, yRatio: 0.9 },
        400,
        800,
        DEFAULT_AGENT_VIEWPORT_COMPACT_CONTROL_GEOMETRY,
        NO_SAFE_AREA,
      ),
    ).toEqual({ x: 200, y: 720 });
    expect(
      resolveAgentViewportCompactControlCenter(
        { type: 'free', xRatio: 1, yRatio: 1 },
        400,
        800,
        DEFAULT_AGENT_VIEWPORT_COMPACT_CONTROL_GEOMETRY,
        NO_SAFE_AREA,
      ),
    ).toEqual({ x: 368, y: 768 });
  });

  it('按边缘和边缘内偏移恢复吸附位置', () => {
    expect(
      resolveAgentViewportCompactControlCenter(
        { type: 'docked', edge: 'left', offsetRatio: 0.5 },
        400,
        800,
        DEFAULT_AGENT_VIEWPORT_COMPACT_CONTROL_GEOMETRY,
        NO_SAFE_AREA,
      ),
    ).toEqual({ x: 32, y: 400 });
    expect(
      resolveAgentViewportCompactControlCenter(
        { type: 'docked', edge: 'bottom', offsetRatio: 0.25 },
        400,
        800,
        DEFAULT_AGENT_VIEWPORT_COMPACT_CONTROL_GEOMETRY,
        NO_SAFE_AREA,
      ),
    ).toEqual({ x: 116, y: 768 });
  });

  it('使用非正方形内容的实际宽高计算可见边界', () => {
    expect(
      resolveAgentViewportCompactControlCenter(
        { type: 'free', xRatio: 1, yRatio: 1 },
        400,
        800,
        { width: 64, height: 80, viewportMargin: 8, snapDistance: 24 },
        NO_SAFE_AREA,
      ),
    ).toEqual({ x: 360, y: 752 });
  });
});

describe('安全区', () => {
  it('图标贴边与吸附都避开安全区', () => {
    const safeArea = { top: 47, right: 0, bottom: 34, left: 0 };
    expect(
      resolveAgentViewportCompactControlCenter(
        { type: 'docked', edge: 'right', offsetRatio: 1 },
        390,
        844,
        DEFAULT_AGENT_VIEWPORT_COMPACT_CONTROL_GEOMETRY,
        safeArea,
      ),
    ).toEqual({ x: 358, y: 844 - 34 - 32 });
    expect(
      resolveAgentViewportCompactControlCenter(
        { type: 'docked', edge: 'top', offsetRatio: 0 },
        390,
        844,
        DEFAULT_AGENT_VIEWPORT_COMPACT_CONTROL_GEOMETRY,
        safeArea,
      ),
    ).toEqual({ x: 32, y: 47 + 32 });
  });
});

describe('anchorAgentViewportCompactControlToComposer', () => {
  it('使用输入栏中心生成底部锚点', () => {
    expect(anchorAgentViewportCompactControlToComposer({ top: 716, bottom: 774 }, 784)).toEqual({
      type: 'composer-anchor',
      bottomOffset: 39,
    });
  });
});

describe('placeAgentViewportCompactControl', () => {
  it('靠近边缘时吸附到最近边缘', () => {
    expect(
      placeAgentViewportCompactControl(
        { x: 44, y: 300 },
        400,
        800,
        DEFAULT_AGENT_VIEWPORT_COMPACT_CONTROL_GEOMETRY,
        NO_SAFE_AREA,
      ),
    ).toEqual({
      type: 'docked',
      edge: 'left',
      offsetRatio: 268 / 736,
    });
    expect(
      placeAgentViewportCompactControl(
        { x: 250, y: 760 },
        400,
        800,
        DEFAULT_AGENT_VIEWPORT_COMPACT_CONTROL_GEOMETRY,
        NO_SAFE_AREA,
      ),
    ).toEqual({
      type: 'docked',
      edge: 'bottom',
      offsetRatio: 218 / 336,
    });
  });

  it('远离边缘时保留自由位置', () => {
    expect(
      placeAgentViewportCompactControl(
        { x: 180, y: 300 },
        400,
        800,
        DEFAULT_AGENT_VIEWPORT_COMPACT_CONTROL_GEOMETRY,
        NO_SAFE_AREA,
      ),
    ).toEqual({
      type: 'free',
      xRatio: 0.45,
      yRatio: 0.375,
    });
  });
});
