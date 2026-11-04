import { getItems, getOutfits, replaceAll } from './db.js';
import { SLOT_OF_TYPE } from './rules.js';

const APP = 'outfit-app';
const VERSION = 1;

export class BackupError extends Error {
  constructor(message) {
    super(message);
    this.name = 'BackupError';
  }
}

function blobToDataUrl(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

function dataUrlToBlob(url) {
  const match = typeof url === 'string' && url.match(/^data:(image\/[a-z+.-]+);base64,(.+)$/);
  if (!match) throw new BackupError('Invalid image');
  let binary;
  try {
    binary = atob(match[2]);
  } catch {
    throw new BackupError('Invalid image data');
  }
  return new Blob([Uint8Array.from(binary, (c) => c.charCodeAt(0))], { type: match[1] });
}

export async function exportBackup() {
  const items = await Promise.all((await getItems()).map(async (item) => ({
    ...item,
    image: await blobToDataUrl(item.image),
    backImage: item.backImage ? await blobToDataUrl(item.backImage) : null,
  })));
  const outfits = await getOutfits();
  return new Blob([JSON.stringify({ app: APP, version: VERSION, items, outfits })], { type: 'application/json' });
}

function parseItem(raw) {
  const valid = raw && typeof raw.id === 'string'
    && Object.hasOwn(SLOT_OF_TYPE, raw.type)
    && typeof raw.colour?.hex === 'string' && typeof raw.colour?.family === 'string'
    && Number.isInteger(raw.dressiness) && raw.dressiness >= 1 && raw.dressiness <= 5
    && Array.isArray(raw.weather)
    && Number.isFinite(raw.placement?.x) && Number.isFinite(raw.placement?.y) && Number.isFinite(raw.placement?.scale);
  if (!valid) throw new BackupError('Invalid item');
  return {
    ...raw,
    image: dataUrlToBlob(raw.image),
    backImage: raw.backImage ? dataUrlToBlob(raw.backImage) : null,
  };
}

function checkOutfit(raw) {
  if (!raw || typeof raw.id !== 'string' || typeof raw.slots !== 'object' || raw.slots === null) {
    throw new BackupError('Invalid outfit');
  }
  return raw;
}

export async function parseBackup(text) {
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    throw new BackupError('Not a backup file');
  }
  if (data?.app !== APP || !Number.isInteger(data.version) || data.version > VERSION) {
    throw new BackupError('Not a backup this app can read');
  }
  if (!Array.isArray(data.items) || !Array.isArray(data.outfits)) throw new BackupError('Backup is incomplete');
  return { items: data.items.map(parseItem), outfits: data.outfits.map(checkOutfit) };
}

export async function restoreBackup(text) {
  await replaceAll(await parseBackup(text));
}
