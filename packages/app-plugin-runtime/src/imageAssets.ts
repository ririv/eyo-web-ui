import { randomId } from '@ririv/shared-kit';

const DATABASE = 'infinity.app-plugin-images';
const STORE = 'images';

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DATABASE, 1);
    let blocked = false;
    request.onupgradeneeded = () => request.result.createObjectStore(STORE);
    request.onsuccess = () => {
      if (blocked) request.result.close();
      else resolve(request.result);
    };
    request.onerror = () => reject(request.error);
    request.onblocked = () => {
      blocked = true;
      reject(new Error('图片资源库被其他页面占用'));
    };
  });
}

async function transact<T>(
  mode: IDBTransactionMode,
  operation: (store: IDBObjectStore) => IDBRequest<T>,
): Promise<T> {
  const database = await openDatabase();
  try {
    return await new Promise<T>((resolve, reject) => {
      const transaction = database.transaction(STORE, mode);
      const request = operation(transaction.objectStore(STORE));
      // 等事务提交后再返回，避免配置引用尚未真正保存的图片。
      transaction.oncomplete = () => resolve(request.result);
      transaction.onabort = () => reject(transaction.error ?? request.error);
      transaction.onerror = () => reject(transaction.error ?? request.error);
    });
  } finally {
    database.close();
  }
}

export async function saveAppPluginImage(image: Blob): Promise<string> {
  if (!image.type.startsWith('image/')) throw new Error('请选择图片文件');
  const id = randomId();
  await transact('readwrite', (store) => store.add(image, id));
  return id;
}

export async function loadAppPluginImage(id: string): Promise<Blob> {
  const image: unknown = await transact('readonly', (store) => store.get(id));
  if (!(image instanceof Blob)) throw new Error('本地图片不存在，请重新选择');
  return image;
}

export async function deleteAppPluginImage(id: string): Promise<void> {
  await transact('readwrite', (store) => store.delete(id));
}
