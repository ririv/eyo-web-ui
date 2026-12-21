// @vitest-environment jsdom
import { flushSync, mount, tick, unmount } from 'svelte';
import { fromStore, writable } from 'svelte/store';
import { expect, it, vi } from 'vitest';
import { SketchBoard, type SketchBoardLabels, type SketchBoardProps, type SketchScheme } from './index';
import { INK, type Mark } from './sketchDocument';
import { mountSketchSurface } from './sketchSurface';
import { SKETCH_TEXT_INSET } from './sketchTextFrame';
import { fitSketchViewport } from './sketchViewport';

vi.mock('./sketchSurface', () => ({
  mountSketchSurface: vi.fn(() => ({
    clearSelection: vi.fn(),
    discardGesture: vi.fn(),
    replace: vi.fn(),
    setPaperColor: vi.fn(),
    destroy: vi.fn(),
    previewSelection: vi.fn(),
    commitSelection: vi.fn(),
    cancelSelectionPreview: vi.fn(),
    saveText: vi.fn(),
    deleteSelection: vi.fn(),
    png: () => 'data:image/png;base64,c2tldGNo',
  })),
}));

const testLabels: SketchBoardLabels = {
  close: '关闭',
  select: '选择',
  pen: '笔',
  text: '文字',
  paper: '绘图区',
  tools: '工具',
  shapes: '形状',
  shapeSelected: (shape) => '形状：' + shape,
  shapeNames: {
    line: '直线',
    arrow: '箭头',
    rectangle: '矩形',
    ellipse: '椭圆',
    triangle: '三角',
    diamond: '菱形',
    star: '星形',
    heart: '心形',
  },
  eraser: '橡皮',
  eraserSize: '橡皮擦大小',
  deleteSelection: '删除',
  clearCanvas: '清空画布',
  peelCornerHint: '拖动纸角清空画布',
  history: '历史',
  undo: '撤销',
  redo: '重做',
  fontSize: '字号',
  strokeWidth: '线宽',
  openFailed: '打开失败',
  exportFailed: '导出失败',
  export: '导出',
  colors: '颜色',
  customColor: '自定义颜色',
  colorNames: {
    white: '白',
    black: '黑',
    slate: '灰',
    brown: '棕',
    red: '红',
    orange: '橙',
    amber: '黄',
    green: '绿',
    teal: '青',
    cyan: '青蓝',
    blue: '蓝',
    indigo: '靛',
    violet: '紫',
    pink: '粉',
  },
};

function boardProps(overrides: Partial<SketchBoardProps> = {}): SketchBoardProps {
  return {
    initial: [],
    scheme: 'dark',
    labels: testLabels,
    safeArea: { top: '12px', right: '0px', bottom: '4px', left: '0px' },
    onChange: vi.fn(),
    onInkChange: vi.fn(),
    onExport: vi.fn(),
    onClose: vi.fn(),
    ...overrides,
  };
}

function slide(input: HTMLInputElement, value: number) {
  input.valueAsNumber = value;
  input.dispatchEvent(new Event('input', { bubbles: true }));
  flushSync();
}

it('色板溢出时仍可横向滚动并渐隐，不渲染滚动条', async () => {
  const host = document.body.appendChild(document.createElement('div'));
  const board = mount(SketchBoard, { target: host, props: boardProps() });
  try {
    flushSync();
    const swatches = host.querySelector<HTMLElement>(`[role="group"][aria-label="${testLabels.colors}"]`)!;
    let clientWidth = 300;
    Object.defineProperties(swatches, {
      clientWidth: { get: () => clientWidth },
      scrollWidth: { value: 450 },
    });
    // jsdom 不会解析渐变蒙版，直接读取写给 CSS 的值。
    const maskWrites = vi.spyOn(swatches.style, 'maskImage', 'set');
    function scroll(offset: number) {
      maskWrites.mockClear();
      swatches.scrollLeft = offset;
      swatches.dispatchEvent(new Event('scroll'));
      flushSync();
      return maskWrites.mock.lastCall?.[0];
    }
    const startMask = scroll(0);
    expect(startMask).toContain('transparent 100%');
    expect(startMask).not.toContain('transparent 0,');
    expect(host.querySelector('.overlay-scrollbar-track, [role="scrollbar"]')).toBeNull();

    const middleMask = scroll(70);
    expect(middleMask).toContain('transparent 0,');
    expect(middleMask).toContain('transparent 100%');
    const endMask = scroll(150);
    expect(endMask).toContain('transparent 0,');
    expect(endMask).not.toContain('transparent 100%');

    clientWidth = 450;
    expect(scroll(0)).toBe('none');
  } finally {
    await unmount(board);
    host.remove();
  }
});

