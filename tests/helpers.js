let nextId = 1;

const COLOURS = {
  white: '#FFFFFF', black: '#000000', navy: '#1B2A4A',
  red: '#C0392B', green: '#27AE60', blue: '#3366CC', yellow: '#F1C40F', orange: '#E67E22',
};

export function item(overrides = {}) {
  const family = overrides.family ?? 'white';
  const { family: _ignored, ...rest } = overrides;
  return {
    id: `item-${nextId++}`,
    type: 'top',
    image: new Blob(['x'], { type: 'image/png' }),
    backImage: null,
    colour: { hex: COLOURS[family], family },
    dressiness: 2,
    weather: ['warm', 'mild', 'cold'],
    patterned: false,
    placement: { x: 160, y: 200, scale: 190 },
    createdAt: 0,
    ...rest,
  };
}

export function outfit(parts = {}) {
  return { top: null, bottom: null, shoes: null, layer: null, headwear: null, capBackwards: false, ...parts };
}
