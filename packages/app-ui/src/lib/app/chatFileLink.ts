import type { WorkspacePreviewTarget } from '@ririv/app-plugin-runtime';

export type ChatFileLink = { type: 'external' } | { type: 'invalid' } | { type: 'file'; path: string };

/** 文件链接只承认显式路径或带扩展名的单文件名，不猜测普通文字。 */
export function parseChatFileLink(href: string): ChatFileLink {
  const link = href.trim();
  if (!link || link.startsWith('#') || link.startsWith('?') || link.startsWith('//')) return { type: 'external' };
  let path = link.split(/[?#]/, 1)[0];
  if (/^file:/i.test(path)) {
    const fileUrl = /^file:\/\/(?:localhost)?(\/(?!\/).*)$/i.exec(path);
    if (!fileUrl) return { type: 'invalid' };
    path = fileUrl[1].replace(/^\/([a-z]:\/)/i, '$1');
  } else if (!/^[a-z]:\//i.test(path) && /^[a-z][a-z\d+.-]*:/i.test(path)) {
    return { type: 'external' };
  } else if (!path.includes('/') && !/\.[^.%]+(?:%[0-9a-f]{2})*$/i.test(path)) {
    return { type: 'external' };
  }
  try {
    if (/%(?:2f|5c)/i.test(path)) return { type: 'invalid' };
    path = decodeURIComponent(path);
  } catch {
    return { type: 'invalid' };
  }
  if (!path || /[\\\x00-\x1f]/.test(path)) return { type: 'invalid' };
  return { type: 'file', path };
}

function absolutePrefix(path: string): string {
  return path.startsWith('/') ? '/' : (/^[a-z]:\//i.exec(path)?.[0] ?? '');
}

type FileTargetResolution =
  | { type: 'resolved'; target: WorkspacePreviewTarget; fileName: string }
  | { type: 'invalid' | 'workspace' };

function normalizeParts(prefix: string, parts: string[]): string[] | null {
  const normalized: string[] = [];
  for (const part of parts) {
    if (part === '..') {
      if (!normalized.length) return null;
      normalized.pop();
    } else if (part !== '.') {
      // Windows 文件名不能切换盘符或请求备用数据流。
      if (prefix !== '/' && part.includes(':')) return null;
      normalized.push(part);
    }
  }
  return normalized;
}

export function chatFileTarget(cwd: string | null | undefined, path: string): FileTargetResolution {
  const root = cwd?.replace(/\\/g, '/') ?? '';
  const rootPrefix = root.startsWith('//') ? '' : absolutePrefix(root);
  const rootParts = rootPrefix ? normalizeParts(rootPrefix, root.slice(rootPrefix.length).split('/').filter(Boolean)) : null;
  const filePrefix = absolutePrefix(path);
  const prefix = filePrefix || rootPrefix;
  const linkParts = path.slice(filePrefix.length).split('/').filter(Boolean);
  if (!filePrefix && rootParts === null) return { type: 'workspace' };
  const parts = normalizeParts(prefix, !filePrefix && rootParts ? [...rootParts, ...linkParts] : linkParts);
  const fileName = parts?.at(-1);
  if (!parts || !fileName || path.startsWith('//') || path.endsWith('/')) return { type: 'invalid' };

  if (cwd && rootParts && rootPrefix.toLowerCase() === prefix.toLowerCase() &&
      rootParts.length < parts.length && rootParts.every((part, index) =>
        prefix === '/' ? part === parts[index] : part.toLowerCase() === parts[index].toLowerCase(),
      )) {
    return { type: 'resolved', fileName, target: {
      type: 'workspaceFile', workspaceId: cwd, relativePath: parts.slice(rootParts.length).join('/'),
    } };
  }
  // 目录外的路径只请求该文件，不把父目录当作新的工作区。
  return { type: 'resolved', fileName, target: { type: 'localFile', path: prefix + parts.join('/') } };
}