it('清空一次移除所有对象，撤销和重做也各只需一步', async () => {
  const host = document.body.appendChild(document.createElement('div'));
  const initial: SketchBoardProps['initial'] = [
    { id: 'a', type: 'line', from: [0, 0, 0], to: [80, 80, 0], color: INK.white },
    { id: 'b', type: 'text', at: [20, 20, 0], text: '画板', fontSize: 24, color: INK.white },
  ];
  const onChange = vi.fn();
  const board = mount(SketchBoard, { target: host, props: boardProps({ initial, onChange }) });
  const button = (label: string) =>
    host.querySelector<HTMLButtonElement>(`button[aria-label="${label}"]`);
  try {
    flushSync();
    const paperCornerFace = host.querySelector('.paper-corner-face')!;
    expect(paperCornerFace.classList.contains('shown')).toBe(true);
    const clear = button(testLabels.clearCanvas)!;
    clear.dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 1 }));
    expect(onChange).not.toHaveBeenCalled();
    clear.focus();
    clear.click();
    await tick();
    const surface = vi.mocked(mountSketchSurface).mock.results.at(-1)!.value;
    expect(surface.discardGesture).toHaveBeenCalledOnce();
    expect(onChange).toHaveBeenCalledExactlyOnceWith([], INK.white);
    expect(button(testLabels.clearCanvas)).toBeNull();
    expect(paperCornerFace.classList.contains('shown')).toBe(false);
    expect(button(testLabels.export)?.disabled).toBe(true);
    const undo = button(testLabels.undo)!;
    await vi.waitFor(() => expect(document.activeElement).toBe(undo));
    undo.click();
    flushSync();
    expect(onChange).toHaveBeenNthCalledWith(2, initial, INK.white);
    expect(surface.replace).toHaveBeenLastCalledWith(initial, 'reveal-restored');
    expect(paperCornerFace.classList.contains('shown')).toBe(true);
    expect(undo.disabled).toBe(true);
    expect(button(testLabels.clearCanvas)).not.toBeNull();
    button(testLabels.redo)!.click();
    flushSync();
    expect(onChange).toHaveBeenNthCalledWith(3, [], INK.white);
    expect(button(testLabels.clearCanvas)).toBeNull();
    expect(paperCornerFace.classList.contains('shown')).toBe(false);
  } finally {
    await unmount(board);
    host.remove();
  }
});

