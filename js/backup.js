import { getItems, getOutfits, replaceAll } from './db.js';
import { OCCASIONS, SLOT_OF_TYPE, WEATHERS } from './rules.js';
import { FAMILY_HEX } from './colour.js';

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

async function dataUrlToBlob(url) {
  const match = typeof url === 'string' && url.match(/^data:(image\/[a-z+.-]+);base64,(.+)$/);
  if (!match) throw new BackupError('Invalid image');
  let blob;
  try {
    blob = new Blob([Uint8Array.from(atob(match[2]), (c) => c.charCodeAt(0))], { type: match[1] });
    (await createImageBitmap(blob)).close();
  } catch {
    throw new BackupError('Invalid image data');
  }
  return blob;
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

export async function makeBackupFile(now = new Date()) {
  const name = `outfit-backup-${now.toISOString().slice(0, 10)}.json`;
  return new File([await exportBackup()], name, { type: 'application/json' });
}

function downloadFile(file) {
  const link = document.createElement('a');
  link.href = URL.createObjectURL(file);
  link.download = file.name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 60000);
}

// Must run straight from a tap with nothing awaited first, or iPhones can refuse to share.
export function deliverBackup(file, { nav = navigator, download = downloadFile } = {}) {
  if (!nav.canShare?.({ files: [file] })) {
    download(file);
    return Promise.resolve();
  }
  return nav.share({ files: [file] }).catch((error) => {
    if (error.name !== 'AbortError') download(file);
  });
}

async function parseItem(raw) {
  const valid = raw && typeof raw.id === 'string'
    && Object.hasOwn(SLOT_OF_TYPE, raw.type)
    && /^#[0-9A-Fa-f]{6}$/.test(raw.colour?.hex ?? '') && Object.hasOwn(FAMILY_HEX, raw.colour?.family ?? '')
    && Number.isInteger(raw.dressiness) && raw.dressiness >= 1 && raw.dressiness <= 5
    && Array.isArray(raw.weather) && raw.weather.every((w) => WEATHERS.includes(w))
    && Number.isFinite(raw.placement?.x) && Number.isFinite(raw.placement?.y) && Number.isFinite(raw.placement?.scale);
  if (!valid) throw new BackupError('Invalid item');
  return {
    ...raw,
    image: await dataUrlToBlob(raw.image),
    backImage: raw.backImage ? await dataUrlToBlob(raw.backImage) : null,
  };
}

function checkOutfit(raw) {
  const valid = raw && typeof raw.id === 'string' && typeof raw.slots === 'object' && raw.slots !== null
    && OCCASIONS.includes(raw.occasion) && WEATHERS.includes(raw.weather);
  if (!valid) throw new BackupError('Invalid outfit');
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
  // One at a time, so a big wardrobe doesn't hold every decoded photo in memory at once.
  const items = [];
  for (const raw of data.items) items.push(await parseItem(raw));
  return { items, outfits: data.outfits.map(checkOutfit) };
}

export async function restoreBackup(text) {
  await replaceAll(await parseBackup(text));
}
