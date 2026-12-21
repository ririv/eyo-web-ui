import { describe, expect, it } from 'vitest';
import type { BridgeClient } from '$lib/appServer';
import { MentionCandidatesController } from './mentionCandidatesController.svelte';

type Deferred<T> = {
  promise: Promise<T>;
  resolve: (value: T) => void;
};

function deferred<T>(): Deferred<T> {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((next) => {
    resolve = next;
  });
  return { promise, resolve };
}

function fileResponse(path: string) {
  return {
    files: [
      {
        root: '/workspace',
        path,
        match_type: 'file' as const,
        file_name: path,
        score: 100,
        indices: null,
      },
    ],
  };
}

function skillOption(name: string) {
  return {
    name,
    path: `/skills/${name}`,
    displayName: name,
    description: `${name} description`,
    iconSrc: null,
    brandColor: null,
  };
}

describe('MentionCandidatesController 技能候选状态', () => {
  it('技能名和显示名按前缀匹配，不因描述或名称中含有变量而弹出', () => {
    const controller = new MentionCandidatesController({} as BridgeClient);
    controller.skillOptions = [{ ...skillOption('latex'), displayName: '公式', description: 'x' }];
    controller.sync({ query: 'x' }, null, null);
    expect(controller.isSkillOpen).toBe(false);
    controller.sync({ query: 'lat' }, null, null);
    expect(controller.isSkillOpen).toBe(true);
    controller.sync({ query: '公' }, null, null);
    expect(controller.isSkillOpen).toBe(true);
  });

  it('查询变化后回到首项，同一查询的刷新保留指针高亮', () => {
    const controller = new MentionCandidatesController({} as BridgeClient);
    controller.skillOptions = [skillOption('alpha'), skillOption('beta'), skillOption('gamma')];

    controller.sync({ query: '' }, null, null);
    controller.pointSkill(2);
    controller.sync({ query: '' }, null, null);
    expect(controller.highlightedSkillIndex).toBe(2);
    expect(controller.skillHighlightSource).toBe('pointer');

    controller.sync({ query: 'a' }, null, null);
    expect(controller.highlightedSkillIndex).toBe(0);
    expect(controller.skillHighlightSource).toBe('keyboard');
  });
});

describe('MentionCandidatesController 文件候选状态', () => {
  it('切换查询后不会继续暴露上一轮结果', async () => {
    const first = deferred<ReturnType<typeof fileResponse>>();
    const second = deferred<ReturnType<typeof fileResponse>>();
    const requests = [first, second];
    const bridge = {
      fuzzyFileSearch: () => requests.shift()!.promise,
    } as unknown as BridgeClient;
    const controller = new MentionCandidatesController(bridge);

    controller.sync(null, { query: 'old' }, '/workspace');
    first.resolve(fileResponse('old.ts'));
    await first.promise;
    await Promise.resolve();
    expect(controller.fileOptions.map((file) => file.path)).toEqual(['old.ts']);

    controller.sync(null, { query: 'new' }, '/workspace');
    expect(controller.isFileSearchLoading).toBe(true);
    expect(controller.fileOptions).toEqual([]);
    expect(controller.confirmActive(null, { query: 'new' })).toBeNull();

    second.resolve(fileResponse('new.ts'));
    await second.promise;
    await Promise.resolve();
    expect(controller.fileOptions.map((file) => file.path)).toEqual(['new.ts']);
  });

  it('过期请求完成时不会覆盖当前查询', async () => {
    const first = deferred<ReturnType<typeof fileResponse>>();
    const second = deferred<ReturnType<typeof fileResponse>>();
    const requests = [first, second];
    const bridge = {
      fuzzyFileSearch: () => requests.shift()!.promise,
    } as unknown as BridgeClient;
    const controller = new MentionCandidatesController(bridge);

    controller.sync(null, { query: 'first' }, '/workspace');
    controller.sync(null, { query: 'second' }, '/workspace');
    first.resolve(fileResponse('first.ts'));
    await first.promise;
    await Promise.resolve();
    expect(controller.fileQuery).toBe('second');
    expect(controller.fileOptions).toEqual([]);

    second.resolve(fileResponse('second.ts'));
    await second.promise;
    await Promise.resolve();
    expect(controller.fileOptions.map((file) => file.path)).toEqual(['second.ts']);
  });

  it('加载中或没有候选项时不会吞掉回车', () => {
    const pending = deferred<ReturnType<typeof fileResponse>>();
    const bridge = {
      fuzzyFileSearch: () => pending.promise,
    } as unknown as BridgeClient;
    const controller = new MentionCandidatesController(bridge);

    controller.sync(null, { query: 'missing' }, '/workspace');
    expect(controller.handleKey('Enter')).toEqual({ handled: false });
    expect(controller.handleKey('Tab')).toEqual({ handled: false });
    expect(controller.handleKey('Escape')).toEqual({ handled: true });
    expect(controller.isFileOpen).toBe(false);
  });

  it('搜索失败和没有匹配项是两个不同状态', async () => {
    const bridge = {
      fuzzyFileSearch: () => Promise.reject(new Error('搜索不可用')),
    } as unknown as BridgeClient;
    const controller = new MentionCandidatesController(bridge);

    controller.sync(null, { query: 'missing' }, '/workspace');
    await Promise.resolve();
    await Promise.resolve();

    expect(controller.hasFileSearchFailed).toBe(true);
    expect(controller.isFileSearchLoading).toBe(false);
    expect(controller.fileOptions).toEqual([]);
  });
});
