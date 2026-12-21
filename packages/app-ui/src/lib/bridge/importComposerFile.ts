import { randomId } from '@ririv/shared-kit';
import type { BridgeClient } from '../appServer';
import { codexHomeFilePath } from '../appServer/api/user-instructions';

// 文件内容通过单次 Base64 RPC 传输，先限制原始大小，避免 WebView 同时持有过大的多份副本。
const maxFileBytes = 10_000_000;
const reservedDevice = /^(?:con|prn|aux|nul|com[1-9¹²³]|lpt[1-9¹²³]) *(?:\.|$)/i;

function readBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const url = reader.result;
      if (typeof url !== 'string') return reject(new Error('文件读取失败'));
      resolve(url.slice(url.lastIndexOf(',') + 1));
    };
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
}

/** 导入本机附件。宿主的文件接口不传输到远端，调用方须先确认会话目标。 */
export async function importComposerFile(
  bridge: BridgeClient,
  file: File,
): Promise<{ type: 'file'; name: string; path: string }> {
  const { name } = file;
  if (file.size > maxFileBytes) throw new RangeError('附件不能超过 10 MB');
  // 不允许目录片段、换行、Windows 设备名或数据流路径；保留合法文件的原名和扩展名。
  if (
    !name ||
    /[\\/:*?"<>|\p{Cc}\p{Zl}\p{Zp}]|[ .]$/u.test(name) ||
    reservedDevice.test(name) ||
    new TextEncoder().encode(name).length > 255
  )
    throw new Error('文件名无效');

  const root = codexHomeFilePath(bridge.getCodexHome(), 'composer-files');
  const directory = codexHomeFilePath(root, randomId());
  const path = codexHomeFilePath(directory, name);
  const dataBase64 = await readBase64(file);
  await bridge.fsCreateDirectory({ path: directory, recursive: true });
  await bridge.fsWriteFile({ path, dataBase64 });
  return { type: 'file', name, path };
}
