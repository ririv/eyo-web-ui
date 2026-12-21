// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { readNestedScroll, scrollNestedBy } from './nestedScroll';

afterEach(() => {
  document.body.replaceChildren();
  vi.restoreAllMocks();
});

/** 视口 100px、正文 1000px；嵌套区在正文 300px 处，自身高 80px、内容 280px。 */
function setup() {
  const container = document.body.appendChild(document.createElement('div'));
  const area = container.appendChild(document.createElement('div'));
  area.dataset.nestedScroll = '';
  const box = (element: HTMLElement, client: () => number, scroll: () => number) => {
    Object.defineProperty(element, 'clientHeight', { get: client });
    Object.defineProperty(element, 'scrollHeight', { get: scroll });
  };
  box(container, () => 100, () => 1000);
  box(area, () => 80, () => 280);
  const rect = (top: number, height: number) => ({ top, bottom: top + height }) as DOMRect;
  vi.spyOn(container, 'getBoundingClientRect').mockImplementation(() => rect(0, 100));
  vi.spyOn(area, 'getBoundingClientRect').mockImplementation(() => rect(300 - container.scrollTop, area.clientHeight));
  const trace = (delta: number, steps: number) => {
    const seen: string[] = [];
    for (let step = 0; step < steps; step += 1) {
      scrollNestedBy(container, '[data-nested-scroll]', delta);
      seen.push([container.scrollTop, area.scrollTop].join('/'));
    }
    return seen;
  };
  return { container, area, trace };
}

describe('nested scroll folded into one scrollbar', () => {
  it('counts the nested overflow in the shared thumb', () => {
    const { container, area } = setup();
    container.scrollTop = 250;
    area.scrollTop = 50;

    expect(readNestedScroll(container, '[data-nested-scroll]')).toEqual({ offset: 300, size: 1200 });
  });

  it('正文停靠后只走内层溢出距离，正反向都在越界当帧接力', () => {
    const { container, trace } = setup();
    container.scrollTop = 200;

    expect(trace(120, 4)).toEqual(['300/20', '300/140', '360/200', '480/200']);
    expect(trace(-120, 4)).toEqual(['360/200', '300/140', '300/20', '200/0']);
  });

  it('continues from an off-path position instead of jumping back to the parked one', () => {
    const { container, area, trace } = setup();
    container.scrollTop = 330;

    expect(trace(50, 1)).toEqual(['330/50']);
    expect(area.scrollTop).toBe(50);
  });

  it('屏外贴底的思考从上方进入时，先露出首行，再停靠滚动；滑块不跳变', () => {
    const { container, area, trace } = setup();
    container.scrollTop = 100;
    area.scrollTop = 200;
    const offset = () => readNestedScroll(container, '[data-nested-scroll]').offset;
    expect(offset()).toBe(100);
    expect(trace(150, 1)).toEqual(['250/0']);
    expect(offset()).toBe(250);
    expect(trace(150, 1)).toEqual(['300/100']);
    expect(offset()).toBe(400);
  });

  it('从下方快速反向进入，屏外旧位置不应跳过思考末尾', () => {
    const { container, trace } = setup();
    container.scrollTop = 700;
    expect(readNestedScroll(container, '[data-nested-scroll]').offset).toBe(900);
    expect(trace(-450, 1)).toEqual(['300/150']);
    expect(readNestedScroll(container, '[data-nested-scroll]').offset).toBe(450);
  });

  it('框已可见时沿用部分进度，反向也不会从头开始', () => {
    const { container, area, trace } = setup();
    container.scrollTop = 250;
    area.scrollTop = 50;
    expect(trace(90, 1)).toEqual(['300/90']);
    expect(trace(-45, 1)).toEqual(['300/45']);
  });

  it.each([850, 750])('一次大位移经过两个区域，首尾只消费实际可用距离（%i）', (delta) => {
    const { container, area } = setup();
    const second = container.appendChild(document.createElement('div'));
    second.dataset.nestedScroll = '';
    Object.defineProperties(second, { clientHeight: { value: 80 }, scrollHeight: { value: 180 } });
    second.getBoundingClientRect = () => ({
      top: 600 - container.scrollTop, bottom: 680 - container.scrollTop,
    }) as DOMRect;
    const scroll = (delta: number) => scrollNestedBy(container, '[data-nested-scroll]', delta);
    second.scrollTop = 100;
    expect(scroll(delta)).toBe(delta);
    if (delta === 750) {
      expect([container.scrollTop, area.scrollTop, second.scrollTop]).toEqual([550, 200, 0]);
      expect(scroll(100)).toBe(100);
    }
    expect([container.scrollTop, area.scrollTop, second.scrollTop]).toEqual([600, 200, 50]);
    expect(scroll(1000)).toBe(350);
    expect(scroll(100)).toBe(0);
    expect(scroll(-1500)).toBe(-1200);
    expect([container.scrollTop, area.scrollTop, second.scrollTop]).toEqual([0, 0, 0]);
  });
});
