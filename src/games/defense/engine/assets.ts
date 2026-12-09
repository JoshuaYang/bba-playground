import { loadSharedRoster } from '../../../shared/roster.ts';
import { pixelFxBank } from '../../../shared/pixelfx/baker.js';
import type { CharacterConfig } from '../../../types.ts';

export interface DefenseAssets {
  roster: CharacterConfig[];
  heads: Map<string, HTMLImageElement>;
  heroBody: HTMLImageElement | null;
  slime: HTMLImageElement | null;
  slimeKing: HTMLImageElement | null;
  monsters: HTMLImageElement | null;
  weapons: HTMLImageElement | null;
  tiles: HTMLImageElement | null;
  props: HTMLImageElement | null;
  fxBank: typeof pixelFxBank;
}

function loadImg(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => {
      console.warn(`Failed to load defense asset: ${src}`);
      resolve(null);
    };
    img.src = src;
  });
}

let cachedAssets: Promise<DefenseAssets> | null = null;

export function loadDefenseAssets(): Promise<DefenseAssets> {
  if (!cachedAssets) {
    cachedAssets = (async () => {
      const { roster, heads } = await loadSharedRoster();
      const [heroBody, slime, slimeKing, monsters, weapons, tiles, props] = await Promise.all([
        loadImg('assets/rouge/hero_body.webp'),
        loadImg('assets/rouge/slime.webp'),
        loadImg('assets/rouge/slime_king.webp'),
        loadImg('assets/rouge/monsters.webp'),
        loadImg('assets/rouge/weapons.webp'),
        loadImg('assets/rouge/tiles.webp'),
        loadImg('assets/rouge/props.webp'),
      ]);
      pixelFxBank.warmup();
      return {
        roster,
        heads,
        heroBody,
        slime,
        slimeKing,
        monsters,
        weapons,
        tiles,
        props,
        fxBank: pixelFxBank,
      };
    })();
  }
  return cachedAssets;
}
