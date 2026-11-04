import { getState, mountGuard, refreshItems, registerScreen, setState, showScreen, toast } from '../shell.js';
import { deleteOutfit, getOutfits, StorageFullError } from '../db.js';
import { deliverBackup, makeBackupFile, restoreBackup, BackupError } from '../backup.js';
import { loadSaved, outfitFromSaved } from '../outfit-state.js';
import { renderMannequin } from '../mannequin.js';
import { button, heading, paragraph } from '../ui.js';

const SOURCE_URL = 'https://github.com/bos-sean/outfit-app';

// Two steps, because an iPhone can refuse to share once preparing the file has taken a while.
function backupControls() {
  const row = document.createElement('div');
  row.className = 'row';
  const prepare = button('Back up', async () => {
    prepare.textContent = 'Preparing';
    prepare.disabled = true;
    const isCurrent = mountGuard();
    try {
      const file = await makeBackupFile();
      if (!isCurrent()) return;
      prepare.replaceWith(button('Save backup', () => deliverBackup(file), 'primary'));
    } catch {
      prepare.textContent = 'Back up';
      prepare.disabled = false;
      toast("The backup couldn't be made. Try again");
    }
  });
  row.append(prepare, restoreControl());
  return row;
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
  const outfit = outfitFromSaved(getState().items, saved);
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
  backup.append(title, paragraph('Your clothes only live on this iPhone. Save a backup to iCloud Drive so you can get them back.'), backupControls());
  el.append(backup);

  const source = document.createElement('a');
  source.className = 'source-link';
  source.href = SOURCE_URL;
  source.textContent = 'View the source code';
  el.append(source);
}

registerScreen('saved', { mount });
