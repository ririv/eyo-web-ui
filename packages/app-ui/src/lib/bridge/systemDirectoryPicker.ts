export const SYSTEM_DIRECTORY_PICKER_AVAILABILITY = 'host/systemDirectoryPickerAvailability';

let portAvailability: boolean | undefined;

export function resetSystemDirectoryPickerAvailability() {
  portAvailability = undefined;
}

export function applySystemDirectoryPickerAvailability(params: Record<string, unknown>) {
  if (typeof params.available !== 'boolean') throw new Error('系统目录选择器能力声明无效');
  portAvailability = params.available;
}

/** The active host declares whether a native picker is connected. Backend OS is not a capability. */
export function supportsSystemDirectoryPicker(): boolean {
  if (portAvailability !== undefined) return portAvailability;
  return typeof window !== 'undefined' && window.codexBridge?.systemDirectoryPicker === true;
}
