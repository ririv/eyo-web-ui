const insertionTiming = { duration: 160, easing: 'ease-out', fill: 'backwards' } as const;

export function conversationInsertionDuration(height: number): number {
  // 默认单行 22px 加 16px 留白。每多出一行高度，追加时长从 32ms 起逐档减 4ms。
  const referenceRowHeight = 38;
  let remaining = (height - referenceRowHeight) / referenceRowHeight;
  let duration: number = insertionTiming.duration;
  for (let increment = 32; remaining > 0 && increment > 0; increment -= 4, remaining -= 1) {
    duration += Math.min(1, remaining) * increment;
  }
  return Math.min(300, Math.round(duration));
}

export function animateInsertedHeight(node: HTMLElement, from: number, to: number) {
  // 只裁切动画期间溢出的新内容，实际高度逐帧交给消息列表的底部跟随。
  return node.animate(
    [
      { height: `${from}px`, overflow: 'clip' },
      { height: `${to}px`, overflow: 'clip' },
    ],
    insertionTiming,
  );
}

export function animateInsertedTrack(
  node: HTMLElement,
  from: number,
  to: number,
  duration: number,
  currentMaskSize?: string,
) {
  const distance = to - from;
  const feather = Math.min(8, distance / 2);
  const maskImage = `linear-gradient(to bottom, #000 calc(100% - ${feather}px), transparent)`;
  const fullMask = `100% calc(100% + ${feather}px)`;
  const edge = { overflow: 'clip', maskImage, maskRepeat: 'no-repeat', maskPosition: 'top' };
  // 只柔化整批的底边；首尾把软边移到裁切区域之外，不让已有文字闪一下。
  return node.animate(
    [
      { ...edge, height: `${from}px`, maskSize: currentMaskSize ?? fullMask },
      { ...edge, offset: feather / distance, height: `${from + feather}px`, maskSize: '100% 100%' },
      { ...edge, offset: 1 - feather / distance, height: `${to - feather}px`, maskSize: '100% 100%' },
      { ...edge, height: `${to}px`, maskSize: fullMask },
    ],
    { ...insertionTiming, duration },
  );
}

export function animateInsertedRow(
  row: HTMLElement,
  content: HTMLElement,
  height: number,
  blockStartPadding: number,
  duration: number,
) {
  const timing = { ...insertionTiming, duration };
  const revealOffset = 0.65;
  const revealPadding = blockStartPadding / 2;
  // 淡入开始前先容纳完整内容。后半段只增长剩余留白，裁切线不会穿过可见文字。
  const revealHeight = height - blockStartPadding + revealPadding;
  const layout = row.animate(
    [
      { height: '0px', overflow: 'clip' },
      { offset: revealOffset, height: `${revealHeight}px`, overflow: 'clip' },
      { height: `${height}px`, overflow: 'clip' },
    ],
    timing,
  );
  const visual = content.animate(
    [
      { opacity: 0, translate: '0 6px', paddingBlockStart: '0px' },
      { offset: revealOffset, opacity: 0, translate: 'none', paddingBlockStart: `${revealPadding}px` },
      { opacity: 1, translate: 'none', paddingBlockStart: `${blockStartPadding}px` },
    ],
    timing,
  );
  return { layout, visual };
}
