export const EXPR = {
  SMILE: 0,
  LAUGH: 1,
  SHOUT: 2,
  WINK: 3,
  COOL: 4,
  SURPRISE: 5,
  NERVOUS: 6,
  ANGRY: 7,
  SAD: 8,
  CELEBRATE: 9,
} as const;

export type KitchenPlayersMode = '1p' | '2p';
export type KitchenRuleMode = 'rush' | 'endless';

export const GRID_COLS = 13;
export const GRID_ROWS = 9;
export const TILE_SIZE = 72;
export const CANVAS_W = GRID_COLS * TILE_SIZE; // 936
export const CANVAS_H = GRID_ROWS * TILE_SIZE; // 648

export type TileType =
  | 'floor'
  | 'counter'
  | 'cutting'
  | 'stove'
  | 'serving'
  | 'trash'
  | 'plate_rack'
  | 'crate_bun'
  | 'crate_patty'
  | 'crate_lettuce'
  | 'crate_sausage'
  | 'tea_machine'
  | 'customer_zone';

export type IngredientId =
  | 'bun'
  | 'raw_patty'
  | 'cooked_patty'
  | 'raw_lettuce'
  | 'chopped_lettuce'
  | 'raw_sausage'
  | 'cooked_sausage'
  | 'burnt';

export type DishId =
  | 'sausage_plate'
  | 'milk_tea'
  | 'meat_burger'
  | 'veggie_burger'
  | 'deluxe_burger';

export interface RecipeDef {
  id: DishId;
  name: string;
  emoji: string;
  score: number;
  patience: number; // seconds
  /** Ingredients required on a plate (empty for milk_tea which is brewed directly) */
  ingredients: IngredientId[];
  stepsHint: string;
  color: string;
}

export const RECIPES: Record<DishId, RecipeDef> = {
  sausage_plate: {
    id: 'sausage_plate',
    name: '爆汁烤肠',
    emoji: '🌭',
    score: 100,
    patience: 42,
    ingredients: ['cooked_sausage'],
    stepsHint: '生烤肠 → 煎锅 → 装盘',
    color: '#fb923c',
  },
  milk_tea: {
    id: 'milk_tea',
    name: '珍珠奶茶',
    emoji: '🧋',
    score: 110,
    patience: 38,
    ingredients: [],
    stepsHint: '奶茶机直接冲泡端走',
    color: '#c084fc',
  },
  veggie_burger: {
    id: 'veggie_burger',
    name: '鲜蔬汉堡',
    emoji: '🥗',
    score: 150,
    patience: 48,
    ingredients: ['bun', 'chopped_lettuce'],
    stepsHint: '面包 + 切碎生菜 → 装盘',
    color: '#4ade80',
  },
  meat_burger: {
    id: 'meat_burger',
    name: '经典肉堡',
    emoji: '🍔',
    score: 170,
    patience: 52,
    ingredients: ['bun', 'cooked_patty'],
    stepsHint: '面包 + 煎熟肉饼 → 装盘',
    color: '#f59e0b',
  },
  deluxe_burger: {
    id: 'deluxe_burger',
    name: '霸王全料堡',
    emoji: '👑',
    score: 260,
    patience: 60,
    ingredients: ['bun', 'cooked_patty', 'chopped_lettuce'],
    stepsHint: '面包 + 熟肉饼 + 切生菜',
    color: '#f43f5e',
  },
};

export const RECIPE_LIST: RecipeDef[] = [
  RECIPES.sausage_plate,
  RECIPES.milk_tea,
  RECIPES.veggie_burger,
  RECIPES.meat_burger,
  RECIPES.deluxe_burger,
];

export const INGREDIENT_META: Record<
  IngredientId,
  { name: string; emoji: string; color: string; canPlate: boolean }
> = {
  bun: { name: '汉堡面包', emoji: '🍞', color: '#f59e0b', canPlate: true },
  raw_patty: { name: '生肉饼', emoji: '🥩', color: '#ef4444', canPlate: false },
  cooked_patty: { name: '熟肉饼', emoji: '🍖', color: '#92400e', canPlate: true },
  raw_lettuce: { name: '生菜', emoji: '🥬', color: '#22c55e', canPlate: false },
  chopped_lettuce: { name: '切碎生菜', emoji: '🥗', color: '#4ade80', canPlate: true },
  raw_sausage: { name: '生烤肠', emoji: '🥓', color: '#f87171', canPlate: false },
  cooked_sausage: { name: '熟烤肠', emoji: '🌭', color: '#ea580c', canPlate: true },
  burnt: { name: '黑暗料理', emoji: '💨', color: '#334155', canPlate: false },
};

