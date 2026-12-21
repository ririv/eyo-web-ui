import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  APPEARANCE_FIRST_PAINT_STORAGE_KEY,
  APPEARANCE_SCHEME_STORAGE_KEY,
  APPEARANCE_THEMES_STORAGE_KEY,
} from './storageKeys';

describe('本地存储 key', () => {
  it('index.html 的启动脚本与外观 key 保持一致', () => {
    // 启动脚本要在首帧前同步跑完，import 不了常量，只能硬编码一份字面量。
    // 两处一旦漂移，表现是冷启动先闪一下白 —— 开发时热更新看不到，
    // 只有真冷启动才复现，所以在这里钉死。
    const html = readFileSync(new URL('../../index.html', import.meta.url), 'utf8');
    for (const key of [
      APPEARANCE_SCHEME_STORAGE_KEY,
      APPEARANCE_THEMES_STORAGE_KEY,
      APPEARANCE_FIRST_PAINT_STORAGE_KEY,
    ]) {
      expect(html).toContain(`localStorage.getItem('${key}')`);
    }
  });

  it('外观使用应用命名空间，其余设置保留既有键', async () => {
    const keys = await import('./storageKeys');
    for (const [name, value] of Object.entries(keys)) {
      expect(value, `${name} 缺少命名空间前缀`).toMatch(
        name.startsWith('APPEARANCE_') ? /^app\.appearance\./ : /^infinity\./,
      );
    }
  });
});
