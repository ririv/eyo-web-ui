import type { McpServerStatus } from '@ririv/codex-api/generated/v2/McpServerStatus';
import type { ThemeScheme } from '@ririv/theme-runtime';

const MAX_ICON_BYTES = 256 * 1024;
const MAX_ICON_EDGE = 1024;
const MAX_ICON_CANDIDATES = 16;

type IconStatus = Pick<McpServerStatus, 'serverInfo' | 'httpOrigin'>;
export type McpServerIconCache = Map<ThemeScheme, string>;
type RasterMime = 'image/png' | 'image/jpeg';
type IconSource = { type: 'inline'; src: string } | { type: 'https'; src: string };

function rasterMime(value: string | null): RasterMime | null {
  const type = value?.split(';')[0].trim().toLowerCase();
  if (type === 'image/png') return type;
  if (type === 'image/jpeg' || type === 'image/jpg') return 'image/jpeg';
  return null;
}

function allowedSize(width: number, height: number): boolean {
  return width > 0 && height > 0 && width <= MAX_ICON_EDGE && height <= MAX_ICON_EDGE;
}

function detectRaster(bytes: Uint8Array): RasterMime | null {
  if (bytes.length < 12) return null;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (
    view.getUint32(0) === 0x89504e47 &&
    view.getUint32(4) === 0x0d0a1a0a &&
    bytes.length >= 33 &&
    view.getUint32(8) === 13 &&
    view.getUint32(12) === 0x49484452 &&
    allowedSize(view.getUint32(16), view.getUint32(20))
  ) {
    // 图标只接受静态 PNG，避免动画帧带来的资源占用。
    for (let index = 8; index + 12 <= bytes.length;) {
      const length = view.getUint32(index);
      const type = view.getUint32(index + 4);
      index += length + 12;
      if (index > bytes.length || type === 0x6163544c) return null;
      if (type === 0x49454e44) return 'image/png';
    }
    return null;
  }
  if (view.getUint16(0) !== 0xffd8) return null;
  // 在交给浏览器解码前，从 JPEG 帧头读取实际宽高。
  for (let index = 2; index + 3 < bytes.length;) {
    if (bytes[index++] !== 0xff) return null;
    while (bytes[index] === 0xff) index++;
    const marker = bytes[index++];
    if (marker === undefined || marker === 0xda || marker === 0xd9 || index + 2 > bytes.length)
      return null;
    const length = view.getUint16(index);
    if (length < 2 || index + length > bytes.length) return null;
    if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {
      return length >= 8 && allowedSize(view.getUint16(index + 5), view.getUint16(index + 3))
        ? 'image/jpeg'
        : null;
    }
    index += length;
  }
  return null;
}

function toDataUrl(
  bytes: Uint8Array,
  contentType: string | null,
  mimeType: string | null,
): string | null {
  const actual = detectRaster(bytes);
  if (!actual || (mimeType && rasterMime(mimeType) !== actual)) return null;
  if (
    contentType &&
    contentType.split(';')[0].trim().toLowerCase() !== 'application/octet-stream' &&
    rasterMime(contentType) !== actual
  )
    return null;
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return `data:${actual};base64,${btoa(binary)}`;
}

function parseSource(value: string, httpOrigin: string | null): IconSource | null {
  if (value.startsWith('data:')) return { type: 'inline', src: value };
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && url.origin === httpOrigin && !url.username && !url.password
      ? { type: 'https', src: url.href }
      : null;
  } catch {
    return null;
  }
}

async function loadBytes(source: IconSource, signal: AbortSignal, request: typeof fetch) {
  if (source.type === 'inline') {
    if (source.src.length > Math.ceil(MAX_ICON_BYTES / 3) * 4 + 64) return null;
    const match = /^data:(image\/(?:png|jpeg|jpg));base64,([A-Za-z0-9+/]+={0,2})$/i.exec(
      source.src,
    );
    if (!match) return null;
    const bytes = Uint8Array.from(atob(match[2]), (byte) => byte.charCodeAt(0));
    return bytes.length <= MAX_ICON_BYTES ? { bytes, type: match[1] } : null;
  }

  const response = await request(source.src, {
    credentials: 'omit',
    redirect: 'error',
    referrerPolicy: 'no-referrer',
    signal,
  });
  const body = response.body;
  if (!body) return null;
  const reader = body.getReader();
  const chunks: Uint8Array[] = [];
  let length = 0;
  let consumed = false;
  try {
    if (!response.ok || Number(response.headers.get('content-length')) > MAX_ICON_BYTES)
      return null;
    while (true) {
      const part = await reader.read();
      if (part.done) {
        consumed = true;
        break;
      }
      length += part.value.length;
      if (length > MAX_ICON_BYTES) return null;
      chunks.push(part.value);
    }
  } finally {
    if (!consumed) void reader.cancel().catch(() => {});
    reader.releaseLock();
  }
  const bytes = new Uint8Array(length);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.length;
  }
  return { bytes, type: response.headers.get('content-type') };
}

export async function loadMcpServerIcon(
  status: IconStatus | null,
  scheme: ThemeScheme,
  signal: AbortSignal,
  request: typeof fetch = fetch,
): Promise<string | null> {
  const icons = status?.serverInfo?.icons;
  if (!Array.isArray(icons)) return null;
  const candidates = icons.slice(0, MAX_ICON_CANDIDATES).flatMap((icon) => {
    if (!icon || typeof icon !== 'object' || Array.isArray(icon) || typeof icon.src !== 'string')
      return [];
    if (icon.theme !== undefined && icon.theme !== scheme) return [];
    if (
      icon.mimeType !== undefined &&
      (typeof icon.mimeType !== 'string' || !rasterMime(icon.mimeType))
    )
      return [];
    const source = parseSource(icon.src, status?.httpOrigin ?? null);
    return source ? [{ source, themed: icon.theme === scheme, mime: icon.mimeType ?? null }] : [];
  });
  const selected = candidates.find((candidate) => candidate.themed) ?? candidates[0];
  if (!selected || signal.aborted) return null;
  try {
    const loaded = await loadBytes(selected.source, signal, request);
    return loaded ? toDataUrl(loaded.bytes, loaded.type, selected.mime) : null;
  } catch {
    return null;
  }
}
