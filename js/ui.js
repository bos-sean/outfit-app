export function segmented(options, current, label, onPick) {
  const group = document.createElement('div');
  group.className = 'segmented';
  group.setAttribute('role', 'group');
  group.setAttribute('aria-label', label);
  for (const [value, text] of options) {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = text;
    button.setAttribute('aria-pressed', String(value === current));
    button.onclick = () => onPick(value);
    group.append(button);
  }
  return group;
}

// A button that opens the photo picker. iPhone offers both the camera and the library.
export function photoPicker(label, onFile, className = 'file-button') {
  const wrapper = document.createElement('label');
  wrapper.className = className;
  const text = document.createElement('span');
  text.textContent = label;
  const input = document.createElement('input');
  input.type = 'file';
  input.accept = 'image/*';
  input.onchange = () => {
    const [file] = input.files;
    input.value = '';
    if (file) onFile(file);
  };
  wrapper.append(text, input);
  return wrapper;
}

export function heading(text) {
  const h = document.createElement('h1');
  h.textContent = text;
  return h;
}

export function paragraph(text, className = 'hint') {
  const p = document.createElement('p');
  p.className = className;
  p.textContent = text;
  return p;
}

export function button(text, onClick, className = '') {
  const b = document.createElement('button');
  b.type = 'button';
  b.textContent = text;
  if (className) b.className = className;
  b.onclick = onClick;
  return b;
}
