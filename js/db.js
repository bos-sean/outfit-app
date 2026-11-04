const VERSION = 1;
const LOST_CONNECTION = ['InvalidStateError', 'UnknownError'];
let connection = null;
let databaseName = 'outfit-app';

export class StorageFullError extends Error {
  constructor() {
    super('Storage is full');
    this.name = 'StorageFullError';
  }
}

export function mapStorageError(error) {
  return error?.name === 'QuotaExceededError' ? new StorageFullError() : error;
}

export function openDb(name = databaseName) {
  databaseName = name;
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(name, VERSION);
    request.onupgradeneeded = () => {
      request.result.createObjectStore('items', { keyPath: 'id' });
      request.result.createObjectStore('outfits', { keyPath: 'id' });
    };
    request.onsuccess = () => {
      const db = request.result;
      db.onclose = () => {
        if (connection === db) connection = null;
      };
      connection = db;
      resolve(db);
    };
    request.onerror = () => reject(request.error);
  });
}

// iPhones can drop the connection while the app is in the background, so reconnect once.
async function withConnection(attempt) {
  try {
    return await attempt(connection ?? await openDb());
  } catch (error) {
    if (!LOST_CONNECTION.includes(error?.name)) throw error;
    connection = null;
    return attempt(await openDb());
  }
}

export function write(stores, work) {
  return withConnection((db) => new Promise((resolve, reject) => {
    let tx;
    try {
      tx = db.transaction(stores, 'readwrite');
      tx.oncomplete = () => resolve();
      tx.onabort = () => reject(mapStorageError(tx.error));
      work(tx);
    } catch (error) {
      reject(mapStorageError(error));
      tx?.abort();
    }
  }));
}

function readAll(store) {
  return withConnection((db) => new Promise((resolve, reject) => {
    const request = db.transaction(store).objectStore(store).getAll();
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  }));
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
