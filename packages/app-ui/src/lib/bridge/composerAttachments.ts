import type { BridgeClient } from '$lib/appServer';
import { importComposerFile } from './importComposerFile';
import { isMobileWebView } from '$lib/appServer/runtime/dispatcher';
import { isMock } from './mockMode';
import { callMobilePlatform, type PickComposerAttachmentParams } from './mobilePlatformRpc';
import * as m from '$lib/paraglide/messages.js';

export type ComposerAttachmentSource = 'photos' | 'capture' | 'file';
export type ComposerCloudDownloadStatus =
  | { status: 'ready' }
  | { status: 'downloading'; percent?: number }
  | { status: 'failed'; reason: 'offline' | 'unavailable' | 'system' };
export type ComposerCloudAvailability = ComposerCloudDownloadStatus | { status: 'unknown' };
export type PickedAttachment =
  | { type: 'image'; name: string; url: string }
  | { type: 'file'; name: string; path: string; cloud?: ComposerCloudAvailability };
export type ComposerCloudStatusReader = (path: string) => Promise<ComposerCloudDownloadStatus>;

export class ComposerAttachmentUnavailable extends Error {
  constructor(readonly reason: 'cameraUnavailable' | 'cameraRestricted' | 'fileReferenceUnavailable') {
    super(reason);
  }
}

async function pickOnMobile(bridge: BridgeClient, source: ComposerAttachmentSource) {
  const params: PickComposerAttachmentParams = source === 'capture' ? {
    source,
    permissionCopy: {
      deniedTitle: m.input_camera_denied_title(),
      deniedMessage: m.input_camera_denied_message(),
      openSettings: m.input_camera_open_settings(),
      close: m.common_close(),
    },
  } : { source };
  const result = await callMobilePlatform(bridge, 'pickComposerAttachments', params);
  switch (result?.type) {
    case 'picked':
      if (!Array.isArray(result.attachments)) throw new Error('移动宿主没有返回附件列表');
      return result.attachments;
    case 'cancelled': return [];
    case 'cameraUnavailable':
    case 'cameraRestricted':
    case 'fileReferenceUnavailable':
      throw new ComposerAttachmentUnavailable(result.type);
    default: throw new Error('移动附件选择接口返回无效结果');
  }
}

const imageTypes = new Set(['image/jpeg', 'image/png', 'image/gif', 'image/webp']);

function readPhoto(file: File): Promise<PickedAttachment> {
  if (!imageTypes.has(file.type) || file.size === 0 || file.size > 10_000_000)
    throw new Error('Unsupported image');
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result !== 'string') return reject(new Error('Invalid image'));
      resolve({ type: 'image', url: reader.result, name: file.name });
    };
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
}

function chooseFiles(input: HTMLInputElement): Promise<File[]> {
  return new Promise((resolve) => {
    function finish(files: File[]) {
      input.onchange = input.oncancel = null;
      input.value = '';
      resolve(files);
    }
    input.onchange = () => finish(Array.from(input.files ?? []));
    input.oncancel = () => finish([]);
    // 必须在点击事件内同步打开，保留浏览器要求的用户激活。
    input.click();
  });
}

export async function pickComposerAttachments(
  bridge: BridgeClient,
  source: ComposerAttachmentSource,
  input: HTMLInputElement,
  onError: () => void,
): Promise<readonly PickedAttachment[]> {
  // 真机按 WebView 宿主而非 SSH 或远程机器的平台选路；仅 Mock 可预览不同平台。
  if (isMobileWebView() || (isMock && ['android', 'ios'].includes(bridge.getPlatformOs()))) {
    return pickOnMobile(bridge, source);
  }
  const files = await chooseFiles(input);
  const attachments: PickedAttachment[] = [];
  let failed = false;
  for (const file of files) {
    try {
      attachments.push(await (source === 'file' ? importComposerFile(bridge, file) : readPhoto(file)));
    } catch {
      failed = true;
    }
  }
  if (failed) onError();
  return attachments;
}
