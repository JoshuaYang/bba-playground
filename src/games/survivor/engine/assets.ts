import { loadSharedRoster } from '../../../shared/roster.ts';
import { pixelFxBank } from '../../../shared/pixelfx/baker.js';
import type { CharacterConfig } from '../../../types.ts';

export interface SurvivorAssets {
  roster: CharacterConfig[];
  heads: Map<string, HTMLImageElement>;
  heroBody: HTMLImageElement | null;
  slime: HTMLImageElement | null;
  slimeKing: HTMLImageElement | null;
  monsters: HTMLImageElement | null;
  weapons: HTMLImageElement | null;
  rpgIcons: HTMLImageElement | null;
  props: HTMLImageElement | null;
  vfx: HTMLImageElement | null;
  tiles: HTMLImageElement | null;
  fxBank: typeof pixelFxBank;
}

function loadImg(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => {
      console.warn(`Failed to load survivor asset: ${src}`);
      resolve(null);
    };
    img.src = src;
  });
}

let cachedAssets: Promise<SurvivorAssets> | null = null;

export function loadSurvivorAssets(): Promise<SurvivorAssets> {
  if (!cachedAssets) {
    cachedAssets = (async () => {
      const { roster, heads } = await loadSharedRoster();
      const [heroBody, slime, slimeKing, monsters, weapons, rpgIcons, props, vfx, tiles] =
        await Promise.all([
          loadImg('assets/rouge/hero_body.webp'),
          loadImg('assets/rouge/slime.webp'),
          loadImg('assets/rouge/slime_king.webp'),
          loadImg('assets/rouge/monsters.webp'),
          loadImg('assets/rouge/weapons.webp'),
          loadImg('assets/rouge/rpg_icons.webp'),
          loadImg('assets/rouge/props.webp'),
          loadImg('assets/rouge/vfx.webp'),
          loadImg('assets/rouge/tiles.webp'),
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
        rpgIcons,
        props,
        vfx,
        tiles,
        fxBank: pixelFxBank,
      };
    })();
  }
  return cachedAssets;
}
