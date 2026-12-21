import { describe, expect, it, vi } from 'vitest';
import {
  codexHomeFilePath,
  readGlobalUserInstructions,
  writeGlobalUserInstructions,
  type UserInstructionsFileSystem,
} from './user-instructions';

const CODEX_HOME = '/data/app/codex_home';

function encodeBase64Text(value: string): string {
  const bytes = new TextEncoder().encode(value);
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

function createFileSystem(files: Record<string, string>): UserInstructionsFileSystem {
  return {
    fsReadDirectory: vi.fn(async ({ path }) => ({
      entries: Object.keys(files)
        .filter((filePath) => filePath.startsWith(`${path}/`))
        .map((filePath) => ({
          fileName: filePath.slice(path.length + 1),
          isDirectory: false,
          isFile: true,
        })),
    })),
    fsReadFile: vi.fn(async ({ path }) => ({ dataBase64: encodeBase64Text(files[path]) })),
    fsWriteFile: vi.fn(async ({ path, dataBase64 }) => {
      files[path] = new TextDecoder().decode(
        Uint8Array.from(atob(dataBase64), (character) => character.charCodeAt(0)),
      );
      return {};
    }),
  };
}

describe('全局用户指令文件', () => {
  it('优先读取非空的 AGENTS.override.md', async () => {
    const fileSystem = createFileSystem({
      [`${CODEX_HOME}/AGENTS.md`]: 'agents instructions',
      [`${CODEX_HOME}/AGENTS.override.md`]: 'override instructions',
    });

    await expect(readGlobalUserInstructions(fileSystem, CODEX_HOME)).resolves.toEqual({
      source: 'override',
      text: 'override instructions',
    });
  });

  it('忽略空 override 并读取 AGENTS.md', async () => {
    const fileSystem = createFileSystem({
      [`${CODEX_HOME}/AGENTS.md`]: '用户指令',
      [`${CODEX_HOME}/AGENTS.override.md`]: '  \n',
    });

    await expect(readGlobalUserInstructions(fileSystem, CODEX_HOME)).resolves.toEqual({
      source: 'agentsMd',
      text: '用户指令',
    });
  });

  it('没有生效文件时写入 UTF-8 AGENTS.md', async () => {
    const files: Record<string, string> = {};
    const fileSystem = createFileSystem(files);

    await expect(
      writeGlobalUserInstructions(fileSystem, CODEX_HOME, { source: 'none', text: '' }, '保持简洁'),
    ).resolves.toEqual({ source: 'agentsMd', text: '保持简洁' });
    expect(files[`${CODEX_HOME}/AGENTS.md`]).toBe('保持简洁');
  });

  it('override 生效时保存回 AGENTS.override.md', async () => {
    const files: Record<string, string> = {
      [`${CODEX_HOME}/AGENTS.md`]: '常规规则',
      [`${CODEX_HOME}/AGENTS.override.md`]: '临时规则',
    };
    const fileSystem = createFileSystem(files);

    await expect(
      writeGlobalUserInstructions(
        fileSystem,
        CODEX_HOME,
        { source: 'override', text: '临时规则' },
        '更新后的覆盖规则',
      ),
    ).resolves.toEqual({ source: 'override', text: '更新后的覆盖规则' });
    expect(files[`${CODEX_HOME}/AGENTS.override.md`]).toBe('更新后的覆盖规则');
    expect(files[`${CODEX_HOME}/AGENTS.md`]).toBe('常规规则');
  });

  it('清空 override 后返回重新生效的 AGENTS.md', async () => {
    const files: Record<string, string> = {
      [`${CODEX_HOME}/AGENTS.md`]: '常规规则',
      [`${CODEX_HOME}/AGENTS.override.md`]: '临时规则',
    };
    const fileSystem = createFileSystem(files);

    await expect(
      writeGlobalUserInstructions(
        fileSystem,
        CODEX_HOME,
        { source: 'override', text: '临时规则' },
        '',
      ),
    ).resolves.toEqual({ source: 'agentsMd', text: '常规规则' });
  });

  it('生效来源或内容被外部修改后拒绝覆盖', async () => {
    const files: Record<string, string> = {
      [`${CODEX_HOME}/AGENTS.md`]: '加载时的规则',
    };
    const fileSystem = createFileSystem(files);
    files[`${CODEX_HOME}/AGENTS.md`] = '外部修改后的规则';

    await expect(
      writeGlobalUserInstructions(
        fileSystem,
        CODEX_HOME,
        { source: 'agentsMd', text: '加载时的规则' },
        '设置页修改后的规则',
      ),
    ).rejects.toThrow('用户指令已在外部发生变化');
    expect(files[`${CODEX_HOME}/AGENTS.md`]).toBe('外部修改后的规则');
  });

  it('加载后出现 override 时拒绝覆盖新生效的指令', async () => {
    const files: Record<string, string> = {
      [`${CODEX_HOME}/AGENTS.md`]: '常规规则',
    };
    const fileSystem = createFileSystem(files);
    files[`${CODEX_HOME}/AGENTS.override.md`] = '外部新增的覆盖规则';

    await expect(
      writeGlobalUserInstructions(
        fileSystem,
        CODEX_HOME,
        { source: 'agentsMd', text: '常规规则' },
        '设置页修改后的规则',
      ),
    ).rejects.toThrow('用户指令已在外部发生变化');
    expect(files[`${CODEX_HOME}/AGENTS.override.md`]).toBe('外部新增的覆盖规则');
    expect(files[`${CODEX_HOME}/AGENTS.md`]).toBe('常规规则');
  });

  it('按 codexHome 使用对应平台的路径分隔符', () => {
    expect(codexHomeFilePath('/data/app/codex_home/', 'AGENTS.md')).toBe(
      '/data/app/codex_home/AGENTS.md',
    );
    expect(codexHomeFilePath('C:\\Users\\Infinity\\.codex\\', 'AGENTS.md')).toBe(
      'C:\\Users\\Infinity\\.codex\\AGENTS.md',
    );
  });
});
