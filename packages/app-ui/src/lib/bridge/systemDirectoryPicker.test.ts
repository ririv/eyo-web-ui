// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { BaseClient } from '../appServer/base-client';
import { createConfigApi } from '../appServer/api/config';
import { transportManager } from '../appServer/runtime/dispatcher';
import { resetSystemDirectoryPickerAvailability, SYSTEM_DIRECTORY_PICKER_AVAILABILITY } from './systemDirectoryPicker';

const config = createConfigApi({} as BaseClient);

afterEach(() => {
  resetSystemDirectoryPickerAvailability();
  delete window.codexBridge;
});

describe('系统目录选择器能力', () => {
  it.each(['ios', 'desktop'])('%s 由宿主明确声明，而非由平台名推断', (platform) => {
    window.codexBridge = { platform };
    expect(config.supportsSystemDirectoryPicker()).toBe(false);
    window.codexBridge.systemDirectoryPicker = true;
    expect(config.supportsSystemDirectoryPicker()).toBe(true);
  });

  it('Android 接上和解绑原生选择器后更新能力；端口换代不沿用旧声明', () => {
    function attach() {
      const port = {
        start: vi.fn(), close: vi.fn(), postMessage: vi.fn(),
        onmessage: null as null | ((event: { data: string }) => void),
      };
      transportManager.setPort(port as unknown as MessagePort);
      const receive = port.onmessage!;
      return (available: boolean) => receive({ data: JSON.stringify({
        jsonrpc: '2.0', method: SYSTEM_DIRECTORY_PICKER_AVAILABILITY, params: { available },
      }) });
    }
    const notify = attach();
    expect(config.supportsSystemDirectoryPicker()).toBe(false);
    notify(true);
    expect(config.supportsSystemDirectoryPicker()).toBe(true);
    notify(false);
    expect(config.supportsSystemDirectoryPicker()).toBe(false);
    notify(true);
    const nextNotify = attach();
    expect(config.supportsSystemDirectoryPicker()).toBe(false);
    notify(true);
    expect(config.supportsSystemDirectoryPicker()).toBe(false);
    nextNotify(true);
    expect(config.supportsSystemDirectoryPicker()).toBe(true);
  });
});