export type HeldItem =
  | { kind: 'ingredient'; id: IngredientId }
  | { kind: 'plate'; ingredients: IngredientId[] }
  | { kind: 'milk_tea' }
  | { kind: 'extinguisher' };

export const COOK_TIMES = {
  chop_lettuce: 1.15,
  cook_patty: 3.4,
  cook_sausage: 2.8,
  burn_grace: 5.0, // seconds after cooked before catching fire
  brew_tea: 2.3,
  extinguish_time: 1.0,
};

export const RUSH_DURATION = 180; // 3 minutes
export const RUSH_HOUR_THRESHOLD = 45; // last 45s 1.5x score
export const ENDLESS_MAX_LIVES = 3;

export const STAR_THRESHOLDS = {
  1: 500,
  2: 1100,
  3: 1800,
  S: 2600,
};

/**
 * Resolve a plate's ingredients into a matching DishId (if complete).
 */
export function matchPlateToDish(ingredients: IngredientId[]): DishId | null {
  if (ingredients.length === 0) return null;
  const sorted = [...ingredients].sort().join('+');
  for (const r of RECIPE_LIST) {
    if (r.ingredients.length === 0) continue;
    const req = [...r.ingredients].sort().join('+');
    if (sorted === req) return r.id;
  }
  return null;
}

/**
 * Check whether adding `ing` onto `current` plate ingredients can still lead to a valid dish.
 */
export function canAddIngredientToPlate(
  current: IngredientId[],
  ing: IngredientId
): boolean {
  if (!INGREDIENT_META[ing].canPlate) return false;
  if (current.includes(ing)) return false;
  const next = [...current, ing];
  return RECIPE_LIST.some((r) => {
    if (r.ingredients.length === 0) return false;
    return next.every((i) => r.ingredients.includes(i));
  });
}

/**
 * Kitchen map legend (13 x 9):
 * Row 0: Customer counter zone (customers line up here)
 * Row 1: Top wall counters + 2 Serving windows + Tea machine + Plate rack
 * Row 2..7: Walkable kitchen floor with center island & side stations
 * Row 8: Bottom wall with ingredient crates & trash
 */
export function buildKitchenLayout(): TileType[][] {
  const layout: TileType[][] = Array.from({ length: GRID_ROWS }, () =>
    Array.from({ length: GRID_COLS }, () => 'floor' as TileType)
  );

  // Row 0: customer waiting area
  for (let c = 0; c < GRID_COLS; c++) {
    layout[0][c] = 'customer_zone';
  }

  // Row 1: top counter bar (serving windows, tea machine, plate rack)
  for (let c = 0; c < GRID_COLS; c++) {
    layout[1][c] = 'counter';
  }
  layout[1][2] = 'plate_rack';
  layout[1][5] = 'serving';
  layout[1][6] = 'serving';
  layout[1][7] = 'serving';
  layout[1][10] = 'tea_machine';

  // Left wall (col 0): stoves
  for (let r = 2; r <= 7; r++) {
    layout[r][0] = 'counter';
  }
  layout[3][0] = 'stove';
  layout[4][0] = 'stove';
  layout[5][0] = 'stove';

  // Right wall (col 12): cutting boards & trash
  for (let r = 2; r <= 7; r++) {
    layout[r][12] = 'counter';
  }
  layout[3][12] = 'cutting';
  layout[4][12] = 'cutting';
  layout[6][12] = 'trash';

  // Bottom wall (row 8): ingredient crates
  for (let c = 0; c < GRID_COLS; c++) {
    layout[8][c] = 'counter';
  }
  layout[8][2] = 'crate_bun';
  layout[8][4] = 'crate_patty';
  layout[8][6] = 'crate_lettuce';
  layout[8][8] = 'crate_sausage';
  layout[8][10] = 'plate_rack';

  // Center island (row 4..5, cols 4..8 — with gap in middle col 6? No, 3-tile pass-through island at row 4..5, cols 5..7 so wide corridors around!)
  layout[4][5] = 'counter';
  layout[4][6] = 'counter';
  layout[4][7] = 'counter';
  layout[5][5] = 'counter';
  layout[5][6] = 'counter';
  layout[5][7] = 'counter';

  return layout;
}
