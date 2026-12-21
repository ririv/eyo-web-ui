import { describe, expect, it } from 'vitest';
import { normalizeAgentViewportInputRegions } from './agentViewportInputRegions';

describe('normalizeAgentViewportInputRegions', () => {
  it('normalizes and clips interaction rectangles to the host viewport', () => {
    expect(
      normalizeAgentViewportInputRegions(
        [
          { left: 10, top: 20, right: 90, bottom: 80 },
          { left: -20, top: 70, right: 20, bottom: 120 },
        ],
        100,
        100,
      ),
    ).toEqual([
      { left: 0.1, top: 0.2, right: 0.9, bottom: 0.8 },
      { left: 0, top: 0.7, right: 0.2, bottom: 1 },
    ]);
  });

  it('drops empty rectangles and an unavailable viewport', () => {
    expect(
      normalizeAgentViewportInputRegions([{ left: 10, top: 10, right: 10, bottom: 20 }], 100, 100),
    ).toEqual([]);
    expect(normalizeAgentViewportInputRegions([], 0, 100)).toEqual([]);
  });
});
