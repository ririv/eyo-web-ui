import { readFile, realpath, stat } from 'node:fs/promises';
import * as path from 'node:path';
import { parseAgentPluginManifestJson } from '@ririv/agent-plugin-package';
import { parsePluginRuntimeExtension } from '@ririv/app-plugin-protocol';
import type { NodePluginPackageLoadResult } from './types';

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function isInsideRoot(rootPath: string, candidatePath: string): boolean {
  const relativePath = path.relative(rootPath, candidatePath);
  return (
    relativePath === '' ||
    (!relativePath.startsWith(`..${path.sep}`) &&
      relativePath !== '..' &&
      !path.isAbsolute(relativePath))
  );
}

export async function loadNodePluginPackage(
  rootPath: string,
): Promise<NodePluginPackageLoadResult> {
  let resolvedRoot: string;
  try {
    resolvedRoot = await realpath(rootPath);
  } catch (error) {
    return {
      type: 'invalid',
      error: { type: 'inaccessibleRoot', rootPath, reason: errorMessage(error) },
    };
  }

  const manifestPath = path.join(resolvedRoot, 'plugin.json');
  let resolvedManifestPath: string;
  let manifestJson: string;
  try {
    resolvedManifestPath = await realpath(manifestPath);
    if (!isInsideRoot(resolvedRoot, resolvedManifestPath)) {
      return {
        type: 'invalid',
        error: { type: 'pathOutsidePluginRoot', path: resolvedManifestPath },
      };
    }
    manifestJson = await readFile(resolvedManifestPath, 'utf8');
  } catch (error) {
    return {
      type: 'invalid',
      error: { type: 'inaccessibleManifest', manifestPath, reason: errorMessage(error) },
    };
  }

  const manifestResult = parseAgentPluginManifestJson(manifestJson);
  if (manifestResult.type === 'invalid') {
    return { type: 'invalid', error: { type: 'invalidManifest', result: manifestResult } };
  }
  const manifest = manifestResult.manifest;
  if (!manifest.version) return { type: 'invalid', error: { type: 'missingVersion' } };

  const extensionResult = parsePluginRuntimeExtension(manifest);
  if (extensionResult.type === 'absent') {
    return { type: 'invalid', error: { type: 'missingRuntimeExtension' } };
  }
  if (extensionResult.type === 'invalid') {
    return {
      type: 'invalid',
      error: { type: 'invalidRuntimeExtension', errors: extensionResult.errors },
    };
  }
  if (extensionResult.extension.type === 'appUi') {
    return {
      type: 'invalid',
      error: { type: 'unsupportedRuntime', runtime: extensionResult.extension.type },
    };
  }

  const entryPath = path.resolve(resolvedRoot, extensionResult.extension.entry);
  let resolvedEntryPath: string;
  try {
    resolvedEntryPath = await realpath(entryPath);
  } catch (error) {
    return {
      type: 'invalid',
      error: { type: 'inaccessibleEntry', entryPath, reason: errorMessage(error) },
    };
  }
  if (!isInsideRoot(resolvedRoot, resolvedEntryPath)) {
    return { type: 'invalid', error: { type: 'pathOutsidePluginRoot', path: resolvedEntryPath } };
  }
  let entryIsFile: boolean;
  try {
    entryIsFile = (await stat(resolvedEntryPath)).isFile();
  } catch (error) {
    return {
      type: 'invalid',
      error: {
        type: 'inaccessibleEntry',
        entryPath: resolvedEntryPath,
        reason: errorMessage(error),
      },
    };
  }
  if (!entryIsFile) {
    return { type: 'invalid', error: { type: 'entryNotFile', entryPath: resolvedEntryPath } };
  }

  return {
    type: 'ready',
    package: {
      name: manifest.name,
      version: manifest.version,
      rootPath: resolvedRoot,
      entryPath: resolvedEntryPath,
      manifest,
    },
  };
}
