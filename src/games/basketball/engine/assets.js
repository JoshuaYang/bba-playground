import { loadSharedRoster } from '../../../shared/roster.ts';
import { pixelFxBank } from '../../../shared/pixelfx/baker.js';

function loadImage(src) {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => {
      console.warn(`Failed to load image: ${src}`);
      resolve(null);
    };
    img.src = src;
  });
}

export async function loadRosterAndHeads() {
  const { roster, heads } = await loadSharedRoster();
  const images = new Map(heads);

  const itemSheet = await loadImage('assets/items.webp');
  if (itemSheet) images.set('__items__', itemSheet);

  pixelFxBank.warmup();
  images.set('__fx__', pixelFxBank);

  return { roster, images };
}
