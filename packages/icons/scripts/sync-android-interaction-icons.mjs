import { mkdirSync, readdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { syncAndroidDrawable } from './android-drawable.mjs';

const [androidRoot, mode, ...extra] = process.argv.slice(2);
if (!androidRoot || (mode !== undefined && mode !== '--check') || extra.length) {
  throw new Error('用法：node sync-android-interaction-icons.mjs <android-app 路径> [--check]');
}

const sources = new URL('../assets/interaction/', import.meta.url);
const drawables = resolve(androidRoot, 'floating-chat/src/main/res/drawable');
if (mode !== '--check') mkdirSync(drawables, { recursive: true });

for (const file of readdirSync(sources).filter((name) => name.endsWith('.svg'))) {
  const name = `interaction_${file.slice(0, -4).replaceAll('-', '_')}.xml`;
  syncAndroidDrawable(`interaction/${file}`, join(drawables, name), mode === '--check');
}
