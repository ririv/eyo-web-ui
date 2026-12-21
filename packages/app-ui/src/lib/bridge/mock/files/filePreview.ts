import type { WorkspacePreviewDescriptor } from '@ririv/app-plugin-runtime';
import pdfUrl from '../assets/preview.pdf?url&inline';
import wordUrl from '../assets/preview.docx?url&inline';
import longWordUrl from '../assets/preview-100-pages.docx?url&inline';
import excelUrl from '../assets/preview.xlsx?url&inline';
import powerPointUrl from '../assets/preview.pptx?url&inline';
import photoUrl from '../assets/example-photo.jpg?url';

const files = {
  'example-photo.jpg': { kind: 'image', mimeType: 'image/jpeg', url: photoUrl },
  'preview.svg': {
    kind: 'svg', mimeType: 'image/svg+xml',
    content: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 80"><rect width="120" height="80" rx="12" fill="#304c9e"/><circle cx="60" cy="40" r="23" fill="#cde4ff"/></svg>',
  },
  'preview.csv': { kind: 'text', mimeType: 'text/csv', content: '项目,数量\n绘图,3\n文档,2\n' },
  'preview.md': { kind: 'text', mimeType: 'text/markdown', content: '# 文件预览\n\n这是用来验证内置预览插件的示例。' },
  'preview.pdf': { kind: 'pdf', mimeType: 'application/pdf', url: pdfUrl },
  'preview.docx': { kind: 'binary', mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', url: wordUrl },
  'preview-100-pages.docx': { kind: 'binary', mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', url: longWordUrl },
  'preview.xlsx': { kind: 'binary', mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', url: excelUrl },
  'preview.pptx': { kind: 'binary', mimeType: 'application/vnd.openxmlformats-officedocument.presentationml.presentation', url: powerPointUrl },
} as const;

export const mockPreviewFiles = Object.keys(files);
export const MOCK_OUTSIDE_PREVIEW_PATH = '/sdcard/Folders/Downloads/preview.pdf';
export const MOCK_OUTSIDE_IMAGE_PATH = '/sdcard/Folders/Downloads/example-photo.jpg';

export function openMockLocalPreview(path: string): WorkspacePreviewDescriptor | null {
  if (path === MOCK_OUTSIDE_PREVIEW_PATH) return openMockPreview('preview.pdf');
  if (path === MOCK_OUTSIDE_IMAGE_PATH) {
    return {
      displayName: 'example-photo.jpg', url: photoUrl, mimeType: 'image/jpeg', kind: 'image',
      contextMode: 'single-file', size: null, charset: null, etag: null, supportsRange: false,
    };
  }
  return null;
}

export function openMockPreview(fileName: string): WorkspacePreviewDescriptor | null {
  if (!Object.hasOwn(files, fileName)) return null;
  const file = files[fileName as keyof typeof files];
  const { kind, mimeType } = file;
  if ('url' in file) {
    return {
      displayName: fileName, url: file.url, mimeType, kind, contextMode: 'single-file',
      size: null, charset: null, etag: null, supportsRange: false,
    };
  }
  const { content } = file;
  return {
    displayName: fileName, url: `data:${mimeType};charset=utf-8,${encodeURIComponent(content)}`,
    mimeType, kind, contextMode: 'single-file', size: new TextEncoder().encode(content).byteLength,
    charset: 'utf-8', etag: null, supportsRange: false,
  };
}
