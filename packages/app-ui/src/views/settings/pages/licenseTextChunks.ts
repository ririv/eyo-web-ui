export const MAX_LICENSE_CHUNK_LINES = 128;
export const MAX_LICENSE_CHUNK_LENGTH = 16_384;

export type LicenseTextChunk = { text: string; lines: number };

/** Split bounded plain-text blocks without altering the notice. */
export function splitLicenseText(text: string): LicenseTextChunk[] {
  const chunks: LicenseTextChunk[] = [];
  let start = 0;
  while (start < text.length) {
    let end = start;
    let lines = 0;
    let lastNewline = start;
    const limit = Math.min(start + MAX_LICENSE_CHUNK_LENGTH, text.length);
    for (; end < limit && lines < MAX_LICENSE_CHUNK_LINES; end++) {
      if (text.charCodeAt(end) === 10) {
        lines++;
        lastNewline = end + 1;
      }
    }
    if (end < text.length && lastNewline > start) {
      end = lastNewline;
    } else if (end < text.length) {
      // 极长单行才按字符边界拆分，不截断代理对或 CRLF。
      const next = text.charCodeAt(end);
      if ((next >= 0xDC00 && next <= 0xDFFF) || (next === 10 && text.charCodeAt(end - 1) === 13)) end--;
    }
    chunks.push({ text: text.slice(start, end), lines: lines + Number(end > lastNewline) });
    start = end;
  }
  return chunks;
}
