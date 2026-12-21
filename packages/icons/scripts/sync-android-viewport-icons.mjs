import { mkdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { syncAndroidDrawable } from './android-drawable.mjs';

const [androidRoot, mode, ...extra] = process.argv.slice(2);
if (!androidRoot || (mode !== undefined && mode !== '--check') || extra.length) {
  throw new Error('用法：node sync-android-viewport-icons.mjs <android-app 路径> [--check]');
}

const drawables = resolve(androidRoot, 'agent-viewport/src/main/res/drawable');
if (mode !== '--check') mkdirSync(drawables, { recursive: true });
const sources = {
  browser: 'interaction/globe.svg',
  android: 'viewport/phone.svg',
  wayland: 'viewport/monitor.svg',
};
for (const [type, source] of Object.entries(sources)) {
  syncAndroidDrawable(
    source,
    join(drawables, `viewport_${type}.xml`),
    mode === '--check',
  );
}
