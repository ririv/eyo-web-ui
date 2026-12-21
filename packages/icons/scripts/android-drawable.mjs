import { readFileSync, writeFileSync } from 'node:fs';
import { basename } from 'node:path';

// 转换受版本控制的单路径 SVG；不接受超出约定的输入。
const svgPattern =
  /^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg" viewBox="0 0 24 24">\s*<path d="([A-Za-z0-9.,\s-]+)" (fill="currentColor"|fill="none" stroke="currentColor" stroke-width="([\d.]+)" stroke-linecap="round" stroke-linejoin="round")\s*\/>\s*<\/svg>$/;

export function syncAndroidDrawable(sourcePath, target, check) {
  const source = new URL(`../assets/${sourcePath}`, import.meta.url);
  const match = readFileSync(source, 'utf8').trim().match(svgPattern);
  if (!match) throw new Error(`不支持的图标格式：${source.pathname}`);
  const [, path, , strokeWidth] = match;
  const paint = strokeWidth
    ? `android:strokeColor="#FF000000" android:strokeWidth="${strokeWidth}" android:strokeLineCap="round" android:strokeLineJoin="round"`
    : 'android:fillColor="#FF000000"';
  const xml =
    `<!-- 由 web-ui 的 packages/icons/assets/${sourcePath} 生成，不要手动编辑。 -->\n` +
    '<vector xmlns:android="http://schemas.android.com/apk/res/android"\n' +
    '    android:width="24dp" android:height="24dp"\n' +
    '    android:viewportWidth="24" android:viewportHeight="24">\n' +
    `    <path android:pathData="${path}"\n        ${paint} />\n` +
    '</vector>\n';
  if (check) {
    if (readFileSync(target, 'utf8') !== xml) throw new Error(`Android 图标未同步：${basename(target)}`);
  } else {
    writeFileSync(target, xml);
  }
}
