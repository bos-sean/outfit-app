// Generates drawn clothing cut-outs for checking the app in a browser without real photos.
import { defaultPlacement } from '../js/mannequin.js';
import { familyFromHex } from '../js/colour.js';

const SHAPES = {
  top: { w: 400, h: 400, path: [[130, 10], [270, 10], [395, 150], [330, 200], [290, 150], [290, 390], [110, 390], [110, 150], [70, 200], [5, 150]] },
  hoodie: { w: 440, h: 460, path: [[150, 10], [290, 10], [435, 170], [435, 440], [360, 440], [340, 200], [340, 450], [100, 450], [100, 200], [80, 440], [5, 440], [5, 170]] },
  pants: { w: 300, h: 600, path: [[20, 5], [280, 5], [295, 595], [185, 595], [150, 150], [115, 595], [5, 595]] },
  shorts: { w: 300, h: 260, path: [[20, 5], [280, 5], [295, 255], [175, 255], [150, 100], [125, 255], [5, 255]] },
  skirt: { w: 300, h: 300, path: [[70, 5], [230, 5], [295, 295], [5, 295]] },
  cap: { w: 300, h: 150, path: [[50, 140], [55, 50], [110, 8], [190, 8], [240, 60], [245, 110], [295, 130], [240, 145]] },
  shoes: { w: 400, h: 120, path: [[10, 110], [10, 60], [80, 10], [150, 50], [190, 110], [210, 110], [250, 50], [320, 10], [390, 60], [390, 110]] },
};
SHAPES.jacket = SHAPES.hoodie;

function draw(type, hex) {
  const { w, h, path } = SHAPES[type];
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = hex;
  ctx.strokeStyle = 'rgba(0,0,0,0.3)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  for (const [x, y] of path) ctx.lineTo(x, y);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  return new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
}

const CLOTHES = [
  ['top', '#F7F6F1', 2], ['top', '#24344F', 3], ['top', '#7E9A7A', 2], ['top', '#B5532F', 3],
  ['pants', '#4A6A8F', 2], ['pants', '#1A1A1A', 3], ['pants', '#D8C8A8', 3], ['shorts', '#8A8C90', 1], ['skirt', '#1A1A1A', 3],
  ['jacket', '#1A1A1A', 3], ['hoodie', '#8A8C90', 1],
  ['cap', '#24344F', 1], ['cap', '#B5532F', 1],
  ['shoes', '#F7F6F1', 2], ['shoes', '#1A1A1A', 3],
];

export async function sampleItems() {
  return Promise.all(CLOTHES.map(async ([type, hex, dressiness], index) => ({
    id: `sample-${index}`,
    type,
    image: await draw(type, hex),
    backImage: type === 'cap' ? await draw('shorts', hex) : null,
    colour: { hex, family: familyFromHex(hex) },
    dressiness,
    weather: type === 'shorts' ? ['warm', 'mild'] : type === 'jacket' || type === 'hoodie' ? ['mild', 'cold'] : ['warm', 'mild', 'cold'],
    patterned: false,
    placement: defaultPlacement(type),
    createdAt: index,
  })));
}
