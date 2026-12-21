import { installMockTransport } from '$lib/appServer/runtime/dispatcher';
import Controls from '$lib/components/debug/MockControls.svelte';
import DirectoryPicker from '$lib/components/debug/MockSystemDirectoryPicker.svelte';
import { MockBridgeImpl } from '../mock';
import { createMockSystemDirectoryPicker } from './files/mockSystemDirectoryPicker.svelte';
import { withMockPlatformToolExamples } from './fixtures/platformToolExamples';

export type AppMock = ReturnType<typeof startMock>;

export function startMock() {
  const directoryPicker = createMockSystemDirectoryPicker();
  installMockTransport((publish, notify, readSelection) =>
    new MockBridgeImpl(
      ({ sessions }) => publish(sessions),
      notify,
      'workspace-demo',
      readSelection,
      directoryPicker.request,
    ),
  );
  return { Controls, DirectoryPicker, directoryPicker, withMockPlatformToolExamples };
}
