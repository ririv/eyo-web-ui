// @vitest-environment jsdom
import { flushSync } from 'svelte';
import { expect, it, vi } from 'vitest';
import { routeV2Notification } from '$lib/appServer/runtime/notification-router';
import { setRootClient, type BridgeRuntimeClient } from '$lib/appServer/runtime/root-client';
import { skillsCatalogFor } from './skillsCatalog.svelte';

it('宿主通知技能变更时，打开的列表重新读取，并保留新快照', async () => {
  const oldRequest = Promise.withResolvers<{ data: [] }>();
  const rendering = {
    name: 'chat-rendering', description: 'Chat rendering', shortDescription: null, enabled: true,
    path: '/bundle/WebUi/frontend-skills/chat-rendering/SKILL.md', scope: 'user' as const,
    interface: { displayName: 'Chat Rendering' },
  };
  const bridge = {
    skillsList: vi.fn()
      .mockReturnValueOnce(oldRequest.promise)
      .mockResolvedValueOnce({ data: [{ cwd: '/workspace', errors: [], skills: [rendering] }] }),
    fsReadFile: vi.fn(),
    getSessionSnapshot: () => null,
  };
  setRootClient(bridge as unknown as BridgeRuntimeClient);
  const catalog = skillsCatalogFor(bridge);
  const oldGeneration = catalog.generation;
  const stale = catalog.ensureLoaded(oldGeneration);
  try {
    routeV2Notification('skills/changed', {});
    flushSync();
    expect(catalog.generation).toBe(oldGeneration + 1);
    await catalog.ensureLoaded(catalog.generation);
    oldRequest.resolve({ data: [] });
    await stale;
    expect(catalog.state).toMatchObject({ type: 'ready', skills: [{ displayName: 'Chat Rendering' }] });
    expect(bridge.skillsList).toHaveBeenCalledTimes(2);
  } finally {
    setRootClient(null);
  }
});
