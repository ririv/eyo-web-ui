import { allocOutputs, buildPlan, interpPolar, resampleIcon, serialize } from 'morphicons';

export const processingBars = ['M5 8v8', 'M12 6v12', 'M19 8v8'] as const;

// 两道弧线同心，外弧保留完整 Wi-Fi 的宽度，避免精简后图形缩在图标槽底部。
export const wifiDot = 'M12 20h.01';
export const wifiArcs = [
  { path: 'M6.6 14.1a8 8 0 0 1 10.8 0', attack: 16, release: 0.50 },
  { path: 'M2 8.82a15 15 0 0 1 20 0', attack: 8, release: 0.62 },
] as const;

const processingPath = processingBars.join(' ');
const wifiPath = [wifiDot, ...wifiArcs.map((arc) => arc.path)].join(' ');
const PATH_SAMPLES = 24;
let plan: ReturnType<typeof buildPlan> | undefined;

/** 图形配对只算一次；每个图标实例只在状态切换时生成中间路径。 */
export function createTurnStatusIconMorph() {
  const pair = (plan ??= buildPlan(
    resampleIcon(processingPath, PATH_SAMPLES),
    resampleIcon(wifiPath, PATH_SAMPLES),
  ));
  const output = allocOutputs(pair);
  const closed = pair.items.map((item) => item.closed);
  return (progress: number) => {
    if (progress === 0) return processingPath;
    if (progress === 1) return wifiPath;
    interpPolar(pair, progress, output);
    return serialize(output, closed);
  };
}