it('主题切换只重绘纸色，保留已有笔迹、当前笔色和撤销记录', async () => {
  const host = document.body.appendChild(document.createElement('div'));
  const scheme = writable<SketchScheme>('light');
  const current = fromStore(scheme);
  const props = boardProps();
  const mark = {
    id: 'keep', type: 'line', from: [2, 2, 0], to: [8, 8, 0], color: INK.red,
  } satisfies Mark;
  const mountCount = vi.mocked(mountSketchSurface).mock.calls.length;
  const board = mount(SketchBoard, {
    target: host,
    props: {
      ...props,
      get scheme() {
        return current.current;
      },
    },
  });
  try {
    flushSync();
    const root = host.querySelector<HTMLElement>('[data-sketch-board]')!;
    const { calls } = vi.mocked(mountSketchSurface).mock;
    const options = calls.at(-1)![1];
    const surface = vi.mocked(mountSketchSurface).mock.results.at(-1)!.value;
    expect(root.dataset.paper).toBe('light');
    expect(root.style.colorScheme).toBe('light');
    expect(root.style.getPropertyValue('--sketch-paper-color')).toBe(options.paperColor);
    expect(options.paperColor).toBe('#F8F8F7');
    expect(options.color()).toBe(INK.black);
    const neutral = root.querySelector<HTMLButtonElement>('button[aria-label="黑"]')!;
    expect(neutral.getAttribute('aria-pressed')).toBe('true');
    expect(root.querySelector('button[aria-label="白"]')).toBeNull();
    flushSync(() => options.onCommit([mark]));
    flushSync(() => scheme.set('dark'));
    expect(root.dataset.paper).toBe('dark');
    expect(root.style.colorScheme).toBe('dark');
    expect(root.style.getPropertyValue('--sketch-paper-color')).toBe('#212121');
    expect(surface.setPaperColor).toHaveBeenLastCalledWith('#212121');
    expect(options.color()).toBe(INK.black);
    expect(root.querySelector('button[aria-label="黑"]')).toBeNull();
    expect(root.querySelector('button[aria-label="白"]')).toBe(neutral);
    expect(neutral.getAttribute('aria-pressed')).toBe('false');
    const custom = root.querySelector<HTMLInputElement>('input[type="color"]')!;
    expect(custom.value.toUpperCase()).toBe(INK.black);
    expect(custom.closest('label')?.classList.contains('selected')).toBe(true);
    flushSync(() => root.querySelector<HTMLButtonElement>('button[aria-label="青"]')!.click());
    expect(props.onInkChange).toHaveBeenCalledExactlyOnceWith(INK.teal);
    flushSync(() => scheme.set('light'));
    expect(root.querySelector('button[aria-label="白"]')).toBeNull();
    expect(root.querySelector('button[aria-label="黑"]')).toBe(neutral);
    expect(surface.setPaperColor).toHaveBeenLastCalledWith('#F8F8F7');
    expect(options.color()).toBe(INK.teal);
    expect(root.querySelector('button[aria-label="青"]')?.getAttribute('aria-pressed')).toBe('true');
    expect(calls).toHaveLength(mountCount + 1);
    expect(surface.replace).toHaveBeenCalledExactlyOnceWith([mark], 'immediate');
    expect(props.onChange).toHaveBeenCalledExactlyOnceWith([mark], INK.black);
    flushSync(() => root.querySelector<HTMLButtonElement>('button[aria-label="撤销"]')!.click());
    expect(surface.replace.mock.lastCall?.[0]).toEqual([]);
  } finally {
    await unmount(board);
    host.remove();
  }
});

it('画笔与橡皮擦使用各自的圆形光标，只有图形使用十字', async () => {
  const host = document.body.appendChild(document.createElement('div'));
  const board = mount(SketchBoard, {
    target: host,
    props: boardProps(),
  });
  try {
    flushSync();
    const paper = host.querySelector<HTMLElement>('[data-sketch-paper]')!;
    const cursor = host.querySelector<HTMLElement>('[data-sketch-brush-cursor]')!;
    vi.spyOn(paper, 'getBoundingClientRect').mockReturnValue(new DOMRect(10, 20, 300, 400));
    function move(pointerType: 'mouse' | 'touch', clientX = 50, buttons = 0) {
      paper.dispatchEvent(
        Object.assign(new Event('pointermove', { bubbles: true }), {
          pointerType,
          clientX,
          clientY: 80,
          buttons,
        }),
      );
      flushSync();
    }

    expect(paper.classList.contains('cursor-none')).toBe(true);
    expect(paper.classList.contains('cursor-crosshair')).toBe(false);
    move('mouse');
    expect(cursor.hidden).toBe(false);
    expect(cursor.style.width).toBe('10px');
    slide(host.querySelector('input[type="range"]')!, 28);
    expect(cursor.style.width).toBe('28px');
    expect(cursor.style.height).toBe('28px');
    move('mouse', 90, 1);
    expect(cursor.hidden).toBe(false);
    expect(cursor.style.left).toBe('80px');
    move('mouse', 340, 1);
    expect(cursor.hidden).toBe(true);
    move('touch');
    expect(cursor.hidden).toBe(true);
    host.querySelector<HTMLButtonElement>(`button[aria-label="${testLabels.eraser}"]`)!.click();
    flushSync();
    move('mouse');
    expect(paper.classList.contains('cursor-none')).toBe(true);
    expect(paper.classList.contains('cursor-crosshair')).toBe(false);
    expect(cursor.hidden).toBe(false);
    expect(cursor.classList.contains('eraser-cursor')).toBe(true);
    expect(cursor.style.width).toBe('20px');
    const eraserSize = host.querySelector<HTMLInputElement>(
      `input[aria-label="${testLabels.eraserSize}"]`,
    )!;
    slide(eraserSize, 42);
    expect(cursor.style.width).toBe('42px');
    expect(vi.mocked(mountSketchSurface).mock.lastCall![1].eraserDiameter()).toBe(42);
    move('touch', 50, 1);
    expect(cursor.hidden).toBe(false);
    paper.dispatchEvent(
      Object.assign(new Event('pointerup', { bubbles: true }), {
        pointerType: 'touch',
        clientX: 50,
        clientY: 80,
        buttons: 0,
      }),
    );
    expect(cursor.hidden).toBe(true);
    host.querySelector<HTMLButtonElement>(`button[aria-label="${testLabels.shapes}"]`)!.click();
    flushSync();
    document
      .querySelector<HTMLButtonElement>(`button[aria-label="${testLabels.shapeNames.line}"]`)!
      .click();
    flushSync();
    move('mouse');
    expect(paper.classList.contains('cursor-crosshair')).toBe(true);
    expect(cursor.hidden).toBe(true);
    host.querySelector<HTMLButtonElement>(`button[aria-label="${testLabels.pen}"]`)!.click();
    flushSync();
    expect(cursor.style.width).toBe('28px');
  } finally {
    await unmount(board);
    host.remove();
  }
});

