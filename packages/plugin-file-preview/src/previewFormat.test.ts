import { describe, expect, it } from 'vitest';
import type { FilePreviewRequest } from '@ririv/app-plugin-runtime';
import { previewFormat } from './previewFormat';

describe('文件预览格式', () => {
  it.each([
    ['svg', 'image/svg+xml', 'drawing.svg', 'preview', 'svg'],
    ['svg', 'image/svg+xml', 'drawing.svg', 'source', 'code'],
    ['text', 'text/csv', 'data.CSV', 'preview', 'csv'],
    ['text', 'text/tab-separated-values', 'data.tsv', 'preview', 'tsv'],
    ['text', 'text/markdown', 'notes.md', 'preview', 'markdown'],
    ['text', 'text/html', 'notes.html', 'preview', 'html'],
    ['text', 'text/html', 'notes.html', 'source', 'code'],
    ['text', 'text/plain', 'app.ts', 'preview', 'code'],
    ['pdf', 'application/pdf', 'report.pdf', 'preview', 'pdf'],
    ['image', 'image/png', 'figure.png', 'preview', 'image'],
    ['audio', 'audio/mpeg', 'song.mp3', 'preview', 'audio'],
    ['video', 'video/mp4', 'video.mp4', 'preview', 'video'],
    ['binary', 'application/octet-stream', 'report.DOCX', 'preview', 'docx'],
    ['binary', 'application/octet-stream', 'workbook.xlsx', 'preview', 'xlsx'],
    ['binary', 'application/octet-stream', 'slides.pptx', 'preview', 'pptx'],
    ['binary', 'application/vnd.openxmlformats-officedocument.presentationml.presentation', 'presentation', 'preview', 'pptx'],
    ['binary', 'application/octet-stream', 'slides.ppt', 'preview', 'unsupported'],
    ['binary', 'application/octet-stream', 'slides.pptx', 'source', 'unsupported'],
  ] as const)('%s %s %s %s → %s', (kind, mimeType, fileName, intent, format) => {
    const request: FilePreviewRequest = { file: { kind, mimeType, url: '/preview/example', displayName: fileName }, fileName, intent, text: null };
    expect(previewFormat(request)).toBe(format);
  });
});
