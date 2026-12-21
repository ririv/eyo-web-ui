import { SvelteMap } from 'svelte/reactivity';
import type { BridgeClient } from '$lib/appServer';
import type { ThreadModelSelection } from '$lib/appServer/api/thread';

export type ModelSwitchTarget = Pick<ThreadModelSelection, 'modelProvider' | 'model'>;
type SelectionEdit = { type: 'model'; target: ModelSwitchTarget } | { type: 'options' };
type PendingEdit = { edit: SelectionEdit; settled: Promise<void> };
type Target = string | null;

function createSelectionWrites() {
  // null 是新会话的默认配置，和每个已建立的会话独立。
  const pending = new SvelteMap<Target, PendingEdit>();
  return {
    read: (target: Target) => pending.get(target),
    tryBegin(target: Target, edit: SelectionEdit) {
      if (pending.has(target)) return;
      let complete!: () => void;
      const settled = new Promise<void>((resolve) => { complete = resolve; });
      pending.set(target, { edit, settled });
      return () => {
        pending.delete(target);
        complete();
      };
    },
  };
}

const writesByBridge = new WeakMap<BridgeClient, ReturnType<typeof createSelectionWrites>>();

/** Keep in-flight edits available across composer remounts on the same host. */
export function modelSelectionWritesFor(bridge: BridgeClient) {
  let writes = writesByBridge.get(bridge);
  if (!writes) {
    writes = createSelectionWrites();
    writesByBridge.set(bridge, writes);
  }
  return writes;
}
