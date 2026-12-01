// A marker is set before risky work and cleared after. Still set at the next visit means the app was taken down.
const startedKey = (name) => `outfit-${name}-started`;
const PICKER_OFF_KEY = 'outfit-picker-off';

function read(key) {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function write(key, value) {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
  } catch {
    // Markers only improve messages after a crash.
  }
}

export function startRisk(name) {
  write(startedKey(name), '1');
}

export function endRisk(name) {
  write(startedKey(name), null);
}

export function crashedLastTime(name) {
  const crashed = read(startedKey(name)) !== null;
  endRisk(name);
  return crashed;
}

export function isPickerOff() {
  return read(PICKER_OFF_KEY) !== null;
}

export function setPickerOff(off) {
  write(PICKER_OFF_KEY, off ? '1' : null);
}
