import * as m from '$lib/paraglide/messages.js';

/** 表单未填写名称时，以默认目录的名称命名项目。 */
export function projectNameFromDirectory(path: string): string {
  return path.split(/[\\/]/).filter(Boolean).at(-1)?.trim() || m.project_untitled();
}
