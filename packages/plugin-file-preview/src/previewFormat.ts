import type { FilePreviewRequest } from '@ririv/app-plugin-runtime';
import type { OfficeFormat } from './components/office/officePackage';

export function isOfficeFormat(format: string): format is OfficeFormat {
  return format === 'docx' || format === 'xlsx' || format === 'pptx';
}

const officeMimeTypes = new Map([
  ['application/vnd.openxmlformats-officedocument.wordprocessingml.document', 'docx'],
  ['application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'xlsx'],
  ['application/vnd.openxmlformats-officedocument.presentationml.presentation', 'pptx'],
] as const);

export function previewFormat({ file, fileName, intent }: FilePreviewRequest) {
  if (intent === 'source') return file.kind === 'text' || file.kind === 'svg' ? 'code' : 'unsupported';
  if (file.kind === 'binary') {
    for (const [mime, format] of officeMimeTypes) {
      if (file.mimeType === mime) return format;
    }
    const extension = /\.(docx|xlsx|pptx)$/i.exec(fileName)?.[1].toLowerCase();
    if (extension && isOfficeFormat(extension)) return extension;
  }
  switch (file.kind) {
    case 'pdf': case 'image': case 'svg': case 'video': case 'audio':
      return file.kind;
    case 'text': {
      if (file.mimeType === 'text/html') return 'html';
      const name = fileName.toLowerCase();
      if (name.endsWith('.md') || name.endsWith('.markdown')) return 'markdown';
      if (name.endsWith('.csv')) return 'csv';
      if (name.endsWith('.tsv')) return 'tsv';
      return 'code';
    }
    default: return 'unsupported';
  }
}
