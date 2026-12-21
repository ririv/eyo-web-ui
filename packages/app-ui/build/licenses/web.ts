import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import type { Plugin } from 'vite';

const fileName = 'THIRD_PARTY_NOTICES.txt';

function documents(dir: string, nested = false): string[] {
  return readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name)).flatMap(entry => {
    const path = join(dir, entry.name);
    if (entry.isDirectory() && /^licen[cs]es$/i.test(entry.name)) return documents(path, true);
    if (!entry.isFile() || (!nested && !/^(?:licen[cs]es?|notice|copying|copyright|ofl)(?:$|[._-])/i.test(entry.name))) return [];
    return [readFileSync(path, 'utf8').trim()];
  });
}

type NoticeGroup = { names: string[]; text: string };

export function groupWebNotices(entries: Iterable<readonly [string, readonly string[]]>): NoticeGroup[] {
  const grouped = new Map<string, Set<string>>();
  for (const [name, documents] of entries) {
    const texts = new Set(documents.map((text) => text.replaceAll('\r\n', '\n').trim()).filter(Boolean));
    if (!texts.size) throw new Error('缺少第三方许可原文：' + name);
    for (const text of texts) {
      let names = grouped.get(text);
      if (!names) grouped.set(text, names = new Set());
      names.add(name);
    }
  }
  return [...grouped].map(([text, names]) => ({
    names: [...names].sort((a, b) => a.localeCompare(b, 'en')), text,
  })).sort((a, b) => a.names.join('\n').localeCompare(b.names.join('\n'), 'en') || a.text.localeCompare(b.text, 'en'));
}

export function webNotices(root: string, ids: Iterable<string>): NoticeGroup[] {
  const packages = new Set<string>();
  for (const id of ids) {
    const path = resolve(root, id.replaceAll('\\', '/').split('?')[0]);
    const match = /^(.*\/node_modules\/(?:@[^/]+\/)?[^/]+)/.exec(path.replaceAll('\\', '/'));
    if (match && !match[1].endsWith('/.vite')) packages.add(match[1]);
  }
  const entries = new Map<string, string[]>();
  for (const dir of packages) {
    const { name, version } = JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8'));
    if (name.startsWith('@ririv/')) continue;
    const texts = [...new Set(documents(dir).filter(Boolean))];
    // 此版本 npm 包未附 LICENSE，原文取自 https://github.com/lobehub/lobe-icons/blob/master/LICENSE。
    if (name === '@lobehub/icons-static-svg' && version === '1.103.0') {
      texts.push(readFileSync(join(root, 'build/licenses/lobehub-1.103.0.txt'), 'utf8').trim());
    }
    const id = name + '@' + version;
    entries.set(id, [...(entries.get(id) ?? []), ...texts]);
  }
  const icons = resolve(root, '../icons/assets/DEVICON-LICENSE.txt');
  entries.set('Devicon', [readFileSync(icons, 'utf8')]);
  const harness = resolve(root, '../icons/assets/DEEPSEEK-HARNESS-LICENSE.txt');
  entries.set('DeepSeek Harness (terminal icon)', [readFileSync(harness, 'utf8')]);
  return groupWebNotices(entries);
}

function format(groups: readonly NoticeGroup[]): string {
  return groups.map(({ names, text }) =>
    names.join('\n') + '\n' + '='.repeat(40) + '\n\n' + text).join('\n\n\n') + '\n';
}

// 开发服务器没有最终产物，只预览工作区直接引用的包；生产按实际打包结果收集所有层级。
function devModules(root: string) {
  const workspace = resolve(root, '../..');
  const visited = new Set<string>();
  function visit(dir: string) {
    if (visited.has(dir)) return;
    visited.add(dir);
    const pkg = JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8'));
    if (!pkg.name.startsWith('@ririv/')) return;
    for (const name of Object.keys(pkg.dependencies ?? {})) {
      if (name.startsWith('@types/')) continue;
      let parent = dir;
      while (!existsSync(join(parent, 'node_modules', name, 'package.json'))) {
        if (parent === workspace) throw new Error('缺少依赖：' + name);
        parent = resolve(parent, '..');
      }
      visit(join(parent, 'node_modules', name));
    }
  }
  visit(root);
  visit(join(workspace, 'node_modules/svelte'));
  return visited;
}

export function webLicenseAsset(): Plugin {
  let root: string;
  return {
    name: 'eyo-web-licenses',
    configResolved(config) { root = config.root; },
    configureServer(server) {
      server.middlewares.use('/' + fileName, (_, res) => {
        const notices = webNotices(root, devModules(root));
        res.setHeader('Content-Type', 'text/plain; charset=utf-8');
        res.end(format(notices));
      });
    },
    generateBundle({ dir }, bundle, isWrite) {
      const ids = Object.values(bundle).flatMap(item =>
        item.type === 'chunk' ? item.moduleIds : item.originalFileNames);
      const groups = webNotices(root, ids);
      this.emitFile({ type: 'asset', fileName, source: format(groups) });
      if (isWrite) {
        if (!dir) throw new Error('生成 Web 许可清单需要构建输出目录');
        // 结构化清单供原生打包合并，放在 Web 资源目录旁边，不随成品分发。
        const manifest = resolve(dir) + '.licenses.json';
        mkdirSync(dirname(manifest), { recursive: true });
        writeFileSync(manifest, JSON.stringify({ version: 1, groups }) + '\n');
      }
    },
  };
}
