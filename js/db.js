const VERSION = 1;
let connection = null;

export class StorageFullError extends Error {
  constructor() {
    super('Storage is full');
    this.name = 'StorageFullError';
  }
}

export function mapStorageError(error) {
  return error?.name === 'QuotaExceededError' ? new StorageFullError() : error;
}

export function openDb(name = 'outfit-app') {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(name, VERSION);
    request.onupgradeneeded = () => {
      request.result.createObjectStore('items', { keyPath: 'id' });
      request.result.createObjectStore('outfits', { keyPath: 'id' });
    };
    request.onsuccess = () => {
      connection = request.result;
      resolve(connection);
    };
    request.onerror = () => reject(request.error);
  });
}

async function write(stores, work) {
  const db = connection ?? await openDb();
  return new Promise((resolve, reject) => {
    let tx;
    try {
      tx = db.transaction(stores, 'readwrite');
      work(tx);
    } catch (e) {
      reject(mapStorageError(e));
      return;
    }
    tx.oncomplete = () => resolve();
    tx.onabort = () => reject(mapStorageError(tx.error));
    tx.onerror = () => reject(mapStorageError(tx.error));
  });
}

async function readAll(store) {
  const db = connection ?? await openDb();
  return new Promise((resolve, reject) => {
    const request = db.transaction(store).objectStore(store).getAll();
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

export const saveItem = (item) => write(['items'], (tx) => tx.objectStore('items').put(item));
export const getItems = () => readAll('items');
export const deleteItem = (id) => write(['items'], (tx) => tx.objectStore('items').delete(id));

export const saveOutfit = (saved) => write(['outfits'], (tx) => tx.objectStore('outfits').put(saved));
export const getOutfits = () => readAll('outfits');
export const deleteOutfit = (id) => write(['outfits'], (tx) => tx.objectStore('outfits').delete(id));

export function replaceAll({ items, outfits }) {
  return write(['items', 'outfits'], (tx) => {
    const itemStore = tx.objectStore('items');
    const outfitStore = tx.objectStore('outfits');
    itemStore.clear();
    outfitStore.clear();
    for (const item of items) itemStore.put(item);
    for (const saved of outfits) outfitStore.put(saved);
  });
}

export async function requestPersistence() {
  try {
    await navigator.storage?.persist?.();
  } catch {
    // Persistence is a bonus; the app works without it.
  }
}
