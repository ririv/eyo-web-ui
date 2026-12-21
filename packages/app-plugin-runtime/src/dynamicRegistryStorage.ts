import type { DynamicPluginRegistrySnapshot } from './dynamicTypes';

const DATABASE_NAME = 'app.dynamic-plugin-registry';
const STORE_NAME = 'registry';
const SNAPSHOT_KEY = 'snapshot';

export interface DynamicPluginRegistryStorage {
  read(): Promise<DynamicPluginRegistrySnapshot | null>;
  replace(snapshot: DynamicPluginRegistrySnapshot): Promise<void>;
}

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DATABASE_NAME, 1);
    let blocked = false;
    request.onupgradeneeded = () => request.result.createObjectStore(STORE_NAME);
    request.onsuccess = () => {
      if (blocked) request.result.close();
      else resolve(request.result);
    };
    request.onerror = () => reject(request.error);
    request.onblocked = () => {
      blocked = true;
      reject(new Error('动态插件注册表被其他页面占用'));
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
      const transaction = database.transaction(STORE_NAME, mode);
      const request = operation(transaction.objectStore(STORE_NAME));
      transaction.oncomplete = () => resolve(request.result);
      transaction.onabort = () => reject(transaction.error ?? request.error);
      transaction.onerror = () => reject(transaction.error ?? request.error);
    });
  } finally {
    database.close();
  }
}

export function createIndexedDbDynamicPluginRegistryStorage(): DynamicPluginRegistryStorage {
  return {
    async read() {
      const value: unknown = await transact('readonly', (store) => store.get(SNAPSHOT_KEY));
      return (value as DynamicPluginRegistrySnapshot | undefined) ?? null;
    },
    async replace(snapshot) {
      await transact('readwrite', (store) => store.put(snapshot, SNAPSHOT_KEY));
    },
  };
}
