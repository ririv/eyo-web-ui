import { highlightCode } from '@ririv/shared-kit';

/** sh -c 的外层引号和内部脚本分别高亮。 */
export function highlightShellCommand(command: string) {
  const wrapped = /^(\S*?\b(?:ba|z)?sh\s+-l?c\s+)'([^']*)'$/.exec(command);
  if (!wrapped) return highlightCode(command, 'bash');
  const shell = highlightCode(wrapped[1], 'bash');
  const script = highlightCode(wrapped[2], 'bash');
  if (shell.type !== 'highlighted' || script.type !== 'highlighted') {
    return { type: 'plain' as const, code: command };
  }
  const quote = '<span class="hljs-string">\'</span>';
  return { ...script, html: shell.html + quote + script.html + quote };
}