it('所选对象的删除键位于绘图工具和历史操作之间，取消选择后隐藏', async () => {
  const host = document.body.appendChild(document.createElement('div'));
  const board = mount(SketchBoard, {
    target: host,
    props: boardProps(),
  });
  try {
    flushSync();
    const mock = vi.mocked(mountSketchSurface).mock;
    const options = mock.lastCall![1];
    const surface = mock.results.at(-1)!.value;
    const action = () =>
      host.querySelector<HTMLButtonElement>(`button[aria-label="${testLabels.deleteSelection}"]`);
    host.querySelector<HTMLButtonElement>(`button[aria-label="${testLabels.select}"]`)!.click();
    flushSync();
    expect(action()).toBeNull();
    options.onSelection({
      id: 'line',
      type: 'line',
      from: [0, 0, 0],
      to: [80, 80, 0],
      color: INK.white,
    });
    flushSync();
    const tools = host.querySelector(`[aria-label="${testLabels.tools}"]`)!;
    const history = host.querySelector(`[aria-label="${testLabels.history}"]`)!;
    const button = action()!;
    expect(button.classList.contains('toolbar-button')).toBe(true);
    expect(tools.compareDocumentPosition(button)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    expect(button.compareDocumentPosition(history)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    button.click();
    expect(surface.deleteSelection).toHaveBeenCalledOnce();
    options.onSelection(null);
    flushSync();
    expect(action()).toBeNull();
  } finally {
    await unmount(board);
    host.remove();
  }
});

it('粗细滑杆的圆心从轨道下端移动到上端', async () => {
  const host = document.body.appendChild(document.createElement('div'));
  const board = mount(SketchBoard, { target: host, props: boardProps() });
  try {
    flushSync();
    const slider = host.querySelector<HTMLInputElement>('input[type="range"]')!;
    const travel = slider.parentElement!.querySelector('.travel')!;
    const thumb = travel.querySelector<HTMLElement>('.thumb')!;
    expect(travel.querySelector('.track')).not.toBeNull();

    slide(slider, Number(slider.min));
    expect(thumb.style.top).toBe('100%');
    slide(slider, (Number(slider.min) + Number(slider.max)) / 2);
    expect(thumb.style.top).toBe('50%');
    slide(slider, Number(slider.max));
    expect(thumb.style.top).toBe('0%');
  } finally {
    await unmount(board);
    host.remove();
  }
});

it('选中对象时滑杆按类型实时预览尺寸，回到原来尺寸不会提交', async () => {
  const canvas = vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
    measureText: (line: string) => ({ width: line.length * 12 }),
  } as CanvasRenderingContext2D);
  const host = document.body.appendChild(document.createElement('div'));
  const board = mount(SketchBoard, {
    target: host,
    props: boardProps(),
  });
  try {
    flushSync();
    const call = vi.mocked(mountSketchSurface).mock;
    const options = call.lastCall![1];
    const surface = call.results.at(-1)!.value;
    const shape: Mark = {
      id: 'shape',
      type: 'rectangle',
      from: [0, 0, 0],
      to: [80, 80, 0],
      color: INK.white,
      width: 10,
    };
    options.onSelection(shape);
    flushSync();
    const slider = host.querySelector<HTMLInputElement>('input[type="range"]')!;
    slide(slider, 30);
    expect(surface.previewSelection).toHaveBeenLastCalledWith({ ...shape, width: 30 });
    expect(surface.commitSelection).not.toHaveBeenCalled();
    slide(slider, 10);
    slider.dispatchEvent(new Event('change', { bubbles: true }));
    expect(surface.cancelSelectionPreview).toHaveBeenCalledOnce();
    expect(surface.commitSelection).not.toHaveBeenCalled();
    slide(slider, 32);
    slider.dispatchEvent(new Event('change', { bubbles: true }));
    expect(surface.commitSelection).toHaveBeenCalledExactlyOnceWith({ ...shape, width: 32 });

    const text: Mark = {
      id: 'text',
      type: 'text',
      text: '标题',
      at: [20, 20, 0],
      fontSize: 24,
      color: INK.white,
    };
    options.onSelection(text);
    flushSync();
    expect(slider.getAttribute('aria-label')).toBe(testLabels.fontSize);
    slide(slider, 72);
    expect(surface.previewSelection).toHaveBeenLastCalledWith({
      ...text,
      fontSize: 72,
    });
    slider.dispatchEvent(new Event('change', { bubbles: true }));

    options.onViewport(fitSketchViewport({ width: 960, height: 720 }, []));
    options.onSelection(null);
    options.onText(text.at, text);
    flushSync();
    slide(host.querySelector('input[type="range"]')!, 26);
    const area = host.querySelector('textarea')!;
    area.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Enter', ctrlKey: true, bubbles: true }),
    );
    expect(surface.saveText).toHaveBeenCalledExactlyOnceWith({ ...text, fontSize: 26 });

    options.onText([40, 120, 0], null);
    flushSync();
    const frame = host.querySelector<HTMLElement>('[data-sketch-text-box]')!;
    const editor = frame.querySelector('textarea')!;
    expect(editor.style.left).toBe(`${SKETCH_TEXT_INSET}px`);
    expect(editor.style.top).toBe(`${SKETCH_TEXT_INSET}px`);
    expect(editor.getAttribute('wrap')).toBe('off');
    const blank = frame.style.width;
    function type(value: string) {
      editor.value = value;
      editor.dispatchEvent(new Event('input', { bubbles: true }));
      flushSync();
      return { width: parseFloat(frame.style.width), height: parseFloat(frame.style.height) };
    }
    const short = type('一');
    const long = type('文字会跟着变长\n再换一行');
    expect(long.width).toBeGreaterThan(parseFloat(blank));
    expect(long.width).toBeGreaterThan(short.width);
    expect(long.height).toBeGreaterThan(short.height);
    expect(type('一')).toEqual(short);
  } finally {
    await unmount(board);
    host.remove();
    canvas.mockRestore();
  }
});

it('画板可从包入口嵌入非聊天容器，使用宿主传入的文案与安全区并回传 PNG', async () => {
  const host = document.body.appendChild(document.createElement('div'));
  const onExport = vi.fn();
  const initial = [
    { id: 'line', type: 'line', from: [0, 0, 0], to: [80, 80, 0], color: INK.white },
  ] satisfies SketchBoardProps['initial'];
  const board = mount(SketchBoard, {
    target: host,
    props: boardProps({
      initial,
      onExport,
      safeArea: { top: '12px', right: '0px', bottom: '4px', left: '7px' },
    }),
  });
  try {
    flushSync();
    const root = host.querySelector<HTMLElement>('[data-sketch-board]')!;
    expect(root.style.getPropertyValue('--sketch-safe-top')).toBe('12px');
    expect(root.style.getPropertyValue('--sketch-safe-bottom')).toBe('4px');
    expect(root.style.getPropertyValue('--sketch-safe-left')).toBe('7px');
    root.querySelector<HTMLButtonElement>(`button[aria-label="${testLabels.export}"]`)!.click();
    expect(onExport).toHaveBeenCalledExactlyOnceWith('data:image/png;base64,c2tldGNo');
  } finally {
    await unmount(board);
    host.remove();
  }
});
