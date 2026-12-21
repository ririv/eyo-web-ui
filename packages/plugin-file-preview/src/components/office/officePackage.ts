import { strFromU8, unzipSync } from 'fflate';
import { consumeWholeFile, type WholeFileDownloadProgress } from '@ririv/shared-kit';

export type OfficeFormat = 'docx' | 'xlsx' | 'pptx';
export class OfficePreviewLimit extends Error {}

const maxDownload = 24 * 1024 * 1024;
const maxExpanded = 96 * 1024 * 1024;
const maxParts = 3000;
const maxSheetXml = 16 * 1024 * 1024;
const maxSheetRows = 20_000;
const maxSheetColumns = 256;
const maxWorkbookCells = 500_000;
const requiredPart: Record<OfficeFormat, string> = {
  docx: 'word/document.xml',
  xlsx: 'xl/workbook.xml',
  pptx: 'ppt/presentation.xml',
};

export async function readOfficePackage(
  url: string,
  format: OfficeFormat,
  signal: AbortSignal,
  onProgress: (progress: WholeFileDownloadProgress) => void,
): Promise<Uint8Array<ArrayBuffer>> {
  const response = await fetch(url, { signal });
  const chunks: Uint8Array[] = [];
  let size = 0;
  await consumeWholeFile(response, (chunk) => {
    size += chunk.byteLength;
    if (size > maxDownload) throw new OfficePreviewLimit();
    chunks.push(chunk);
  }, { signal, onProgress });
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  validateOfficePackage(bytes, format);
  return bytes;
}

export function validateOfficePackage(bytes: Uint8Array, format: OfficeFormat) {
  const names = new Set<string>();
  let expanded = 0;
  // 先检查 ZIP 目录；二进制附件不用为了验证而解包。
  const parts = unzipSync(bytes, {
    filter({ name, originalSize }) {
      expanded += originalSize;
      if (expanded > maxExpanded || names.size >= maxParts) throw new OfficePreviewLimit();
      if (names.has(name)) throw new Error('文档包含重名部件');
      names.add(name);
      const inspectSheet = format === 'xlsx' && name.endsWith('.xml');
      if (inspectSheet && originalSize > maxSheetXml) throw new OfficePreviewLimit();
      return inspectSheet;
    },
  });
  if (!names.has('[Content_Types].xml') || !names.has(requiredPart[format])) {
    throw new Error('文件不是预期的 Office 格式');
  }
  // 按工作表使用范围计入渲染预算，避免单个远端坐标撑大网格。
  let totalCells = 0;
  for (const part of Object.values(parts)) {
    const xml = strFromU8(part);
    if (!/<(?:[\w.-]+:)?worksheet(?=[\s>])/.test(xml)) continue;
    totalCells += countWorksheetCells(xml);
    if (totalCells > maxWorkbookCells) throw new OfficePreviewLimit();
  }
}

function countWorksheetCells(xml: string): number {
  const root = new DOMParser().parseFromString(xml, 'application/xml').documentElement;
  if (root.localName === 'parsererror' || root.getElementsByTagName('parsererror').length) throw new Error('工作表 XML 无效');
  if (root.localName !== 'worksheet') return 0;
  const sheetData = Array.from(root.children).find((element) => element.localName === 'sheetData');
  if (!sheetData) return 0;
  let rowExtent = 0;
  let columnExtent = 0;
  for (const row of sheetData.children) {
    if (row.localName !== 'row') continue;
    const explicitRow = row.getAttribute('r');
    if (explicitRow !== null && !/^[1-9]\d*$/.test(explicitRow)) throw new Error('工作表行号无效');
    rowExtent = Math.max(rowExtent + 1, Number(explicitRow));
    let column = 0;
    for (const cell of row.children) {
      if (cell.localName !== 'c') continue;
      const address = cell.getAttribute('r');
      if (address === null) column++;
      else {
        const match = /^([A-Z]{1,3})([1-9]\d*)$/.exec(address);
        if (!match) throw new Error('工作表单元格地址无效');
        rowExtent = Math.max(rowExtent, Number(match[2]));
        column = 0;
        for (const letter of match[1]) column = column * 26 + letter.charCodeAt(0) - 64;
      }
      if (column > maxSheetColumns) throw new OfficePreviewLimit();
      columnExtent = Math.max(columnExtent, column);
    }
    if (rowExtent > maxSheetRows) throw new OfficePreviewLimit();
  }
  return rowExtent * Math.max(1, columnExtent);
}
