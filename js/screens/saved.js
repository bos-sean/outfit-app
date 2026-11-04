import { getState, refreshItems, registerScreen, setState, showScreen, toast } from '../shell.js';
import { deleteOutfit, getOutfits, StorageFullError } from '../db.js';
import { exportBackup, restoreBackup, BackupError } from '../backup.js';
import { loadSaved } from '../outfit-state.js';
import { renderMannequin } from '../mannequin.js';
import { button, heading, paragraph } from '../ui.js';

async function shareBackup() {
  let blob;
  try {
    blob = await exportBackup();
  } catch {
    toast("The backup couldn't be made. Try again");
    return;
  }
  const name = `outfit-backup-${new Date().toISOString().slice(0, 10)}.json`;
  const file = new File([blob], name, { type: 'application/json' });
  if (navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file] });
    } catch (e) {
      if (e.name !== 'AbortError') toast("The backup couldn't be shared. Try again");
    }
    return;
  }
  const link = document.createElement('a');
  link.href = URL.createObjectURL(file);
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 60000);
}

async function restoreFrom(file) {
  if (!window.confirm('This replaces your current wardrobe. Continue?')) return;
  try {
    await restoreBackup(await file.text());
    await refreshItems();
    toast('Wardrobe restored');
    showScreen('saved');
  } catch (e) {
    if (e instanceof StorageFullError) toast("Your iPhone's storage is full, so the backup wasn't restored. Your wardrobe hasn't changed");
    else if (e instanceof BackupError) toast("That backup file can't be used. Your wardrobe hasn't changed");
    else toast("The backup couldn't be restored. Your wardrobe hasn't changed");
  }
}

function restoreControl() {
  const label = document.createElement('label');
  label.className = 'file-button quiet';
  const text = document.createElement('span');
  text.textContent = 'Restore';
  const input = document.createElement('input');
  input.type = 'file';
  input.accept = '.json,application/json';
  input.onchange = () => {
    const [file] = input.files;
    input.value = '';
    if (file) restoreFrom(file);
  };
  label.append(text, input);
  return label;
}

function savedCell(saved) {
  const { items } = getState();
  const find = (id) => items.find((item) => item.id === id) ?? null;
  const outfit = {
    top: find(saved.slots.top),
    bottom: find(saved.slots.bottom),
    shoes: find(saved.slots.shoes),
    layer: find(saved.slots.layer),
    headwear: find(saved.slots.headwear),
    capBackwards: saved.capBackwards,
  };
  const cell = document.createElement('div');
  cell.className = 'saved-cell';
  const open = document.createElement('button');
  open.type = 'button';
  open.className = 'saved-open';
  open.setAttribute('aria-label', 'Open this outfit');
  renderMannequin(open, outfit, { size: 'thumb' });
  open.onclick = () => {
    setState(loadSaved(getState(), saved));
    showScreen('outfit');
  };
  const remove = button('Delete', async () => {
    if (!window.confirm('Delete this saved outfit?')) return;
    await deleteOutfit(saved.id);
    showScreen('saved');
  }, 'saved-delete');
  cell.append(open, remove);
  return cell;
}

async function mount(el) {
  let outfits = [];
  try {
    outfits = (await getOutfits()).sort((a, b) => b.createdAt - a.createdAt);
  } catch {
    toast("Your saved outfits couldn't be opened. Try again");
  }
  if (el.dataset.screen !== 'saved') return;

  if (outfits.length) {
    const grid = document.createElement('div');
    grid.className = 'saved-grid';
    grid.append(...outfits.map(savedCell));
    el.append(heading('Saved outfits'), grid);
  } else {
    el.append(heading('Save your first outfit'), paragraph('Tap the heart on the Outfit screen to keep an outfit you like.'));
  }

  const backup = document.createElement('section');
  const title = document.createElement('h2');
  title.textContent = 'Backup';
  const row = document.createElement('div');
  row.className = 'row';
  row.append(button('Back up', shareBackup), restoreControl());
  backup.append(title, paragraph('Your clothes only live on this iPhone. Save a backup to iCloud Drive so you can get them back.'), row);
  el.append(backup);
}

registerScreen('saved', { mount });
