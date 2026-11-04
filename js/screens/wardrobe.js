import { getState, registerScreen, showScreen } from '../shell.js';
import { imageUrl } from '../mannequin.js';
import { SLOT_OF_TYPE } from '../rules.js';
import { button, heading, paragraph } from '../ui.js';

const GROUPS = [['top', 'Tops'], ['bottom', 'Bottoms'], ['layer', 'Jackets and hoodies'], ['shoes', 'Shoes'], ['headwear', 'Headwear']];

function mount(el) {
  const { items } = getState();
  const add = button('Add item', () => showScreen('add-item'), 'primary');
  add.classList.add('wide');

  if (!items.length) {
    el.append(heading('Start your wardrobe'), paragraph('Add each piece of clothing with a photo. The app removes the background for you.'), add);
    return;
  }

  el.append(heading('Wardrobe'), add);
  for (const [slot, title] of GROUPS) {
    const group = items.filter((item) => SLOT_OF_TYPE[item.type] === slot);
    if (!group.length) continue;
    const section = document.createElement('section');
    const h2 = document.createElement('h2');
    h2.textContent = title;
    const grid = document.createElement('div');
    grid.className = 'grid';
    for (const item of group) {
      const cell = document.createElement('button');
      cell.type = 'button';
      cell.className = 'grid-item';
      cell.setAttribute('aria-label', `Edit ${item.colour.family} ${item.type}`);
      const image = document.createElement('img');
      image.src = imageUrl(item.image);
      image.alt = '';
      cell.append(image);
      cell.onclick = () => showScreen('add-item', { itemId: item.id });
      grid.append(cell);
    }
    section.append(h2, grid);
    el.append(section);
  }
}

registerScreen('wardrobe', { mount });
