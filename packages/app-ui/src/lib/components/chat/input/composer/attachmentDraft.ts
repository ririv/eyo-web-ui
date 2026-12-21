import { SvelteMap } from 'svelte/reactivity';
import { randomId } from '@ririv/shared-kit';

import type { BridgeClient } from '$lib/appServer';
import {
  pickComposerAttachments,
  ComposerAttachmentUnavailable,
  type ComposerAttachmentSource,
  type ComposerCloudAvailability,
  type ComposerCloudStatusReader,
  type PickedAttachment,
} from '$lib/bridge/composerAttachments';
import * as m from '$lib/paraglide/messages.js';
import { sharedMessageStore } from '$lib/stores/sharedMessageStore.svelte';

export type DraftAttachment = PickedAttachment & { id: string };
type DraftFile = Extract<DraftAttachment, { type: 'file' }>;
const drafts = new SvelteMap<string, readonly DraftAttachment[]>();

/** Keeps picked attachments with their original composer through session switches and send receipts. */
export function createComposerAttachments(bridge: BridgeClient, getKey: () => string, isLocal: () => boolean) {
  function add(key: string, picked: readonly PickedAttachment[]) {
    if (!picked.length) return;
    drafts.set(key, [...(drafts.get(key) ?? []), ...picked.map((item) => ({ ...item, id: randomId() }))]);
  }

  function clear(key: string, ids: ReadonlySet<string>) {
    const previous = drafts.get(key);
    if (!previous) return;
    const remaining = previous.filter(({ id }) => !ids.has(id));
    if (remaining.length) drafts.set(key, remaining);
    else drafts.delete(key);
  }

  async function refreshCloud(key: string, files: readonly DraftFile[], read: ComposerCloudStatusReader | undefined) {
    const byPath = new Map<string, Promise<ComposerCloudAvailability>>();
    for (const { path } of files) {
      if (!byPath.has(path)) {
        byPath.set(path, (async () => {
          try {
            if (read) return await read(path);
          } catch {
            // 这是查询失败，不能当成文件已就绪，也不等同于 iCloud 下载失败。
          }
          return { status: 'unknown' };
        })());
      }
    }
    const statuses = new Map(await Promise.all(files.map(async (file) =>
      [file, await byPath.get(file.path)!] as const,
    )));
    const previous = drafts.get(key);
    if (!previous?.some((item) => item.type === 'file' && statuses.has(item))) return;
    // 对象标识和草稿键同时匹配，晚到的查询不能写回已移除或已刷新的附件。
    drafts.set(key, previous.map((item) => {
      const cloud = item.type === 'file' ? statuses.get(item) : undefined;
      return cloud && item.type === 'file' ? { ...item, cloud } : item;
    }));
  }

  return {
    get attachments() {
      return drafts.get(getKey()) ?? [];
    },
    async pick(source: ComposerAttachmentSource, input: HTMLInputElement) {
      if (source === 'file' && !isLocal()) {
        sharedMessageStore.error(m.input_file_local_only());
        return;
      }
      const key = getKey();
      const onReadError = () => sharedMessageStore.error(
        source === 'file' ? m.input_file_upload_failed() : m.input_photo_read_failed(),
      );
      try {
        const picked = await pickComposerAttachments(bridge, source, input, onReadError);
        add(key, picked);
      } catch (error) {
        if (error instanceof ComposerAttachmentUnavailable) {
          const messages = {
            cameraUnavailable: m.input_camera_unavailable,
            cameraRestricted: m.input_camera_restricted,
            fileReferenceUnavailable: m.input_file_reference_unavailable,
          } satisfies Record<ComposerAttachmentUnavailable['reason'], () => string>;
          sharedMessageStore.error(messages[error.reason]());
          return;
        }
        sharedMessageStore.error(source === 'file' ? m.input_file_import_failed()
          : source === 'capture' ? m.input_camera_failed() : m.input_photo_read_failed());
      }
    },
    remove(id: string) {
      clear(getKey(), new Set([id]));
    },
    add,
    refreshCloud,
    clearSent: clear,
  };
}
