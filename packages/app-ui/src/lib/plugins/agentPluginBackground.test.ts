import { get } from 'svelte/store';
import { expect, it, vi } from 'vitest';
import { createAgentPluginBackground } from './agentPluginBackground';

const id = 'landscape@infinity-local';
const image = {
  features: { hasSkills: false, hasMcp: false, hasBackground: true },
  background: { mimeType: 'image/png', base64: 'AAAA' },
};

function fixture() {
  const storage = new Map<string, string>();
  const packages = {
    list: vi.fn(async () => [{ id, name: 'landscape', enabled: true }]),
    inspect: vi.fn(async () => image),
  };
  const decode = vi.fn(async (_url: string) => {});
  const create = () =>
    createAgentPluginBackground(
      packages,
      {
        getItem: (key) => storage.get(key) ?? null,
        setItem: (key, value) => {
          storage.set(key, value);
        },
        removeItem: (key) => {
          storage.delete(key);
        },
      },
      () => 'test',
      decode,
    );
  return { packages, create, decode };
}

it('安装并启用不自动应用；选择后按当前宿主恢复，停用清除选择', async () => {
  const { packages, create } = fixture();
  const first = create();
  await first.refresh();
  expect(get(first)).toEqual({ type: 'none' });
  expect(packages.inspect).not.toHaveBeenCalled();
  await first.select(id);
  expect(get(first)).toMatchObject({ type: 'image', id });
  const restored = create();
  await restored.refresh();
  expect(get(restored)).toEqual(get(first));
  packages.list.mockResolvedValue([{ id, name: 'landscape', enabled: false }]);
  await restored.refresh();
  expect(get(restored)).toEqual({ type: 'none' });
  packages.list.mockResolvedValue([{ id, name: 'landscape', enabled: true }]);
  await restored.refresh();
  expect(get(restored)).toEqual({ type: 'none' });
});

it('图片解码失败时不保存为背景', async () => {
  const { create, decode } = fixture();
  const controller = create();
  decode.mockRejectedValue(new Error('损坏图片'));
  await expect(controller.select(id)).rejects.toThrow('损坏图片');
  expect(get(controller)).toEqual({ type: 'none' });
  await controller.refresh();
  expect(decode).toHaveBeenCalledTimes(1);
});
