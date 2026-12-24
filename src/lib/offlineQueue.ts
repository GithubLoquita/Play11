import type { DeliveryInput } from '../modules/scoring/scoring.types.ts';

export interface QueuedDelivery {
  id: string; // idempotencyKey
  matchId: string;
  payload: DeliveryInput & { expectedStateVersion?: number };
  queuedAt: number;
  status: 'pending' | 'conflict' | 'failed';
  errorMessage?: string;
}

const DB_NAME = 'play11-offline-db';
const STORE_QUEUE = 'delivery_queue';
const DB_VERSION = 1;

function openDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_QUEUE)) {
        const store = db.createObjectStore(STORE_QUEUE, { keyPath: 'id' });
        store.createIndex('matchId', 'matchId', { unique: false });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function enqueueDelivery(item: QueuedDelivery): Promise<void> {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_QUEUE, 'readwrite');
    tx.objectStore(STORE_QUEUE).put(item);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function getQueuedDeliveries(matchId?: string): Promise<QueuedDelivery[]> {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_QUEUE, 'readonly');
    const store = tx.objectStore(STORE_QUEUE);
    const req = matchId ? store.index('matchId').getAll(matchId) : store.getAll();
    req.onsuccess = () => {
      const list = (req.result as QueuedDelivery[]).sort((a, b) => a.queuedAt - b.queuedAt);
      resolve(list);
    };
    req.onerror = () => reject(req.error);
  });
}

export async function removeQueuedDelivery(id: string): Promise<void> {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_QUEUE, 'readwrite');
    tx.objectStore(STORE_QUEUE).delete(id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}
