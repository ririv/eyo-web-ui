import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const packageDirectory = dirname(fileURLToPath(import.meta.url));
const sveltePackageDirectory = join(packageDirectory, '..', 'shared-kit-svelte');

function readJson(path: string) {
  return JSON.parse(readFileSync(path, 'utf8')) as Record<string, Record<string, string>>;
}

function typescriptFiles(directory: string): string[] {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) return typescriptFiles(path);
    return entry.name.endsWith('.ts') && !entry.name.endsWith('.test.ts') ? [path] : [];
  });
}

describe('shared-kit 依赖边界', () => {
  it('核心包不声明 Svelte 依赖', () => {
    const packageJson = readJson(join(packageDirectory, 'package.json'));
    const declaredDependencies = {
      ...packageJson.dependencies,
      ...packageJson.devDependencies,
      ...packageJson.peerDependencies,
    };

    expect(Object.keys(declaredDependencies)).not.toContain('svelte');
    expect(Object.keys(declaredDependencies)).not.toContain('@lucide/svelte');
    expect(Object.keys(declaredDependencies)).not.toContain('@ririv/shared-kit-svelte');
  });

  it('核心源码不导入 Svelte 或 Svelte 组件包', () => {
    const source = [
      join(packageDirectory, 'index.ts'),
      ...typescriptFiles(join(packageDirectory, 'src')),
    ]
      .map((path) => readFileSync(path, 'utf8'))
      .join('\n');

    expect(source).not.toMatch(/from\s+['"]svelte(?:\/[^'"]*)?['"]/);
    expect(source).not.toMatch(/from\s+['"]@ririv\/shared-kit-svelte['"]/);
    expect(source).not.toMatch(/\.svelte['"]/);
  });

  it('Svelte 组件包单向依赖核心包', () => {
    const packageJson = readJson(join(sveltePackageDirectory, 'package.json'));
    expect(packageJson.dependencies?.['@ririv/shared-kit']).toBe('*');
  });
});
