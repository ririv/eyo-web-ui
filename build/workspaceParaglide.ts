import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import { rm } from 'node:fs/promises';
import { dirname, isAbsolute, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { paraglideVitePlugin } from '@inlang/paraglide-js';
import { normalizePath, type ConfigEnv, type Plugin, type PluginOption } from 'vite';

const workspaceRoot = fileURLToPath(new URL('../', import.meta.url));
const projects = {
  'app-ui': {
    project: 'packages/app-ui/project.inlang',
    sourceOutdir: 'packages/app-ui/src/lib/paraglide',
    strategy: ['baseLocale'],
  },
  'agent-ui': {
    project: 'packages/agent-ui/project.inlang',
    sourceOutdir: 'packages/agent-ui/src/paraglide',
    strategy: ['globalVariable', 'baseLocale'],
  },
  'plugin-file-preview': {
    project: 'packages/plugin-file-preview/project.inlang',
    sourceOutdir: 'packages/plugin-file-preview/src/paraglide',
    strategy: ['globalVariable', 'baseLocale'],
  },
  'plugin-image-preview': {
    project: 'packages/plugin-image-preview/project.inlang',
    sourceOutdir: 'packages/plugin-image-preview/src/paraglide',
    strategy: ['globalVariable', 'baseLocale'],
  },
} as const;

export type ParaglideProjectId = keyof typeof projects;

/** 每个 Vite 实例独占产物；配置读取只计算路径，不创建或改写文件。 */
export function createParaglideGeneration(
  command: ConfigEnv['command'],
  id: ParaglideProjectId,
  root = workspaceRoot,
) {
  const project = projects[id];
  return {
    project: resolve(root, project.project),
    sourceOutdir: normalizePath(resolve(root, project.sourceOutdir)),
    outdir: normalizePath(resolve(root, '.web-ui-generated/paraglide', `${id}-${command}-${randomUUID()}`)),
    outputStructure: command === 'serve' ? ('locale-modules' as const) : ('message-modules' as const),
    strategy: [...project.strategy],
  };
}

type Generation = ReturnType<typeof createParaglideGeneration>;

/** 源码导入保持稳定；Vite 实际消费当前实例的产物，不读取其它编译任务的目录。 */
export function redirectParaglideImport(
  source: string,
  importer: string | undefined,
  generations: readonly Generation[],
) {
  const query = source.indexOf('?');
  const pathname = query === -1 ? source : source.slice(0, query);
  const suffix = query === -1 ? '' : source.slice(query);
  const importerPath = importer?.split('?')[0];
  const absolute = isAbsolute(pathname)
    ? normalizePath(resolve(pathname))
    : pathname.startsWith('.') && importerPath && isAbsolute(importerPath)
      ? normalizePath(resolve(dirname(importerPath), pathname))
      : null;
  if (absolute === null) return;
  const generation = generations.find(
    ({ sourceOutdir }) => absolute === sourceOutdir || absolute.startsWith(`${sourceOutdir}/`),
  );
  if (!generation) return;
  return normalizePath(resolve(generation.outdir, relative(generation.sourceOutdir, absolute))) + suffix;
}

/** 组合编译器与导入接线，不包裹或改变 Paraglide 的编译、监听和语言语义。 */
export function workspaceParaglide(
  command: ConfigEnv['command'],
  ids: readonly ParaglideProjectId[],
  root = workspaceRoot,
): PluginOption[] {
  const generations = ids.map((id) => createParaglideGeneration(command, id, root));
  const imports: Plugin = {
    name: 'isolated-paraglide',
    enforce: 'pre',
    config: () => ({ server: { watch: { ignored: ['**/.svelte-check/**'] } } }),
    async resolveId(source, importer) {
      const redirected = redirectParaglideImport(source, importer, generations);
      if (redirected === undefined) return;
      // 交回 Vite 完成扩展名解析，覆盖源码中省略 .js 的 runtime 导入。
      const resolved = await this.resolve(redirected, importer, { skipSelf: true });
      if (!resolved) throw new Error('当前实例的翻译产物无法解析');
      return resolved;
    },
    async closeBundle() {
      // 路径均由本实例生成，源码产物和其它实例目录不属于清理范围。
      await Promise.all(generations.map(({ outdir }) => rm(outdir, { recursive: true, force: true })));
    },
  };
  return [
    imports,
    ...generations.map(({ sourceOutdir: _sourceOutdir, ...options }) =>
      // Paraglide 按文件系统对象区分编译跟踪状态；共享对象会串用读取集合和增量缓存。
      paraglideVitePlugin({ ...options, fs: { ...fs, promises: fs.promises } }),
    ),
  ];
}
