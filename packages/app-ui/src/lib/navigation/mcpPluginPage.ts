import type { McpRegistryEntryRef } from '../plugins/mcpRegistry';

type McpNamedPage = { type: 'server' | 'edit'; name: string };
type McpRegistryDetail = { type: 'registry-server' } & McpRegistryEntryRef;
export type McpPluginPage =
  | { type: 'list' }
  | { type: 'new' }
  | { type: 'registry' }
  | McpNamedPage
  | McpRegistryDetail
  | { type: 'invalid' };

export function parseMcpPluginPage(detail: string | null): McpPluginPage {
  if (detail === null) return { type: 'list' };
  if (detail === 'new') return { type: 'new' };
  if (detail === 'registry') return { type: 'registry' };
  const separator = detail.indexOf(':');
  if (separator === -1) return { type: 'invalid' };
  const type = detail.slice(0, separator);
  const value = detail.slice(separator + 1);
  if ((type === 'server' || type === 'edit') && value) return { type, name: value };
  if (type === 'registry') {
    const sourceSeparator = value.indexOf(':');
    if (sourceSeparator > 0 && sourceSeparator < value.length - 1) {
      try {
        const sourceId = decodeURIComponent(value.slice(0, sourceSeparator));
        return { type: 'registry-server', sourceId, name: value.slice(sourceSeparator + 1) };
      } catch {
        return { type: 'invalid' };
      }
    }
  }
  return { type: 'invalid' };
}

export function mcpPluginDetailKey(page: { type: 'new' | 'registry' } | McpNamedPage | McpRegistryDetail): string {
  switch (page.type) {
    case 'new':
    case 'registry':
      return page.type;
    case 'registry-server':
      return `registry:${encodeURIComponent(page.sourceId)}:${page.name}`;
    default:
      return `${page.type}:${page.name}`;
  }
}
