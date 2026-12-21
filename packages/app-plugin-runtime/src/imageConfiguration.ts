import type { AppPluginImageSource } from './types';

/** 配置来自持久化边界，不能仅依赖 TypeScript 类型。 */
export function parseAppPluginImageSource(value: unknown): AppPluginImageSource {
  if (!value || typeof value !== 'object') throw new Error('图片来源配置无效');
  const source = value as Record<string, unknown>;
  switch (source.type) {
    case 'none':
      return Object.freeze({ type: 'none' });
    case 'url': {
      if (typeof source.url !== 'string') throw new Error('图片网址无效');
      const url = new URL(source.url);
      if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password) {
        throw new Error('图片网址必须是无凭据的 HTTP 或 HTTPS 地址');
      }
      return Object.freeze({ type: 'url', url: url.href });
    }
    case 'local':
      if (
        typeof source.assetId !== 'string' ||
        !source.assetId ||
        typeof source.name !== 'string' ||
        !source.name
      )
        throw new Error('本地图片引用无效');
      return Object.freeze({ type: 'local', assetId: source.assetId, name: source.name });
    default:
      throw new Error('未知的图片来源');
  }
}

export function readImageAppPluginConfiguration(
  context: import('@deepseek-ai/cordis').Context,
  key: string,
): AppPluginImageSource {
  return parseAppPluginImageSource(context.appPluginConfiguration?.[key]);
}
