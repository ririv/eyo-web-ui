// @vitest-environment jsdom
import { readFile } from 'node:fs/promises';
import { strToU8, zipSync } from 'fflate';
import { describe, expect, it, vi } from 'vitest';
import { OfficePreviewLimit, readOfficePackage, validateOfficePackage } from './officePackage';

describe('Office 文件包验证', () => {
  it.each(['docx', 'xlsx', 'pptx'] as const)('接受真实 %s 预览样例', async (format) => {
    const url = new URL('../../../../app-ui/src/lib/bridge/mock/assets/preview.' + format, import.meta.url);
    const bytes = Uint8Array.from(await readFile(url));
    expect(() => validateOfficePackage(bytes, format)).not.toThrow();
  });

  it('拒绝会导致稀疏表格大规模补空的行号', () => {
    const spreadsheet = zipSync({
      '[Content_Types].xml': strToU8('<Types/>'),
      'xl/workbook.xml': strToU8('<workbook/>'),
      'xl/worksheets/sheet1.xml': strToU8('<worksheet><sheetData><row r="&#49;048576"/></sheetData></worksheet>'),
    });
    expect(() => validateOfficePackage(spreadsheet, 'xlsx')).toThrow(OfficePreviewLimit);
  });

  it('分块报告 Office 文件的实际到达字节，完整接收后才交给引擎', async () => {
    const bytes = zipSync({
      '[Content_Types].xml': strToU8('<Types/>'),
      'word/document.xml': strToU8('<document/>'),
    });
    let stream!: ReadableStreamDefaultController<Uint8Array>;
    const response = new Response(new ReadableStream({ start(controller) { stream = controller; } }), {
      headers: { 'Content-Length': String(bytes.length) },
    });
    const fetch = vi.spyOn(globalThis, 'fetch').mockResolvedValue(response);
    const onProgress = vi.fn();
    const finished = vi.fn();
    try {
      const pending = readOfficePackage('/preview.docx', 'docx', new AbortController().signal, onProgress)
        .then((downloaded) => { finished(); return downloaded; });
      stream.enqueue(bytes.slice(0, 10));
      await vi.waitFor(() => expect(onProgress).toHaveBeenLastCalledWith({
        type: 'known', received: 10, total: bytes.length,
      }));
      expect(finished).not.toHaveBeenCalled();
      stream.enqueue(bytes.slice(10));
      stream.close();
      expect(await pending).toEqual(bytes);
    } finally {
      fetch.mockRestore();
    }
  });
});
