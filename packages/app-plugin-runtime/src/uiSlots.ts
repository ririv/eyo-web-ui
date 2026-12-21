import { Context, Service } from '@deepseek-ai/cordis';
import {
  UI_SLOT_DEFINITIONS,
  UiSlot,
  type AppPluginServiceKey,
  type UiKeyedSlotName,
  type UiListSlotEntry,
  type UiListSlotEntryReference,
  type UiListSlotMove,
  type UiListSlotName,
  type UiListSlotOrder,
  type UiSlotName,
  type UiSlotRegistration,
} from './types';

export type AppPluginIdentity = Readonly<{
  pluginId: string;
  provides: readonly AppPluginServiceKey[];
}>;

declare module '@deepseek-ai/cordis' {
  interface Context {
    uiSlots: UiSlotService;
    appPluginIdentity?: AppPluginIdentity;
  }
}

type UiSlotListener = () => void;

const declaredSlotNames = new Set<UiSlotName>(
  UI_SLOT_DEFINITIONS.map((definition) => definition.name),
);
const listSlotNames = new Set<UiSlotName>(
  UI_SLOT_DEFINITIONS.filter((definition) => definition.kind === 'list').map(
    (definition) => definition.name,
  ),
);

function listEntryKey(reference: UiListSlotEntryReference): string {
  return JSON.stringify([reference.pluginId, reference.entryId]);
}

export class UiSlotService extends Service {
  private readonly entries = new Map<UiSlotName, Map<string, UiSlotRegistration>>();
  private readonly listOrders = new Map<UiListSlotName, UiListSlotEntryReference[]>();
  private readonly listeners = new Set<UiSlotListener>();

  constructor(context: Context, initialOrder: UiListSlotOrder = {}) {
    super(context, 'uiSlots');
    for (const [name, references] of Object.entries(initialOrder)) {
      if (!listSlotNames.has(name as UiSlotName)) {
        throw new Error(`列表 Slot 顺序包含非列表 Slot：${name}`);
      }
      if (!Array.isArray(references)) {
        throw new Error(`列表 Slot 顺序必须是数组：${name}`);
      }
      const seen = new Set<string>();
      const order = references.map((reference) => {
        if (!reference.pluginId || !reference.entryId) {
          throw new Error(`列表 Slot 顺序包含空身份：${name}`);
        }
        const key = listEntryKey(reference);
        if (seen.has(key)) throw new Error(`列表 Slot 顺序包含重复条目：${name}:${key}`);
        seen.add(key);
        return Object.freeze({ ...reference });
      });
      this.listOrders.set(name as UiListSlotName, order);
    }
  }

  register<Name extends UiSlotName>(owner: Context, registration: UiSlotRegistration<Name>): void {
    if (!declaredSlotNames.has(registration.name)) {
      throw new Error(`界面 Slot 未声明：${registration.name}`);
    }
    if (registration.name === UiSlot.StartupVisual && registration.id !== UiSlot.StartupVisual) {
      throw new Error('启动画面 Slot 的条目 ID 必须是 startup.visual');
    }
    const identity = this.requirePluginIdentity(owner, registration.name);
    const listReference = listSlotNames.has(registration.name)
      ? Object.freeze({ pluginId: identity.pluginId, entryId: registration.id })
      : null;
    const entryId = listReference ? listEntryKey(listReference) : registration.id;

    owner.effect(
      () => {
        let slotEntries = this.entries.get(registration.name);
        if (!slotEntries) {
          slotEntries = new Map();
          this.entries.set(registration.name, slotEntries);
        }
        if (slotEntries.has(entryId)) {
          throw new Error(`界面 Slot 条目重复：${registration.name}:${registration.id}`);
        }

        slotEntries.set(entryId, registration);
        if (listReference) {
          const name = registration.name as UiListSlotName;
          const order = this.listOrders.get(name) ?? [];
          if (!order.some((reference) => listEntryKey(reference) === entryId)) {
            this.listOrders.set(name, [...order, listReference]);
          }
        }
        this.notify();

        return () => {
          if (slotEntries.get(entryId) !== registration) return;
          slotEntries.delete(entryId);
          if (slotEntries.size === 0) this.entries.delete(registration.name);
          this.notify();
        };
      },
      `uiSlots.register(${JSON.stringify(registration.name)}, ${JSON.stringify(registration.id)})`,
    );
  }

  get<Name extends UiKeyedSlotName>(name: Name, entryId: string): UiSlotRegistration<Name> | null {
    return (this.entries.get(name)?.get(entryId) as UiSlotRegistration<Name> | undefined) ?? null;
  }

  list<Name extends UiListSlotName>(name: Name): UiSlotRegistration<Name>[] {
    return this.listEntries(name).map((entry) => entry.registration);
  }

  listEntries<Name extends UiListSlotName>(name: Name): UiListSlotEntry<Name>[] {
    const entries = this.entries.get(name);
    if (!entries) return [];
    const order = this.listOrders.get(name) ?? [];
    return order.flatMap((reference) => {
      const registration = entries.get(listEntryKey(reference)) as
        | UiSlotRegistration<Name>
        | undefined;
      return registration ? [{ reference, registration }] : [];
    });
  }

  getListOrder(): UiListSlotOrder {
    return Object.freeze(
      Object.fromEntries(
        [...this.listOrders].map(([name, references]) => [
          name,
          Object.freeze(references.map((reference) => Object.freeze({ ...reference }))),
        ]),
      ) as Partial<Record<UiListSlotName, readonly UiListSlotEntryReference[]>>,
    );
  }

  moveListEntry(move: UiListSlotMove): void {
    const order = this.listOrders.get(move.name);
    const activeEntries = this.listEntries(move.name);
    const activeIndex = activeEntries.findIndex(
      ({ reference }) => listEntryKey(reference) === listEntryKey(move.entry),
    );
    if (!order || activeIndex < 0) {
      throw new Error(`列表 Slot 条目不存在：${move.name}:${listEntryKey(move.entry)}`);
    }
    if (
      !Number.isInteger(move.toIndex) ||
      move.toIndex < 0 ||
      move.toIndex >= activeEntries.length
    ) {
      throw new Error(`列表 Slot 目标位置无效：${move.name}:${move.toIndex}`);
    }
    if (activeIndex === move.toIndex) return;

    const nextOrder = [...order];
    const entryIndex = nextOrder.findIndex(
      (reference) => listEntryKey(reference) === listEntryKey(move.entry),
    );
    const [entry] = nextOrder.splice(entryIndex, 1);
    const target = activeEntries[move.toIndex].reference;
    const targetOrderIndex = nextOrder.findIndex(
      (reference) => listEntryKey(reference) === listEntryKey(target),
    );
    const insertionIndex = activeIndex < move.toIndex ? targetOrderIndex + 1 : targetOrderIndex;
    nextOrder.splice(insertionIndex, 0, entry);
    this.listOrders.set(move.name, nextOrder);
    this.notify();
  }

  subscribe(listener: UiSlotListener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private notify(): void {
    for (const listener of this.listeners) listener();
  }

  private requirePluginIdentity(owner: Context, slotName: UiSlotName): AppPluginIdentity {
    if (!owner.appPluginIdentity) {
      throw new Error(`界面 Slot ${slotName} 必须由应用插件运行时注册`);
    }
    return owner.appPluginIdentity;
  }
}
