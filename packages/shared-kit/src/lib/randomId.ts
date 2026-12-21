const UUID_BYTES = 16;
const VERSION_BYTE = 6;
const VARIANT_BYTE = 8;

const HEX = Array.from({ length: 256 }, (_, byte) => byte.toString(16).padStart(2, '0'));

/**
 * 生成 UUID v4。
 *
 * 不直接用 `crypto.randomUUID()`：它只在安全上下文（HTTPS 或 localhost）下存在，
 * 局域网 IP 走 HTTP 访问时整个方法是 undefined。真机调试必然走局域网 IP，
 * 所以这里统一退到 `crypto.getRandomValues()` —— 它没有安全上下文限制，
 * 随机性同样来自 CSPRNG，得到的 UUID 质量与 `randomUUID()` 一致。
 */
export function randomId(): string {
  const webCrypto = globalThis.crypto;

  if (typeof webCrypto?.randomUUID === 'function') {
    return webCrypto.randomUUID();
  }

  if (typeof webCrypto?.getRandomValues !== 'function') {
    throw new Error('当前环境缺少 Web Crypto，无法生成随机标识。');
  }

  const bytes = webCrypto.getRandomValues(new Uint8Array(UUID_BYTES));
  // 按 RFC 4122 打上版本号 4 与变体位。
  bytes[VERSION_BYTE] = (bytes[VERSION_BYTE] & 0x0f) | 0x40;
  bytes[VARIANT_BYTE] = (bytes[VARIANT_BYTE] & 0x3f) | 0x80;

  const hex = Array.from(bytes, (byte) => HEX[byte]);
  return [
    hex.slice(0, 4).join(''),
    hex.slice(4, 6).join(''),
    hex.slice(6, 8).join(''),
    hex.slice(8, 10).join(''),
    hex.slice(10, 16).join(''),
  ].join('-');
}
