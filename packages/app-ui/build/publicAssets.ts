import { cpSync } from 'node:fs';
import { resolve } from 'node:path';
import type { Plugin } from 'vite';

/** Copy public assets without directories reserved for disabled features. */
export function publicAssetsWithout(directories: readonly string[]): Plugin {
  let publicDir: string;
  return {
    name: 'public-assets',
    apply: 'build',
    config: () => ({ build: { copyPublicDir: false } }),
    configResolved(config) {
      publicDir = config.publicDir;
    },
    writeBundle({ dir }) {
      if (!publicDir || !dir) return;
      const omitted = new Set(directories.map((name) => resolve(publicDir, name)));
      cpSync(publicDir, dir, { recursive: true, filter: (source) => !omitted.has(source) });
    },
  };
}
