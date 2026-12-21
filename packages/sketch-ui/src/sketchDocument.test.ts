import { describe, expect, it } from 'vitest';
import {
  canCommitShape,
  createSketchHistory,
  inkOutline,
  moveSketchMark,
  shapeBounds,
  type Mark,
  type Point,
} from './sketchDocument';

const line = {
  type: 'pen',
  id: 'ink',
  color: '#171717',
  pressure: 'real',
  points: [
    [120, 90, 0.3],
    [480, 360, 0.75],
  ],
} satisfies Mark;

describe('手绘文档', () => {
  it('真实压感改变轮廓，原始采样不会被轮廓生成器修改', () => {
    const light = {
      ...line,
      points: [
        [120, 90, 0.1],
        [480, 360, 0.1],
      ],
    } satisfies Mark;
    expect(inkOutline(line, true)).not.toEqual(inkOutline(light, true));
    expect(line.points).toEqual([
      [120, 90, 0.3],
      [480, 360, 0.75],
    ]);
  });

  it('拖动笔迹只平移采样坐标，文字和图形也使用相同的文档坐标', () => {
    const moved = moveSketchMark(line, 12, -6);
    expect(moved).toMatchObject({
      points: [
        [132, 84, 0.3],
        [492, 354, 0.75],
      ],
    });
    expect(line.points[0]).toEqual([120, 90, 0.3]);
    expect(
      moveSketchMark(
        {
          type: 'text',
          id: 'label',
          at: [0, 0, 0],
          text: '标记',
          color: '#FFFFFF',
          fontSize: 24,
        },
        8,
        12,
      ),
    ).toMatchObject({ at: [8, 12, 0], text: '标记' });
  });

  it('从右下往左上画闭合图形，边界不反向；直线和箭头允许水平或竖直拖动', () => {
    const start: Point = [170, 230, 0.5];
    const end: Point = [50, 30, 0.5];
    expect(shapeBounds(start, end)).toEqual({ x: 50, y: 30, width: 120, height: 200 });
    expect(canCommitShape('ellipse', start, end)).toBe(true);
    const horizontalEnd: Point = [50, 230, 0.5];
    expect(canCommitShape('line', start, horizontalEnd)).toBe(true);
    expect(canCommitShape('doubleArrow', start, horizontalEnd)).toBe(true);
    expect(canCommitShape('triangle', start, horizontalEnd)).toBe(false);
  });

  it('擦除和清空可撤销，撤销后落新笔会丢弃重做分支', () => {
    const history = createSketchHistory([]);
    const marks = history.commit([line]);
    history.commit([]);
    expect(history.undo()).toEqual({ sheet: marks, action: { type: 'edit' } });
    expect(history.redo()).toEqual({ sheet: [], action: { type: 'edit' } });
    history.undo();
    history.commit([{ ...line, id: 'new' }]);
    expect(history.canRedo).toBe(false);
    expect(history.undo()?.sheet).toBe(marks);
  });

  it('只在翻页清屏的历史步骤上保留原来的翻页方向', () => {
    const original = [line];
    const history = createSketchHistory(original);
    const action = { type: 'page-turn', pose: { normalizedLift: { x: 0.6, y: -0.4 } } } as const;
    history.commit([], action);
    history.commit([line]);
    expect(history.undo()).toEqual({ sheet: [], action: { type: 'edit' } });
    expect(history.undo()).toEqual({ sheet: original, action });
    expect(history.redo()).toEqual({ sheet: [], action });
  });
});
