/**
 * 把毫秒格式化为紧凑时长：`3s`、`2m 5s`、`1h 4m`。
 * 只保留最大的两级单位，小于 10 秒时可按需保留一位小数。
 */
export function formatCompactDuration(
  ms: number,
  { fractionBelowTenSeconds = false }: { fractionBelowTenSeconds?: boolean } = {},
): string | null {
  if (!Number.isFinite(ms) || ms < 0) return null;

  const exactSeconds = ms / 1000;
  if (fractionBelowTenSeconds && exactSeconds < 10) return `${exactSeconds.toFixed(1)}s`;

  const totalSeconds = Math.round(exactSeconds);
  if (totalSeconds < 60) return `${totalSeconds}s`;

  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  if (hours > 0) return minutes === 0 ? `${hours}h` : `${hours}h ${minutes}m`;
  return seconds === 0 ? `${minutes}m` : `${minutes}m ${seconds}s`;
}
