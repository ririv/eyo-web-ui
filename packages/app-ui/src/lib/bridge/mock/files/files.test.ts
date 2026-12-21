import { useMockBridgeTimers } from '../testSetup';
import { describe, expect, it } from 'vitest';
import type {
  AppServerFsReadDirectoryResponse,
  AppServerFsReadFileResponse,
} from '@ririv/codex-api';
import { MockBridgeImpl } from '..';
import type { DirectoryListing } from '../../../appServer/api/config';
import methods from '../../mobilePlatformMethods.generated';
import { MOCK_DICTIONARY_FOLDER } from './files';

describe('Mock · 目录、技能与用户指令', () => {
  useMockBridgeTimers();

  it.each([null, 'local:termux', 'ssh:demo-profile'])(
    '目录 Mock 可以浏览 %s 的整棵树并返回上级',
    async (environmentId) => {
      const bridge = new MockBridgeImpl(() => {});
      const read = (path?: string) =>
        bridge.callV2<DirectoryListing>('ext/fs/readDirectory', { environmentId, path });
      const initial = await read();
      let ancestor = initial;
      while (ancestor.parent !== null) {
        ancestor = await read(ancestor.parent);
      }
      expect(ancestor.path).toBe('/');
      const queue = [ancestor];
      const visited = new Set<string>();
      while (queue.length > 0) {
        const listing = queue.shift()!;
        expect(visited.has(listing.path)).toBe(false);
        visited.add(listing.path);
        for (const entry of listing.entries.filter((entry) => entry.isDirectory)) {
          const childPath = `${listing.path === '/' ? '' : listing.path}/${entry.fileName}`;
          const child = await read(childPath);
          expect(child.parent).toBe(listing.path);
          queue.push(child);
        }
      }
      expect(visited.has(initial.path)).toBe(true);
      await expect(read('/missing-directory')).rejects.toThrow('Mock 目录不存在');
    },
  );

  it('目录 Mock 不用扩展名猜测文件类型', async () => {
    const bridge = new MockBridgeImpl(() => {});
    const read = (path: string) =>
      bridge.callV2<DirectoryListing>('ext/fs/readDirectory', { environmentId: null, path });
    expect((await read('/sdcard/Folders/Projects/infinity/web-ui')).entries).toContainEqual({
      fileName: 'LICENSE',
      isDirectory: false,
      isFile: true,
    });
    expect((await read('/sdcard/Folders/Projects/playground')).entries).toContainEqual({
      fileName: '.config',
      isDirectory: true,
      isFile: false,
    });
    expect((await read('/sdcard/Folders/Projects/playground/.config')).entries).toEqual([]);
  });

  it('模拟系统选中的目录能由本机执行器读取', async () => {
    const path = '/sdcard/Folders/Downloads';
    const bridge = new MockBridgeImpl(() => {}, undefined, undefined, undefined, async () => path);
    expect(bridge.supportsSystemDirectoryPicker()).toBe(true);
    await expect(bridge.callV2('i-platform/pickDirectory')).resolves.toEqual({ path });
    const listing = await bridge.callV2<DirectoryListing>('ext/fs/readDirectory', {
      environmentId: null, path,
    });
    expect(listing.path).toBe(path);
  });

  it('模拟用户取消目录选择时，平台 RPC 返回空路径', async () => {
    const bridge = new MockBridgeImpl(() => {}, undefined, undefined, undefined, async () => null);
    await expect(bridge.callV2('i-platform/pickDirectory')).resolves.toEqual({ path: null });
  });

  it('词典只使用所选本机目录中的词条，取消选择不改变词典库', async () => {
    let selection: string | null = '/sdcard/Folders/Downloads';
    const bridge = new MockBridgeImpl(() => {}, undefined, undefined, undefined, async () => selection);
    const list = () => bridge.callV2(methods.dictionaryRequest, { type: 'list' });
    const choose = () => bridge.callV2(methods.dictionaryChooseLibrary);
    await expect(list()).resolves.toMatchObject({ directory: MOCK_DICTIONARY_FOLDER });
    await expect(choose()).resolves.toEqual({ type: 'selected' });
    await expect(list()).resolves.toEqual({ type: 'catalog', directory: selection, dictionaries: [] });
    await expect(bridge.callV2(methods.dictionaryRequest, { type: 'lookup', id: 'mock-reference', term: 'Transformer' }))
      .resolves.toEqual({ type: 'unavailable' });
    selection = null;
    await expect(choose()).resolves.toEqual({ type: 'cancelled' });
    await expect(list()).resolves.toMatchObject({ directory: '/sdcard/Folders/Downloads', dictionaries: [] });
    selection = MOCK_DICTIONARY_FOLDER;
    await expect(choose()).resolves.toEqual({ type: 'selected' });
    await expect(list()).resolves.toMatchObject({
      directory: MOCK_DICTIONARY_FOLDER,
      dictionaries: [expect.objectContaining({ id: 'mock-reference' }), expect.objectContaining({ id: 'mock-technical' })],
    });
  });

  it('技能夹具区分界面短描述与规范描述且不填充旧短描述字段', async () => {
    const bridge = new MockBridgeImpl(() => {});

    const response = await bridge.skillsList();
    const skill = response.data[0]?.skills.find((entry) => entry.name === 'python-transformer');

    expect(skill).toBeDefined();
    expect(skill?.interface?.shortDescription).toBe('使用 NumPy 编写 Transformer');
    expect(skill?.description).toBe('为 Transformer 与 NumPy 相关任务提供实现、调试和验证指导。');
    expect(skill?.shortDescription).toBeUndefined();
  });

  it('模拟词头搜索只返回当前选中的词典并保留同名词条', async () => {
    const bridge = new MockBridgeImpl(() => {});
    const search = (ids: string[]) => bridge.callV2(methods.dictionaryRequest, { type: 'search', ids, query: 'tok' });
    await expect(search(['mock-technical', 'mock-reference'])).resolves.toEqual({
      type: 'searchResults', hits: [
        { dictionaryId: 'mock-technical', dictionaryTitle: 'Technical Glossary Demo', headword: 'Token' },
        { dictionaryId: 'mock-reference', dictionaryTitle: 'AI Terms Demo', headword: 'Token' },
      ],
    });
    await expect(search(['mock-reference'])).resolves.toMatchObject({ hits: [{ dictionaryId: 'mock-reference' }] });
  });

  it('切换到用户指令 override 调试场景', async () => {
    const bridge = new MockBridgeImpl(() => {});
    const codexHome = '/sdcard/Folders/.codex';
    const overridePath = `${codexHome}/AGENTS.override.md`;

    await bridge.callV2('i-mock/userInstructions/set', { source: 'override' });
    const directory = await bridge.callV2<AppServerFsReadDirectoryResponse>('fs/readDirectory', {
      path: codexHome,
    });
    expect(directory.entries.map((entry) => entry.fileName)).toEqual([
      'AGENTS.md',
      'AGENTS.override.md',
    ]);

    const file = await bridge.callV2<AppServerFsReadFileResponse>('fs/readFile', {
      path: overridePath,
    });
    expect(
      new TextDecoder().decode(Uint8Array.from(atob(file.dataBase64), (c) => c.charCodeAt(0))),
    ).toContain('覆盖指令');
  });
});
