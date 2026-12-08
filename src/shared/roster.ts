import type { CharacterConfig } from '../types.ts';

let cachedPromise: Promise<{ roster: CharacterConfig[]; heads: Map<string, HTMLImageElement> }> | null =
  null;

function loadImage(src: string): Promise<HTMLImageElement | null> {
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

/**
 * Load shared class roster & 2x5 head sprite sheets once and cache across all games.
 */
export function loadSharedRoster() {
  if (!cachedPromise) {
    cachedPromise = (async () => {
      const res = await fetch('data/roster.json');
      if (!res.ok) {
        throw new Error(`无法加载 roster.json (${res.status})`);
      }
      const roster: CharacterConfig[] = await res.json();
      const heads = new Map<string, HTMLImageElement>();

      await Promise.all(
        roster.map(async (char) => {
          const img = await loadImage(char.sheet);
          if (img) heads.set(char.id, img);
        })
      );

      return { roster, heads };
    })();
  }
  return cachedPromise;
}
