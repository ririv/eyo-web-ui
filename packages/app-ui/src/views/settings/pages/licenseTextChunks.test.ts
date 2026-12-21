import { describe, expect, it } from 'vitest';
import { MAX_LICENSE_CHUNK_LENGTH, MAX_LICENSE_CHUNK_LINES, splitLicenseText } from './licenseTextChunks';

describe('许可正文分块', () => {
  it('按行限制分块，保留空行、换行符和最后一行', () => {
    const text = '版权与许可\r\n\r\n'.repeat(20_000) + '最后一行';
    const chunks = splitLicenseText(text);
    expect(chunks.length).toBeGreaterThan(300);
    expect(chunks.map((chunk) => chunk.text).join('')).toBe(text);
    expect(chunks.every(({ lines }) => lines > 0 && lines <= MAX_LICENSE_CHUNK_LINES)).toBe(true);
    expect(chunks.slice(0, -1).every((chunk) => chunk.text.endsWith('\r\n'))).toBe(true);
  });

  it('异常长的单行也受字符数限制，不切开字符或 CRLF', () => {
    const text = 'a'.repeat(MAX_LICENSE_CHUNK_LENGTH - 1) + '😀'
      + 'b'.repeat(MAX_LICENSE_CHUNK_LENGTH - 3) + '\r\n正文';
    const chunks = splitLicenseText(text);
    expect(chunks.map((chunk) => chunk.text).join('')).toBe(text);
    expect(chunks.every((chunk) => chunk.text.length <= MAX_LICENSE_CHUNK_LENGTH)).toBe(true);
    expect(chunks[1].text.startsWith('😀')).toBe(true);
    expect(chunks[2].text.startsWith('\r\n')).toBe(true);
  });
});
