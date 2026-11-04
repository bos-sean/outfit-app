import { openDb, requestPersistence, getItems } from './db.js';
import { createState } from './outfit-state.js';
import { buildTabs, setState, showScreen, toast } from './shell.js';
import './screens/outfit.js';
import './screens/add-item.js';
import './screens/wardrobe.js';
import './screens/saved.js';

async function start() {
  buildTabs();
  try {
    await openDb();
    requestPersistence();
    setState(createState(await getItems()));
  } catch {
    toast("Your wardrobe couldn't be opened. Close the app and try again");
  }
  showScreen('outfit');
  navigator.serviceWorker?.register('sw.js').catch(() => {});
}

start();
