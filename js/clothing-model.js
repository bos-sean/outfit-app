import { runExclusive } from './model-gate.js';

const LIBRARY_URL = 'https://cdn.jsdelivr.net/npm/@huggingface/transformers@4.3.2/+esm';
const MODEL = 'Xenova/segformer_b2_clothes';

function canvasBlob(canvas) {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('Could not encode image'))), 'image/png');
  });
}

// Returns one model label index per pixel. The model is released afterwards so the
// background remover has the phone's memory to itself.
export function segmentClothes(canvas, onProgress = () => {}) {
  return runExclusive(() => segment(canvas, onProgress));
}

async function segment(canvas, onProgress) {
  const { pipeline, env, RawImage } = await import(LIBRARY_URL);
  env.allowLocalModels = false;
  env.useBrowserCache = false;
  const segmenter = await pipeline('image-segmentation', MODEL, {
    dtype: 'q8',
    device: 'wasm',
    progress_callback: (event) => {
      if (event.status === 'progress') onProgress('fetch');
    },
  });
  try {
    onProgress('compute');
    const results = await segmenter(await RawImage.fromBlob(await canvasBlob(canvas)));
    const indexOf = Object.fromEntries(Object.entries(segmenter.model.config.id2label).map(([index, name]) => [name, Number(index)]));
    const { width, height } = results[0].mask;
    const labels = new Uint8Array(width * height);
    for (const { label, mask } of results) {
      const index = indexOf[label];
      for (let i = 0; i < labels.length; i++) {
        if (mask.data[i] > 127) labels[i] = index;
      }
    }
    return { labels, width, height };
  } finally {
    await segmenter.dispose();
  }
}
