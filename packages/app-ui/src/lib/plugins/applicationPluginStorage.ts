import type {
  ApplicationPluginSnapshot,
  ApplicationPluginStorage,
} from '@ririv/app-plugin-runtime';

/** Stores preferences for built-in modules only. */
export function createApplicationPluginStorage(): ApplicationPluginStorage {
  async function transact(
    mode: IDBTransactionMode,
    operation: (store: IDBObjectStore) => IDBRequest,
  ): Promise<unknown> {
    const database = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open('infinity.builtin-plugin-preferences', 1);
      let blocked = false;
      request.onupgradeneeded = () => request.result.createObjectStore('packages');
      request.onerror = () => reject(request.error);
      request.onblocked = () => {
        blocked = true;
        reject(new Error('应用插件存储被其他页面占用'));
      };
      request.onsuccess = () => {
        if (blocked) request.result.close();
        else resolve(request.result);
      };
    });
    try {
      return await new Promise((resolve, reject) => {
        const transaction = database.transaction('packages', mode);
        const request = operation(transaction.objectStore('packages'));
        transaction.oncomplete = () => resolve(request.result);
        transaction.onabort = () => reject(transaction.error ?? request.error);
        transaction.onerror = () => reject(transaction.error ?? request.error);
      });
    } finally {
      database.close();
    }
  }
  return {
    async read() {
      return (await transact('readonly', (store) => store.get('snapshot'))) ?? null;
    },
    async replace(snapshot: ApplicationPluginSnapshot) {
      await transact('readwrite', (store) => store.put(snapshot, 'snapshot'));
    },
  };
}
