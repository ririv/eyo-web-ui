import { afterEach, describe, expect, it, vi } from 'vitest';
import viteConfig from '../vite.config';
import { BuildFeature } from '../src/lib/buildFeatures';
import { mkdtempSync, realpathSync, rmSync, mkdirSync, writeFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { build, type Plugin } from 'vite';

afterEach(() => vi.unstubAllEnvs());

describe('Web 功能清单', () => {
  it.each([undefined, '', 'experimental'])('开发服务器不受 EYO_BUILD_FEATURES=%s 限制', (input) => {
    vi.stubEnv('EYO_BUILD_FEATURES', input);
    const config = viteConfig({ command: 'serve', mode: 'development', isPreview: false });
    const features = JSON.parse(config.define!.__EYO_BUILD_FEATURES__);
    expect(features).toContain(BuildFeature.Vnc);
    expect(features).not.toContain(BuildFeature.PluginMarketplace);
    expect(features).not.toContain(BuildFeature.ComposerPet);
  });

  it('普通 Web 打包与成品预览仅使用显式构建选项', () => {
    vi.stubEnv('EYO_BUILD_FEATURES', undefined);
    expect(viteConfig({ command: 'build', mode: 'development' }).define?.__EYO_BUILD_FEATURES__).toBe('[]');
    vi.stubEnv('EYO_BUILD_FEATURES', 'vnc');
    expect(viteConfig({ command: 'build', mode: 'production' }).define?.__EYO_BUILD_FEATURES__).toBe('["vnc"]');
    expect(viteConfig({ command: 'serve', mode: 'production', isPreview: true }).define?.__EYO_BUILD_FEATURES__).toBe('["vnc"]');
  });

  it('本地 App 构建开启 Codex 账号登录，普通 Web 和静态 Mock 构建不默认开启', () => {
    vi.stubEnv('EYO_BUILD_FEATURES', undefined);
    const featuresFor = (mode: string) => JSON.parse(viteConfig({ command: 'build', mode }).define!.__EYO_BUILD_FEATURES__);
    expect(featuresFor('local-app')).toEqual([BuildFeature.ChatGptLogin]);
    expect(featuresFor('production')).toEqual([]);
    expect(featuresFor('mock')).toEqual([]);

    vi.stubEnv('EYO_BUILD_FEATURES', 'chatgpt-login,vnc');
    expect(featuresFor('local-app')).toEqual([BuildFeature.ChatGptLogin, BuildFeature.Vnc]);
  });

  it('只有显式开启桌宠的构建才复制桌宠资源，普通资源始终保留', async () => {
    const root = mkdtempSync(join(realpathSync(tmpdir()), 'eyo-build-features-'));
    try {
      mkdirSync(join(root, 'public/composer-pet'), { recursive: true });
      writeFileSync(join(root, 'index.html'), '<!doctype html><title>Eyo</title>');
      writeFileSync(join(root, 'public/normal.txt'), 'normal');
      writeFileSync(join(root, 'public/composer-pet/godot.wasm'), 'fixture');
      for (const enabled of [true, false]) {
        vi.stubEnv('EYO_BUILD_FEATURES', enabled ? 'composer-pet' : '');
        const config = viteConfig({ command: 'build', mode: 'production' });
        const plugins = config.plugins?.filter((plugin): plugin is Plugin =>
          !!plugin && 'name' in plugin && plugin.name === 'public-assets');
        await build({ root, configFile: false, plugins, logLevel: 'silent' });
        expect(existsSync(join(root, 'dist/normal.txt'))).toBe(true);
        expect(existsSync(join(root, 'dist/composer-pet/godot.wasm'))).toBe(enabled);
      }
    } finally {
      rmSync(root, { recursive: true });
    }
  });
});
