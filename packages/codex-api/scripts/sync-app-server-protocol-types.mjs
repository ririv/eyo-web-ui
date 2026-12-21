import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { zstdDecompressSync } from 'node:zlib';

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const packageRoot = path.resolve(scriptDir, '..');
const codexRoot = process.env.CODEX_ROOT;

if (!codexRoot) {
  throw new Error('CODEX_ROOT is required');
}

const targetDir = path.join(packageRoot, 'src', 'generated', 'app-server-protocol');
const codexRsRoot = path.join(codexRoot, 'codex-rs');
const schemaScript = path.join(
  codexRsRoot,
  'app-server-protocol',
  'scripts',
  'write_schema_fixtures.py',
);
const protocolExportsPath = path.join(
  codexRsRoot,
  'app-server-protocol',
  'schema',
  'precomputed',
  'app-server-exports-experimental.json.zst',
);

if (!existsSync(codexRsRoot)) {
  throw new Error(`codex-rs not found at ${codexRsRoot}`);
}

execFileSync('python3', [schemaScript, '--experimental'], { cwd: codexRsRoot, stdio: 'inherit' });

const protocolExports = JSON.parse(zstdDecompressSync(readFileSync(protocolExportsPath)));
const typescriptExports = protocolExports.typescript;

if (
  !typescriptExports ||
  typeof typescriptExports !== 'object' ||
  Array.isArray(typescriptExports)
) {
  throw new Error(`invalid protocol exports at ${protocolExportsPath}`);
}

const generatedFiles = Object.entries(typescriptExports).map(([relativePath, contents]) => {
  const outputPath = path.resolve(targetDir, relativePath);
  if (!outputPath.startsWith(`${targetDir}${path.sep}`) || typeof contents !== 'string') {
    throw new Error(`invalid generated path: ${relativePath}`);
  }
  return { contents, outputPath };
});

rmSync(targetDir, { force: true, recursive: true });
mkdirSync(targetDir, { recursive: true });

for (const { contents, outputPath } of generatedFiles) {
  mkdirSync(path.dirname(outputPath), { recursive: true });
  writeFileSync(outputPath, contents);
}

console.log(`Synced app-server protocol types to ${targetDir}`);
