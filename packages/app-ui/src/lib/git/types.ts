import type { WorkspacePreviewOpenParams } from '@ririv/app-plugin-runtime';

export type WorkspacePreviewDescriptor = {
  url: string;
  displayName: string;
  mimeType: string;
  kind: string;
  contextMode?: 'single-file' | 'directory';
  size: number | null;
  charset: string | null;
  etag: string | null;
  supportsRange: boolean;
};

export type WorkspacePreviewHost = {
  fsList: (params: { rootPath: string; maxEntries?: number }) => Promise<string[]>;
  open: (params: WorkspacePreviewOpenParams) => Promise<WorkspacePreviewDescriptor | null>;
};
