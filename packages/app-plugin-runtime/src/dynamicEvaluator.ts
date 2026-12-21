import { UiSlot } from './types';
import type { DynamicClientPluginActivation, DynamicClientPluginApi } from './dynamicTypes';
import type { ExecutableAppPluginPackage } from './executablePackage';

type DynamicPluginFactory = (api: DynamicClientPluginApi) => unknown;

function assetDataUrl(pkg: ExecutableAppPluginPackage, path: string): string {
  const asset = pkg.assets.find((candidate) => candidate.path === path);
  if (!asset) throw new Error(`动态插件资源不存在：${path}`);
  if (asset.encoding === 'base64') return `data:${asset.mediaType};base64,${asset.content}`;
  return `data:${asset.mediaType};charset=utf-8,${encodeURIComponent(asset.content)}`;
}

function compile(source: string): DynamicPluginFactory {
  // 动态插件的客户端入口必须在隔离 API 参数下运行源码字符串。
  // oxlint-disable-next-line typescript/no-implied-eval
  return new Function('api', `"use strict";\n${source}`) as DynamicPluginFactory;
}

export function validateDynamicClientPlugin(source: string): void {
  compile(source);
}

export function evaluateDynamicClientPlugin(
  pkg: ExecutableAppPluginPackage,
): DynamicClientPluginActivation {
  const api: DynamicClientPluginApi = Object.freeze({
    pluginId: pkg.pluginId,
    packageId: pkg.packageId,
    assets: Object.freeze({
      url: (path: string) => assetDataUrl(pkg, path),
    }),
    UiSlot: Object.freeze({ ...UiSlot }),
  });
  const result = compile(pkg.code.client)(api);
  if (
    typeof result !== 'object' ||
    result === null ||
    !('apply' in result) ||
    typeof result.apply !== 'function'
  ) {
    throw new Error('动态 Client 插件必须返回带有 apply(ctx) 函数的对象');
  }
  return { apply: result.apply as DynamicClientPluginActivation['apply'] };
}
