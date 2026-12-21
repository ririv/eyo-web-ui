import type { WorkspacePreviewOpenParams } from '@ririv/app-plugin-runtime';
import type { DictionaryCommand, DictionaryLibraryReply, DictionaryReply } from '@ririv/plugin-dictionary/contract';
import type { ComposerAttachmentSource, PickedAttachment } from './composerAttachments';
import methods from './mobilePlatformMethods.generated';

type Procedure<Params, Result> = { readonly params: Params; readonly result: Result };

export type CameraPermissionCopy = {
  deniedTitle: string;
  deniedMessage: string;
  openSettings: string;
  close: string;
};

export type PickComposerAttachmentParams =
  | { source: Exclude<ComposerAttachmentSource, 'capture'> }
  | { source: 'capture'; permissionCopy: CameraPermissionCopy };

export type PickComposerAttachmentResult =
  | { type: 'picked'; attachments: readonly PickedAttachment[] }
  | { type: 'cancelled' }
  | { type: 'cameraUnavailable' }
  | { type: 'cameraRestricted' }
  | { type: 'fileReferenceUnavailable' };

/** Required on both mobile hosts. The method path and native enum cases derive from these keys. */
export interface MobilePlatformRpc {
  openBrowser: Procedure<{ url: string }, unknown>;
  openAuthorizationUrl: Procedure<{ url: string; loginId?: string; waitForClose?: true }, unknown>;
  pickDirectory: Procedure<undefined, unknown>;
  fsList: Procedure<{ rootPath: string; maxEntries?: number }, unknown>;
  previewOpen: Procedure<WorkspacePreviewOpenParams, unknown>;
  pickComposerAttachments: Procedure<PickComposerAttachmentParams, PickComposerAttachmentResult>;
  dictionaryRequest: Procedure<DictionaryCommand, DictionaryReply>;
  dictionaryChooseLibrary: Procedure<undefined, DictionaryLibraryReply>;
}

export function callMobilePlatform<Key extends keyof MobilePlatformRpc>(
  client: { rpc<Result>(method: string, params?: Record<string, unknown>): Promise<Result> },
  method: Key,
  params: MobilePlatformRpc[Key]['params'],
): Promise<MobilePlatformRpc[Key]['result']> {
  return client.rpc<MobilePlatformRpc[Key]['result']>(methods[method], params);
}
