import { loadSharedRoster } from '../../../shared/roster.ts';
import type { CharacterConfig } from '../../../types.ts';

export interface CardsAssets {
  roster: CharacterConfig[];
  heads: Map<string, HTMLImageElement>;
  items: HTMLImageElement | null;
  weapons: HTMLImageElement | null;
  rpgIcons: HTMLImageElement | null;
  slime: HTMLImageElement | null;
  slimeKing: HTMLImageElement | null;
  monsters: HTMLImageElement | null;
}

function loadImg(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

let cachedAssets: Promise<CardsAssets> | null = null;

export function loadCardsAssets(): Promise<CardsAssets> {
  if (!cachedAssets) {
    cachedAssets = (async () => {
      const { roster, heads } = await loadSharedRoster();
      const [items, weapons, rpgIcons, slime, slimeKing, monsters] = await Promise.all([
        loadImg('assets/items.webp'),
        loadImg('assets/rouge/weapons.webp'),
        loadImg('assets/rouge/rpg_icons.webp'),
        loadImg('assets/rouge/slime.webp'),
        loadImg('assets/rouge/slime_king.webp'),
        loadImg('assets/rouge/monsters.webp'),
      ]);
      return { roster, heads, items, weapons, rpgIcons, slime, slimeKing, monsters };
    })();
  }
  return cachedAssets;
}
