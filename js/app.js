import { openDb, requestPersistence, getItems } from './db.js';
import { createState } from './outfit-state.js';
import { buildTabs, setState, showScreen, toast } from './shell.js';
import './screens/outfit.js';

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
}

start();
