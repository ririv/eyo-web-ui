import type { AppPluginManifest, AppPluginServiceKey, AppPluginServiceProviders } from './types';

/** 目录显式绑定服务提供方；不按加载顺序猜测，也不切换到未指定的插件。 */
export function createApplicationPluginDependencies(
  manifests: ReadonlyMap<string, AppPluginManifest>,
  providers: AppPluginServiceProviders,
) {
  const required = new Map<string, readonly { service: AppPluginServiceKey; providerId: string }[]>();
  for (const manifest of manifests.values()) {
    const requirements = [...new Set(manifest.requires)].map((service) => {
      const id = providers[service];
      if (!id || !manifests.get(id)?.provides?.includes(service)) {
        throw new Error(`应用插件 ${manifest.id} 的服务 ${service} 未绑定有效的提供方`);
      }
      return { service, providerId: id };
    });
    required.set(manifest.id, requirements);
  }

  const providersFor = (id: string) => [...new Set(required.get(id)?.map((entry) => entry.providerId))];

  function dependencyClosure(ids: readonly string[]): ReadonlySet<string> {
    const pending = new Set<string>();
    const visited = new Set<string>();
    function visit(id: string) {
      if (pending.has(id)) throw new Error(`应用插件服务循环依赖：${id}`);
      if (visited.has(id)) return;
      visited.add(id);
      pending.add(id);
      for (const dependency of providersFor(id)) visit(dependency);
      pending.delete(id);
    }
    for (const id of ids) visit(id);
    return visited;
  }

  dependencyClosure([...manifests.keys()]);
  return {
    dependencyClosure,
    requirementsFor: (id: string) => required.get(id) ?? [],
    providersFor,
    consumersOf: (id: string) => [...required.keys()].filter((consumer) => providersFor(consumer).includes(id)),
  };
}
