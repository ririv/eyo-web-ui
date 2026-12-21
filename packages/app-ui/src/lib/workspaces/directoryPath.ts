type NativeDirectoryPath = {
  root: string;
  separator: '/' | '\\';
  segments: string[];
};

function nativeDirectoryPath(path: string): NativeDirectoryPath | null {
  const unc = /^(\\\\[^\\]+\\[^\\]+)(?:\\([\s\S]*))?$/.exec(path);
  if (unc) {
    return { root: unc[1], separator: '\\', segments: (unc[2] ?? '').split('\\').filter(Boolean) };
  }
  const drive = /^([a-z]:)([\\/])([\s\S]*)$/i.exec(path);
  if (drive) {
    const separator = drive[2] === '/' ? '/' : '\\';
    return { root: drive[1] + separator, separator, segments: drive[3].split(separator).filter(Boolean) };
  }
  if (path.startsWith('/')) {
    return { root: '/', separator: '/', segments: path.split('/').filter(Boolean) };
  }
  return null;
}

export type DirectoryCrumb = { label: string; path: string };

/** Builds ancestors in the syntax returned by the target, independent of the browser's OS. */
export function directoryBreadcrumbs(path: string, parent: string | null): DirectoryCrumb[] {
  const native = nativeDirectoryPath(path);
  // 宿主未返回上级时边界不可越过；不可解析的 file URI 只展示宿主提供的路径。
  if (!native) return [{ label: path, path }];
  const { root, separator, segments } = native;
  const rootLabel = /^[a-z]:[\\/]$/i.test(root) ? root.slice(0, -1) : root;
  if (parent === null) return [{ label: segments.at(-1) ?? rootLabel, path }];
  const crumbs: DirectoryCrumb[] = [{ label: rootLabel, path: root }];
  for (const [index, label] of segments.entries()) {
    const previous = crumbs[index].path;
    crumbs.push({ label, path: previous.endsWith(separator) ? previous + label : previous + separator + label });
  }
  // 最近一级使用宿主实际返回的上级和当前目录，保留它们的规范形式。
  if (crumbs.length > 1) crumbs[crumbs.length - 2].path = parent;
  crumbs[crumbs.length - 1].path = path;
  return crumbs;
}

export function joinDirectoryEntry(path: string, name: string): string {
  const native = nativeDirectoryPath(path);
  if (native) return path.endsWith(native.separator) ? path + name : path + native.separator + name;
  if (path.startsWith('file:')) {
    return path.replace(/\/?$/, '/') + encodeURIComponent(name);
  }
  throw new Error('目录路径不是宿主返回的绝对路径');
}
