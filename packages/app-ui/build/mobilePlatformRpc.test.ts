import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, expect, it } from 'vitest';

const platformFiles = {
  ios: 'apps/apple-app/apple-app/WebUiHost/SharedMobilePlatformRpc.swift',
  android: 'apps/android-app/app/src/main/java/com/ririv/infinity/webui/SharedMobilePlatformRpc.kt',
} as const;
type Platform = keyof typeof platformFiles;
const require = createRequire(import.meta.url);
const fixtures: string[] = [];

afterEach(() => {
  for (const root of fixtures.splice(0)) rmSync(root, { recursive: true });
});

function fixture() {
  const root = mkdtempSync(join(tmpdir(), 'mobile-platform-rpc-'));
  fixtures.push(root);
  const moduleDir = join(root, 'web-ui/packages/app-ui');
  const contractDir = join(moduleDir, 'src/lib/bridge');
  mkdirSync(contractDir, { recursive: true });
  mkdirSync(join(moduleDir, 'build'));
  for (const file of Object.values(platformFiles)) mkdirSync(dirname(join(root, file)), { recursive: true });
  mkdirSync(join(root, 'node_modules'));
  symlinkSync(dirname(require.resolve('typescript/package.json')), join(root, 'node_modules/typescript'), 'junction');
  const generator = join(moduleDir, 'build/mobilePlatformRpc.mjs');
  const contract = join(contractDir, 'mobilePlatformRpc.ts');
  copyFileSync(new URL('./mobilePlatformRpc.mjs', import.meta.url), generator);
  writeFileSync(contract, 'export interface MobilePlatformRpc { openBrowser: Procedure<{ url: string }, unknown>; }\n');
  const web = join(contractDir, 'mobilePlatformMethods.generated.ts');
  const run = (action: '--check' | '--write', platform: Platform) =>
    spawnSync(process.execPath, [generator, action, platform], { encoding: 'utf8' });
  function passes(action: '--check' | '--write', platform: Platform) {
    const result = run(action, platform);
    expect(result.status, result.error?.message ?? result.stderr).toBe(0);
  }
  return { root, web, contract, run, passes };
}

it('新增必需 RPC 时，两端各自校验，不能只生成其中一端', () => {
  const { root, web, contract, run, passes } = fixture();
  for (const platform of ['ios', 'android'] as const) {
    passes('--write', platform);
    passes('--check', platform);
  }
  const change = readFileSync(contract, 'utf8').replace('; }', '; pickAttachment: Procedure<undefined, unknown>; }');
  writeFileSync(contract, change);

  for (const platform of ['ios', 'android'] as const) {
    const stale = run('--check', platform);
    expect(stale.status).toBe(1);
    expect(stale.stderr).toContain(platformFiles[platform]);
    expect(stale.stderr).toContain('不一致');
  }
  passes('--write', 'ios');
  passes('--check', 'ios');
  const android = run('--check', 'android');
  expect(android.status).toBe(1);
  expect(android.stderr).toContain(platformFiles.android);
  passes('--write', 'android');
  passes('--check', 'android');
  passes('--check', 'ios');

  for (const file of [web, ...Object.values(platformFiles).map((path) => join(root, path))]) {
    expect(readFileSync(file, 'utf8')).toContain('i-platform/pickAttachment');
  }
});

it('原生枚举正确但 Web 方法表过期时，两端构建仍会拒绝', () => {
  const { web, run, passes } = fixture();
  passes('--write', 'ios');
  passes('--write', 'android');
  writeFileSync(web, readFileSync(web, 'utf8').replace('i-platform/openBrowser', 'i-platform/outdated'));
  for (const platform of ['ios', 'android'] as const) {
    const stale = run('--check', platform);
    expect(stale.status).toBe(1);
    expect(stale.stderr).toContain('mobilePlatformMethods.generated.ts');
  }
});

it('TypeScript 的可选成员不能绕过共用接口的必需约束', () => {
  const { contract, run } = fixture();
  writeFileSync(contract, 'export interface MobilePlatformRpc { openBrowser?: Procedure<unknown, unknown>; }\n');
  const result = run('--write', 'ios');
  expect(result.status).toBe(1);
  expect(result.stderr).toContain('不能声明为可选接口');
});
