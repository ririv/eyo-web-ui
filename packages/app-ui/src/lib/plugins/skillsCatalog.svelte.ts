import type { BridgeClient } from '$lib/appServer';
import { skillDisplayInfo, type SkillDetailInfo } from '$lib/skills';

type SkillsCatalog =
  | { type: 'idle' | 'loading' }
  | { type: 'failed' }
  | { type: 'ready'; skills: SkillDetailInfo[]; generation: number };

type CatalogBridge = Pick<BridgeClient, 'skillsList' | 'fsReadFile'>;

function createCatalog(bridge: CatalogBridge) {
  let state = $state<SkillsCatalog>({ type: 'idle' });
  let generation = $state(0);
  let requestedGeneration = -1;

  async function ensureLoaded(requestGeneration: number) {
    if (requestedGeneration === requestGeneration) return;
    requestedGeneration = requestGeneration;
    // 切标签不取消查询；插件包改动后的查询也保留已展示的列表。
    if (state.type !== 'ready') state = { type: 'loading' };
    try {
      const { data } = await bridge.skillsList();
      if (requestGeneration !== generation) return;
      const skills = await Promise.all(
        data.flatMap(({ skills }) => skills.map((skill) => skillDisplayInfo(bridge, skill))),
      );
      if (requestGeneration === generation) state = { type: 'ready', skills, generation };
    } catch (error) {
      if (requestGeneration !== generation) return;
      console.error('加载技能列表失败', error);
      if (state.type !== 'ready') state = { type: 'failed' };
      requestedGeneration = -1;
    }
  }

  return {
    get state() {
      return state;
    },
    get generation() {
      return generation;
    },
    get hasCurrentSnapshot() {
      return state.type === 'ready' && state.generation === generation;
    },
    ensureLoaded,
    invalidate() {
      // 插件包写入前发出的请求不能再提交结果。
      generation++;
    },
  };
}

const catalogs = new WeakMap<object, ReturnType<typeof createCatalog>>();

export function skillsCatalogFor(bridge: CatalogBridge) {
  let catalog = catalogs.get(bridge);
  if (!catalog) {
    catalog = createCatalog(bridge);
    catalogs.set(bridge, catalog);
  }
  return catalog;
}

export function invalidateSkillsCatalog(bridge: object) {
  catalogs.get(bridge)?.invalidate();
}
