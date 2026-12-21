import {
  UI_SLOT_DEFINITIONS,
  type UiListSlotEntryReference,
  type UiListSlotName,
  type UiListSlotOrder,
} from '@ririv/app-plugin-runtime';

const STORAGE_KEY = 'infinity.background-layer-order';
const listSlotNames = new Set<string>(
  UI_SLOT_DEFINITIONS.filter((definition) => definition.kind === 'list').map(
    (definition) => definition.name,
  ),
);

function parseReference(value: unknown, label: string): UiListSlotEntryReference {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error(`${label} 必须是对象`);
  }
  const record = value as Record<string, unknown>;
  if (
    Object.keys(record).length !== 2 ||
    typeof record.pluginId !== 'string' ||
    record.pluginId.length === 0 ||
    typeof record.entryId !== 'string' ||
    record.entryId.length === 0
  ) {
    throw new Error(`${label} 必须包含非空 pluginId 和 entryId`);
  }
  return Object.freeze({ pluginId: record.pluginId, entryId: record.entryId });
}

export function readUiSlotOrder(): UiListSlotOrder {
  const raw = localStorage.getItem(STORAGE_KEY);
  if (raw === null) return {};
  const value: unknown = JSON.parse(raw);
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error('界面 Slot 顺序必须是对象');
  }

  const result: Partial<Record<UiListSlotName, readonly UiListSlotEntryReference[]>> = {};
  for (const [name, entries] of Object.entries(value)) {
    if (!listSlotNames.has(name)) throw new Error(`界面 Slot 顺序包含非列表 Slot：${name}`);
    if (!Array.isArray(entries)) throw new Error(`界面 Slot 顺序必须是数组：${name}`);
    const references = entries.map((entry, index) =>
      parseReference(entry, `界面 Slot 顺序 ${name}[${index}]`),
    );
    const keys = references.map(({ pluginId, entryId }) => JSON.stringify([pluginId, entryId]));
    if (new Set(keys).size !== keys.length) {
      throw new Error(`界面 Slot 顺序包含重复条目：${name}`);
    }
    result[name as UiListSlotName] = Object.freeze(references);
  }
  return Object.freeze(result);
}

export function writeUiSlotOrder(order: UiListSlotOrder): void {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(order));
}
