import type {
  AppServerFsReadDirectoryParams,
  AppServerFsReadDirectoryResponse,
  AppServerFsReadFileParams,
  AppServerFsReadFileResponse,
  AppServerFsWriteFileParams,
  AppServerFsWriteFileResponse,
} from '@ririv/codex-api';

const AGENTS_MD = 'AGENTS.md';
const AGENTS_OVERRIDE_MD = 'AGENTS.override.md';

export type UserInstructionsSnapshot =
  | { source: 'none'; text: string }
  | { source: 'agentsMd'; text: string }
  | { source: 'override'; text: string };

export type UserInstructionsFileSystem = {
  fsReadDirectory(
    params: AppServerFsReadDirectoryParams,
  ): Promise<AppServerFsReadDirectoryResponse>;
  fsReadFile(params: AppServerFsReadFileParams): Promise<AppServerFsReadFileResponse>;
  fsWriteFile(params: AppServerFsWriteFileParams): Promise<AppServerFsWriteFileResponse>;
};

/** Resolves one direct child of an absolute Codex home path. */
export function codexHomeFilePath(codexHome: string, fileName: string): string {
  if (codexHome.length === 0) throw new Error('codexHome 不能为空');
  const separator = codexHome.includes('\\') && !codexHome.includes('/') ? '\\' : '/';
  return `${codexHome.replace(/[\\/]+$/, '')}${separator}${fileName}`;
}

/** Reads the effective global user instructions using Codex precedence rules. */
export async function readGlobalUserInstructions(
  fileSystem: UserInstructionsFileSystem,
  codexHome: string,
): Promise<UserInstructionsSnapshot> {
  const { entries } = await fileSystem.fsReadDirectory({ path: codexHome });
  for (const candidate of [
    { fileName: AGENTS_OVERRIDE_MD, source: 'override' as const },
    { fileName: AGENTS_MD, source: 'agentsMd' as const },
  ]) {
    const entry = entries.find(({ fileName }) => fileName === candidate.fileName);
    if (!entry) continue;
    if (!entry.isFile) throw new Error(`${candidate.fileName} 不是普通文件`);
    const response = await fileSystem.fsReadFile({
      path: codexHomeFilePath(codexHome, candidate.fileName),
    });
    const text = decodeBase64Text(response.dataBase64);
    if (text.trim().length > 0) return { source: candidate.source, text };
  }
  return { source: 'none', text: '' };
}

/** Writes the currently effective global instruction file after checking for external changes. */
export async function writeGlobalUserInstructions(
  fileSystem: UserInstructionsFileSystem,
  codexHome: string,
  expected: UserInstructionsSnapshot,
  text: string,
): Promise<UserInstructionsSnapshot> {
  const current = await readGlobalUserInstructions(fileSystem, codexHome);
  if (current.source !== expected.source || current.text !== expected.text) {
    throw new Error('用户指令已在外部发生变化，请重新加载后再保存');
  }
  const fileName = current.source === 'override' ? AGENTS_OVERRIDE_MD : AGENTS_MD;
  await fileSystem.fsWriteFile({
    path: codexHomeFilePath(codexHome, fileName),
    dataBase64: encodeBase64Text(text),
  });
  return readGlobalUserInstructions(fileSystem, codexHome);
}

function decodeBase64Text(value: string): string {
  const bytes = Uint8Array.from(atob(value), (character) => character.charCodeAt(0));
  return new TextDecoder().decode(bytes);
}

function encodeBase64Text(value: string): string {
  const bytes = new TextEncoder().encode(value);
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}
