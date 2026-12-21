import { existsSync } from 'node:fs';
import { copyFile, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, resolve } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { createServer, type Plugin } from 'vite';
import {
  createParaglideGeneration,
  redirectParaglideImport,
  workspaceParaglide,
} from './workspaceParaglide';

describe('翻译编译实例隔离', () => {
  it('开发、构建和并行实例不共享目录，读取配置不会创建产物', () => {
    const dev = createParaglideGeneration('serve', 'app-ui');
    const build = createParaglideGeneration('build', 'app-ui');
    const anotherDev = createParaglideGeneration('serve', 'app-ui');
    expect(new Set([dev.outdir, build.outdir, anotherDev.outdir]).size).toBe(3);
    expect(dev.outputStructure).toBe('locale-modules');
    expect(build.outputStructure).toBe('message-modules');
    for (const generation of [dev, build, anotherDev]) {
      expect(generation.outdir).not.toBe(generation.sourceOutdir);
      expect(existsSync(generation.outdir)).toBe(false);
    }
  });

  it('相对、绝对、无扩展名和查询后缀导入都指向当前实例；不匹配相邻目录', () => {
    const generation = createParaglideGeneration('serve', 'app-ui');
    const importer = resolve(generation.sourceOutdir, '../startup/preferences.ts');
    expect(redirectParaglideImport('../paraglide/runtime', importer, [generation]))
      .toBe(`${generation.outdir}/runtime`);
    expect(redirectParaglideImport(`${generation.sourceOutdir}/messages.js?test`, importer, [generation]))
      .toBe(`${generation.outdir}/messages.js?test`);
    expect(redirectParaglideImport(`${generation.sourceOutdir}-other/messages.js`, importer, [generation]))
      .toBeUndefined();
    expect(redirectParaglideImport('svelte', importer, [generation])).toBeUndefined();
  });

  it('共享组件的翻译也进入宿主实例，类型检查缓存不触发开发服务重载', () => {
    const app = createParaglideGeneration('serve', 'app-ui');
    const agent = createParaglideGeneration('serve', 'agent-ui');
    const preview = createParaglideGeneration('serve', 'plugin-file-preview');
    for (const generation of [app, agent, preview]) {
      expect(redirectParaglideImport(`${generation.sourceOutdir}/messages.js`, undefined, [app, agent, preview]))
        .toBe(`${generation.outdir}/messages.js`);
    }
    const plugin = workspaceParaglide('serve', ['app-ui', 'agent-ui', 'plugin-file-preview'])[0] as Plugin;
    if (typeof plugin.config !== 'function') throw new Error('缺少开发缓存监听配置');
    expect(plugin.config.call({} as never, {}, { command: 'serve', mode: 'development' }))
      .toEqual({ server: { watch: { ignored: ['**/.svelte-check/**'] } } });
  });

  it('真实 Vite 编译、无扩展名解析和中英翻译可用，关闭只清理当前实例', async () => {
    const source = createParaglideGeneration('serve', 'app-ui').sourceOutdir;
    let generatedMessages: string | undefined;
    const probe: Plugin = {
      name: 'paraglide-isolation-probe',
      resolveId(id) { if (id === 'virtual:paraglide-probe') return '\0paraglide-probe'; },
      async load(id) {
        if (id !== '\0paraglide-probe') return;
        generatedMessages = (await this.resolve(`${source}/messages.js`))?.id;
        return `import * as m from ${JSON.stringify(`${source}/messages.js`)};
          import { getLocale } from ${JSON.stringify(`${source}/runtime`)};
          export const result = [m.common_back({}, {locale:'en'}), m.common_back({}, {locale:'zh'})];
          export const localeFunction = typeof getLocale;`;
      },
    };
    const server = await createServer({
      configFile: false,
      envFile: false,
      server: { middlewareMode: true, hmr: false },
      optimizeDeps: { noDiscovery: true, include: [] },
      plugins: [workspaceParaglide('serve', ['app-ui']), probe],
    });
    try {
      const loaded = await server.ssrLoadModule('virtual:paraglide-probe');
      expect(loaded.result).toEqual(['Back', '返回']);
      expect(loaded.localeFunction).toBe('function');
      expect(generatedMessages).toContain('/.web-ui-generated/paraglide/');
      expect(existsSync(dirname(generatedMessages!))).toBe(true);
      expect(existsSync(source)).toBe(true);
    } finally {
      await server.close();
    }
    expect(existsSync(dirname(generatedMessages!))).toBe(false);
    expect(existsSync(source)).toBe(true);
  });

  it('同一开发实例可以连续更新两个翻译项目，新消息不需要重启即可导入', async () => {
    const root = await mkdtemp(resolve(tmpdir(), 'web-ui-i18n-watch-'));
    const ids = ['app-ui', 'agent-ui'] as const;
    const outputs = new Map<string, string>();
    const probe: Plugin = {
      name: 'paraglide-watch-probe',
      resolveId(id) {
        if (id.startsWith('virtual:i18n-watch/')) return `\0${id}`;
      },
      async load(id) {
        const project = ids.find((name) => id === `\0virtual:i18n-watch/${name}`);
        if (!project) return;
        const { sourceOutdir } = createParaglideGeneration('serve', project, root);
        const source = `${sourceOutdir}/messages.js`;
        const resolved = await this.resolve(source);
        if (!resolved) throw new Error('未找到测试项目的翻译产物');
        outputs.set(project, dirname(resolved.id));
        return `export * from ${JSON.stringify(source)};`;
      },
    };
    let server: Awaited<ReturnType<typeof createServer>> | undefined;
    try {
      for (const id of ids) {
        const folder = resolve(root, 'packages', id);
        await mkdir(resolve(folder, 'project.inlang'), { recursive: true });
        await mkdir(resolve(folder, 'messages'), { recursive: true });
        await copyFile(
          resolve(createParaglideGeneration('serve', id).project, 'settings.json'),
          resolve(folder, 'project.inlang/settings.json'),
        );
        for (const locale of ['en', 'zh']) {
          await writeFile(
            resolve(folder, `messages/${locale}.json`),
            JSON.stringify({ watch_initial: `${id}-${locale}` }),
          );
        }
      }
      server = await createServer({
        root,
        configFile: false,
        envFile: false,
        server: { middlewareMode: true, hmr: false },
        optimizeDeps: { noDiscovery: true, include: [] },
        plugins: [workspaceParaglide('serve', ids, root), probe],
      });
      for (const id of ids) {
        const before = await server.ssrLoadModule(`virtual:i18n-watch/${id}`);
        expect(before.watch_initial({}, { locale: 'en' })).toBe(`${id}-en`);
      }
      for (const [index, id] of (['agent-ui', 'app-ui', 'agent-ui'] as const).entries()) {
        const text = `${id}-updated-${index}`;
        const path = resolve(root, 'packages', id, 'messages/en.json');
        await writeFile(path, JSON.stringify({ watch_initial: `${id}-en`, watch_added: text }));
        await vi.waitFor(async () => {
          const generated = resolve(outputs.get(id)!, 'messages/en.js');
          expect(await readFile(generated, 'utf8')).toContain(text);
          const updated = await server!.ssrLoadModule(`virtual:i18n-watch/${id}`);
          expect(updated.watch_added({}, { locale: 'en' })).toBe(text);
        }, { timeout: 5000, interval: 50 });
      }
    } finally {
      await server?.close();
      await rm(root, { recursive: true, force: true });
    }
  }, 25_000);
});
