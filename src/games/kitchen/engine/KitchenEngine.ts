import type { CharacterConfig } from '../../../types.ts';
import { kitchenSfx } from './audio.ts';
import {
  buildKitchenLayout,
  canAddIngredientToPlate,
  CANVAS_H,
  CANVAS_W,
  COOK_TIMES,
  ENDLESS_MAX_LIVES,
  EXPR,
  GRID_COLS,
  GRID_ROWS,
  INGREDIENT_META,
  matchPlateToDish,
  RECIPES,
  RUSH_DURATION,
  RUSH_HOUR_THRESHOLD,
  STAR_THRESHOLDS,
  TILE_SIZE,
  type DishId,
  type HeldItem,
  type IngredientId,
  type KitchenPlayersMode,
  type KitchenRuleMode,
  type TileType,
} from './config.ts';

export interface KitchenAssets {
  roster: CharacterConfig[];
  heads: Map<string, HTMLImageElement>;
}

export interface OrderSnapshot {
  id: number;
  slot: number;
  dishId: DishId;
  charId: string;
  charName: string;
  patience: number;
  maxPatience: number;
  expr: number;
}

export interface KitchenHudSnapshot {
  score: number;
  combo: number;
  maxCombo: number;
  servedCount: number;
  failedCount: number;
  timeLeft: number;
  elapsed: number;
  lives: number;
  maxLives: number;
  isRushHour: boolean;
  ruleMode: KitchenRuleMode;
  playersMode: KitchenPlayersMode;
  orders: OrderSnapshot[];
  banner: string | null;
}

export interface KitchenResult {
  score: number;
  servedCount: number;
  failedCount: number;
  maxCombo: number;
  firesExtinguished: number;
  stars: 0 | 1 | 2 | 3 | 4; // 4 = S rank
  ruleMode: KitchenRuleMode;
  playersMode: KitchenPlayersMode;
  elapsed: number;
}

interface StationState {
  item: HeldItem | null;
  progress: number; // 0..1 for chop/cook/brew
  burnTimer: number; // seconds after cooked
  onFire: boolean;
  fireExtinguish: number; // 0..1
  teaBrewing: boolean;
  warnCooldown: number;
}

interface Chef {
  slot: 0 | 1;
  char: CharacterConfig;
  x: number;
  y: number;
  vx: number;
  vy: number;
  fx: number;
  fy: number;
  held: HeldItem | null;
  dashTimer: number;
  dashCd: number;
  stunTimer: number;
  expr: number;
  exprTimer: number;
  walkPhase: number;
  chopSoundCd: number;
  spraySoundCd: number;
  isChopping: boolean;
  isSpraying: boolean;
  focusRow: number;
  focusCol: number;
}

interface Customer {
  id: number;
  slot: number; // 0..3
  char: CharacterConfig;
  dishId: DishId;
  patience: number;
  maxPatience: number;
  state: 'waiting' | 'happy' | 'angry';
  stateTimer: number;
  enterT: number;
}

interface FloatingText {
  x: number;
  y: number;
  text: string;
  color: string;
  life: number;
  maxLife: number;
  size: number;
}

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  color: string;
  size: number;
  life: number;
  maxLife: number;
}

const CUSTOMER_SLOTS_COL = [2.2, 5.0, 7.8, 10.6];
const CHEF_RADIUS = 22;
const CHEF_SPEED = 275;
const DASH_SPEED = 590;

export class KitchenEngine {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private assets: KitchenAssets;
  private onHud: (hud: KitchenHudSnapshot) => void;
  private onGameOver: (res: KitchenResult) => void;

  private layout: TileType[][] = buildKitchenLayout();
  private stations: Map<string, StationState> = new Map();
  private chefs: Chef[] = [];
  private customers: Customer[] = [];
  private particles: Particle[] = [];
  private floaters: FloatingText[] = [];

  private keys = new Set<string>();
  private rafId = 0;
  private lastTs = 0;
  private running = false;
  private paused = false;

  private playersMode: KitchenPlayersMode = '1p';
  private ruleMode: KitchenRuleMode = 'rush';
  private score = 0;
  private combo = 0;
  private maxCombo = 0;
  private servedCount = 0;
  private failedCount = 0;
  private firesExtinguished = 0;
  private timeLeft = RUSH_DURATION;
  private elapsed = 0;
  private lives = ENDLESS_MAX_LIVES;
  private rushHourAnnounced = false;

  private nextCustomerId = 1;
  private spawnTimer = 0.8;
  private hudTimer = 0;
  private shakeTimer = 0;
  private banner: string | null = null;
  private bannerTimer = 0;

  private keyDownHandler: (e: KeyboardEvent) => void;
  private keyUpHandler: (e: KeyboardEvent) => void;

  constructor(
    canvas: HTMLCanvasElement,
    assets: KitchenAssets,
    callbacks: {
      onHud: (hud: KitchenHudSnapshot) => void;
      onGameOver: (res: KitchenResult) => void;
    }
  ) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d')!;
    this.assets = assets;
    this.onHud = callbacks.onHud;
    this.onGameOver = callbacks.onGameOver;

    this.resize();

    this.keyDownHandler = (e) => {
      const code = e.code;
      if (
        [
          'Space',
          'ArrowUp',
          'ArrowDown',
          'ArrowLeft',
          'ArrowRight',
          'Enter',
          'Slash',
        ].includes(code)
      ) {
        if (this.running && !this.paused) e.preventDefault();
      }
      if (!this.keys.has(code)) {
        this.keys.add(code);
        if (this.running && !this.paused) {
          this.handleKeyPress(code);
        }
      }
    };

    this.keyUpHandler = (e) => {
      this.keys.delete(e.code);
    };

    window.addEventListener('keydown', this.keyDownHandler);
    window.addEventListener('keyup', this.keyUpHandler);
  }

  public start(opts: {
    playersMode: KitchenPlayersMode;
    ruleMode: KitchenRuleMode;
    p1CharId: string;
    p2CharId: string;
  }) {
    this.playersMode = opts.playersMode;
    this.ruleMode = opts.ruleMode;
    this.layout = buildKitchenLayout();
    this.stations.clear();
    this.customers = [];
    this.particles = [];
    this.floaters = [];

    this.score = 0;
    this.combo = 0;
    this.maxCombo = 0;
    this.servedCount = 0;
    this.failedCount = 0;
    this.firesExtinguished = 0;
    this.timeLeft = RUSH_DURATION;
    this.elapsed = 0;
    this.lives = ENDLESS_MAX_LIVES;
    this.rushHourAnnounced = false;
    this.spawnTimer = 0.6;
    this.shakeTimer = 0;
    this.banner = '🔔 食堂开饭啦！快给同学上菜！';
    this.bannerTimer = 2.6;

    // Place fire extinguisher on counter next to stoves (row 2, col 0)
    this.getStation(2, 0).item = { kind: 'extinguisher' };
    // Pre-place 2 clean plates on center island for immediate convenience
    this.getStation(4, 5).item = { kind: 'plate', ingredients: [] };
    this.getStation(4, 7).item = { kind: 'plate', ingredients: [] };

    const p1Char =
      this.assets.roster.find((c) => c.id === opts.p1CharId) || this.assets.roster[0];
    const p2Char =
      this.assets.roster.find((c) => c.id === opts.p2CharId) ||
      this.assets.roster[1] ||
      this.assets.roster[0];

    this.chefs = [
      this.createChef(0, p1Char, 3.5 * TILE_SIZE, 4.5 * TILE_SIZE),
    ];
    if (opts.playersMode === '2p') {
      this.chefs.push(this.createChef(1, p2Char, 9.5 * TILE_SIZE, 4.5 * TILE_SIZE));
    }

    // Spawn 2 initial orders right away
    this.spawnCustomer();
    this.spawnCustomer();

    this.running = true;
    this.paused = false;
    this.lastTs = performance.now();
    this.emitHud();
    cancelAnimationFrame(this.rafId);
    this.rafId = requestAnimationFrame(this.loop);
  }

  public resize() {
    const rect = this.canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = Math.round(rect.width * dpr);
    const h = Math.round(rect.height * dpr);
    if (this.canvas.width !== w || this.canvas.height !== h) {
      this.canvas.width = w;
      this.canvas.height = h;
    }
  }

  public togglePause(): boolean {
    if (!this.running) return false;
    this.paused = !this.paused;
    if (!this.paused) {
      this.lastTs = performance.now();
    }
    return this.paused;
  }

  public destroy() {
    this.running = false;
    cancelAnimationFrame(this.rafId);
    window.removeEventListener('keydown', this.keyDownHandler);
    window.removeEventListener('keyup', this.keyUpHandler);
  }

  private createChef(slot: 0 | 1, char: CharacterConfig, x: number, y: number): Chef {
    return {
      slot,
      char,
      x,
      y,
      vx: 0,
      vy: 0,
      fx: 0,
      fy: -1,
      held: null,
      dashTimer: 0,
      dashCd: 0,
      stunTimer: 0,
      expr: EXPR.SMILE,
      exprTimer: 0,
      walkPhase: 0,
      chopSoundCd: 0,
      spraySoundCd: 0,
      isChopping: false,
      isSpraying: false,
      focusRow: -1,
      focusCol: -1,
    };
  }

  private stationKey(r: number, c: number): string {
    return `${r},${c}`;
  }

  private getStation(r: number, c: number): StationState {
    const key = this.stationKey(r, c);
    let st = this.stations.get(key);
    if (!st) {
      st = {
        item: null,
        progress: 0,
        burnTimer: 0,
        onFire: false,
        fireExtinguish: 0,
        teaBrewing: false,
        warnCooldown: 0,
      };
      this.stations.set(key, st);
    }
    return st;
  }

  private handleKeyPress(code: string) {
    // 1P Interact: Space or KeyF
    if (code === 'Space' || code === 'KeyF') {
      if (this.chefs[0]) this.interact(this.chefs[0]);
    }
    // 1P Action / Dash: ShiftLeft or KeyG or KeyE
    if (code === 'ShiftLeft' || code === 'KeyG' || code === 'KeyE') {
      if (this.chefs[0]) this.triggerActionOrDash(this.chefs[0]);
    }

    // 2P Interact: Enter or KeyK or Slash
    if (code === 'Enter' || code === 'KeyK' || code === 'Slash') {
      if (this.chefs[1]) this.interact(this.chefs[1]);
    }
    // 2P Action / Dash: ShiftRight or KeyL or Period
    if (code === 'ShiftRight' || code === 'KeyL' || code === 'Period') {
      if (this.chefs[1]) this.triggerActionOrDash(this.chefs[1]);
    }
  }

  private isActionHeld(slot: 0 | 1): boolean {
    if (slot === 0) {
      return this.keys.has('ShiftLeft') || this.keys.has('KeyG') || this.keys.has('KeyE');
    }
    return this.keys.has('ShiftRight') || this.keys.has('KeyL') || this.keys.has('Period');
  }

  private isInteractHeld(slot: 0 | 1): boolean {
    if (slot === 0) {
      return this.keys.has('Space') || this.keys.has('KeyF');
    }
    return this.keys.has('Enter') || this.keys.has('KeyK') || this.keys.has('Slash');
  }

  private setChefExpr(chef: Chef, expr: number, duration = 0.8) {
    chef.expr = expr;
    chef.exprTimer = duration;
  }

  private addFloater(x: number, y: number, text: string, color: string, size = 18) {
    this.floaters.push({ x, y, text, color, life: 1.05, maxLife: 1.05, size });
  }

  private burstParticles(
    x: number,
    y: number,
    color: string,
    count = 10,
    speed = 110
  ) {
    for (let i = 0; i < count; i++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = speed * (0.35 + Math.random() * 0.85);
      this.particles.push({
        x,
        y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd - 20,
        color,
        size: 3 + Math.random() * 4,
        life: 0.45 + Math.random() * 0.35,
        maxLife: 0.8,
      });
    }
  }

  private triggerActionOrDash(chef: Chef) {
    if (chef.stunTimer > 0) return;

    // If facing a cutting board with raw_lettuce, give an immediate chop tap boost
    if (chef.focusRow >= 0 && chef.focusCol >= 0) {
      const tile = this.layout[chef.focusRow][chef.focusCol];
      const st = this.getStation(chef.focusRow, chef.focusCol);
      if (
        tile === 'cutting' &&
        st.item?.kind === 'ingredient' &&
        st.item.id === 'raw_lettuce'
      ) {
        st.progress = Math.min(1, st.progress + 0.14);
        kitchenSfx.chop();
        this.setChefExpr(chef, EXPR.SHOUT, 0.35);
        this.burstParticles(
          (chef.focusCol + 0.5) * TILE_SIZE,
          (chef.focusRow + 0.5) * TILE_SIZE,
          '#4ade80',
          5,
          75
        );
        if (st.progress >= 1) {
          st.item = { kind: 'ingredient', id: 'chopped_lettuce' };
          st.progress = 0;
          kitchenSfx.cookReady();
        }
        return;
      }

      // If holding extinguisher and facing fire, don't dash — spray instead!
      if (chef.held?.kind === 'extinguisher' && st.onFire) {
        return;
      }
    }

    // Otherwise Dash!
    if (chef.dashCd <= 0) {
      chef.dashTimer = 0.16;
      chef.dashCd = 0.85;
      kitchenSfx.dash();
      this.setChefExpr(chef, EXPR.COOL, 0.45);
      this.burstParticles(chef.x, chef.y + 10, '#f8fafc', 7, 70);
    }
  }

  private interact(chef: Chef) {
    if (chef.stunTimer > 0) return;
    if (chef.focusRow < 0 || chef.focusCol < 0) return;

    const r = chef.focusRow;
    const c = chef.focusCol;
    const tile = this.layout[r][c];
    const st = this.getStation(r, c);
    const tx = (c + 0.5) * TILE_SIZE;
    const ty = (r + 0.5) * TILE_SIZE;

    // 1. Holding extinguisher facing fire -> let spray logic handle it (and don't drop it)
    if (chef.held?.kind === 'extinguisher' && st.onFire) {
      return;
    }

    // 2. Trash can
    if (tile === 'trash') {
      if (!chef.held) return;
      if (chef.held.kind === 'extinguisher') {
        this.addFloater(tx, ty - 16, '灭火器不能扔！', '#f87171', 15);
        return;
      }
      if (chef.held.kind === 'plate') {
        if (chef.held.ingredients.length > 0) {
          chef.held = { kind: 'plate', ingredients: [] };
          kitchenSfx.trash();
          this.addFloater(tx, ty - 16, '已倒掉！', '#94a3b8', 15);
          this.burstParticles(tx, ty, '#94a3b8', 8, 80);
        }
        return;
      }
      chef.held = null;
      kitchenSfx.trash();
      this.addFloater(tx, ty - 16, '扔进垃圾桶', '#94a3b8', 15);
      this.burstParticles(tx, ty, '#94a3b8', 8, 80);
      return;
    }

    // 3. Serving window
    if (tile === 'serving') {
      if (!chef.held) return;
      let dishId: DishId | null = null;
      if (chef.held.kind === 'milk_tea') {
        dishId = 'milk_tea';
      } else if (chef.held.kind === 'plate') {
        dishId = matchPlateToDish(chef.held.ingredients);
      }
      if (!dishId) {
        kitchenSfx.serveWrong();
        this.setChefExpr(chef, EXPR.SURPRISE, 0.7);
        this.addFloater(tx, ty - 18, '菜还没做好！', '#fb923c', 16);
        return;
      }
      this.tryServeDish(chef, dishId, tx, ty);
      return;
    }

    // 4. Ingredient Crates
    const crateMap: Partial<Record<TileType, IngredientId>> = {
      crate_bun: 'bun',
      crate_patty: 'raw_patty',
      crate_lettuce: 'raw_lettuce',
      crate_sausage: 'raw_sausage',
    };
    const crateIng = crateMap[tile];
    if (crateIng) {
      if (!chef.held) {
        chef.held = { kind: 'ingredient', id: crateIng };
        kitchenSfx.pickup();
        return;
      }
      // Direct plate assembly if holding plate and crate is bun
      if (
        chef.held.kind === 'plate' &&
        canAddIngredientToPlate(chef.held.ingredients, crateIng)
      ) {
        chef.held.ingredients.push(crateIng);
        kitchenSfx.pickup();
        this.burstParticles(tx, ty, '#fde047', 6, 70);
        return;
      }
      // Put back same raw ingredient
      if (chef.held.kind === 'ingredient' && chef.held.id === crateIng) {
        chef.held = null;
        kitchenSfx.drop();
      }
      return;
    }

    // 5. Plate Rack
    if (tile === 'plate_rack') {
      if (!chef.held) {
        chef.held = { kind: 'plate', ingredients: [] };
        kitchenSfx.pickup();
        return;
      }
      // Auto-plate ready ingredient in hand!
      if (
        chef.held.kind === 'ingredient' &&
        canAddIngredientToPlate([], chef.held.id)
      ) {
        chef.held = { kind: 'plate', ingredients: [chef.held.id] };
        kitchenSfx.pickup();
        this.burstParticles(tx, ty, '#fde047', 6, 70);
        return;
      }
      // Return empty plate
      if (chef.held.kind === 'plate' && chef.held.ingredients.length === 0) {
        chef.held = null;
        kitchenSfx.drop();
      }
      return;
    }

    // 6. Tea Machine
    if (tile === 'tea_machine') {
      if (st.item?.kind === 'milk_tea' && !chef.held) {
        chef.held = st.item;
        st.item = null;
        st.progress = 0;
        kitchenSfx.pickup();
        return;
      }
      if (!st.teaBrewing && !st.item && !chef.held) {
        st.teaBrewing = true;
        st.progress = 0;
        kitchenSfx.pickup();
        this.addFloater(tx, ty - 18, '🧋 冲泡中...', '#c084fc', 15);
        return;
      }
      return;
    }

    // 7. Stove
    if (tile === 'stove') {
      if (st.onFire) {
        kitchenSfx.serveWrong();
        this.setChefExpr(chef, EXPR.SURPRISE, 0.6);
        this.addFloater(tx, ty - 18, '🔥 快拿灭火器！', '#ef4444', 16);
        return;
      }
      // Scoop cooked food onto plate
      if (
        chef.held?.kind === 'plate' &&
        st.item?.kind === 'ingredient' &&
        canAddIngredientToPlate(chef.held.ingredients, st.item.id)
      ) {
        chef.held.ingredients.push(st.item.id);
        st.item = null;
        st.progress = 0;
        st.burnTimer = 0;
        kitchenSfx.pickup();
        this.burstParticles(tx, ty, '#fde047', 8, 80);
        return;
      }
      // Place cookable raw ingredient on empty stove
      if (
        !st.item &&
        chef.held?.kind === 'ingredient' &&
        (chef.held.id === 'raw_patty' || chef.held.id === 'raw_sausage')
      ) {
        st.item = chef.held;
        st.progress = 0;
        st.burnTimer = 0;
        chef.held = null;
        kitchenSfx.drop();
        return;
      }
      // Pick up item from stove when empty-handed
      if (st.item && !chef.held) {
        chef.held = st.item;
        st.item = null;
        st.progress = 0;
        st.burnTimer = 0;
        kitchenSfx.pickup();
        return;
      }
      if (!st.item && chef.held) {
        this.addFloater(tx, ty - 18, '只能煎肉饼或烤肠', '#fbbf24', 14);
      }
      return;
    }

    // 8. Cutting Board
    if (tile === 'cutting') {
      // Scoop chopped lettuce onto plate
      if (
        chef.held?.kind === 'plate' &&
        st.item?.kind === 'ingredient' &&
        canAddIngredientToPlate(chef.held.ingredients, st.item.id)
      ) {
        chef.held.ingredients.push(st.item.id);
        st.item = null;
        st.progress = 0;
        kitchenSfx.pickup();
        this.burstParticles(tx, ty, '#4ade80', 8, 80);
        return;
      }
      // Place raw lettuce on empty cutting board
      if (
        !st.item &&
        chef.held?.kind === 'ingredient' &&
        chef.held.id === 'raw_lettuce'
      ) {
        st.item = chef.held;
        st.progress = 0;
        chef.held = null;
        kitchenSfx.drop();
        return;
      }
      // Pick up from cutting board
      if (st.item && !chef.held) {
        chef.held = st.item;
        st.item = null;
        st.progress = 0;
        kitchenSfx.pickup();
        return;
      }
      // Otherwise allow placing general counter item on empty cutting board? Better to guide user
      if (!st.item && chef.held) {
        this.addFloater(tx, ty - 18, '切菜板用来切生菜🥬', '#4ade80', 14);
      }
      return;
    }

    // 9. Normal Counter (general surface + smart plate combining)
    if (tile === 'counter') {
      // Case A: Player holds plate, counter holds plateable ingredient -> combine into player's plate
      if (
        chef.held?.kind === 'plate' &&
        st.item?.kind === 'ingredient' &&
        canAddIngredientToPlate(chef.held.ingredients, st.item.id)
      ) {
        chef.held.ingredients.push(st.item.id);
        st.item = null;
        kitchenSfx.pickup();
        this.burstParticles(tx, ty, '#fde047', 6, 70);
        return;
      }
      // Case B: Player holds plateable ingredient, counter holds plate -> combine onto counter's plate
      if (
        chef.held?.kind === 'ingredient' &&
        st.item?.kind === 'plate' &&
        canAddIngredientToPlate(st.item.ingredients, chef.held.id)
      ) {
        st.item.ingredients.push(chef.held.id);
        chef.held = null;
        kitchenSfx.drop();
        this.burstParticles(tx, ty, '#fde047', 6, 70);
        return;
      }
      // Case C: Both hold plates -> try merge non-empty into the other
      if (chef.held?.kind === 'plate' && st.item?.kind === 'plate') {
        const canMergeIntoStation =
          chef.held.ingredients.length > 0 &&
          chef.held.ingredients.every((ing) =>
            canAddIngredientToPlate(st.item!.kind === 'plate' ? st.item!.ingredients : [], ing)
          );
        if (canMergeIntoStation) {
          for (const ing of chef.held.ingredients) {
            st.item.ingredients.push(ing);
          }
          chef.held.ingredients = [];
          kitchenSfx.drop();
          this.burstParticles(tx, ty, '#fde047', 6, 70);
          return;
        }
      }

      // Place / Pick up / Swap
      if (chef.held && !st.item) {
        st.item = chef.held;
        chef.held = null;
        kitchenSfx.drop();
      } else if (!chef.held && st.item) {
        chef.held = st.item;
        st.item = null;
        kitchenSfx.pickup();
      } else if (chef.held && st.item) {
        const tmp = st.item;
        st.item = chef.held;
        chef.held = tmp;
        kitchenSfx.pickup();
      }
    }
  }

  private tryServeDish(chef: Chef, dishId: DishId, tx: number, ty: number) {
    // Find most urgent waiting customer requesting this dishId
    const matching = this.customers
      .filter((cu) => cu.state === 'waiting' && cu.dishId === dishId)
      .sort((a, b) => a.patience / a.maxPatience - b.patience / b.maxPatience);

    if (matching.length === 0) {
      kitchenSfx.serveWrong();
      this.setChefExpr(chef, EXPR.SAD, 0.8);
      this.addFloater(tx, ty - 20, '没人点这道菜！', '#f87171', 16);
      return;
    }

    const target = matching[0];
    target.state = 'happy';
    target.stateTimer = 0.7;

    chef.held = null;
    this.combo += 1;
    this.maxCombo = Math.max(this.maxCombo, this.combo);
    this.servedCount += 1;

    const recipe = RECIPES[dishId];
    const patienceRatio = target.patience / target.maxPatience;
    const tip = Math.round(patienceRatio * 45);
    const comboBonus = Math.min(4, this.combo - 1) * 15;
    const isRush = this.isRushHour();
    const earned = Math.round((recipe.score + tip + comboBonus) * (isRush ? 1.5 : 1));
    this.score += earned;

    kitchenSfx.serveSuccess(this.combo);
    this.setChefExpr(chef, EXPR.CELEBRATE, 1.0);

    const cx = CUSTOMER_SLOTS_COL[target.slot] * TILE_SIZE;
    const cy = TILE_SIZE * 0.55;
    this.addFloater(
      cx,
      cy,
      `+${earned}${this.combo >= 2 ? ` (${this.combo}连击!)` : ''}`,
      '#fde047',
      20
    );
    this.burstParticles(cx, cy, '#fde047', 16, 135);
    this.burstParticles(tx, ty, '#4ade80', 10, 90);
    this.emitHud();
  }

  private isRushHour(): boolean {
    if (this.ruleMode === 'rush') {
      return this.timeLeft <= RUSH_HOUR_THRESHOLD;
    }
    return this.elapsed >= 90;
  }

  private spawnCustomer() {
    const usedSlots = new Set(this.customers.map((c) => c.slot));
    const freeSlots = [0, 1, 2, 3].filter((s) => !usedSlots.has(s));
    if (freeSlots.length === 0) return;

    const slot = freeSlots[Math.floor(Math.random() * freeSlots.length)];

    // Pick a student not currently waiting
    const activeCharIds = new Set(this.customers.map((c) => c.char.id));
    const pool = this.assets.roster.filter((c) => !activeCharIds.has(c.id));
    const char =
      pool.length > 0
        ? pool[Math.floor(Math.random() * pool.length)]
        : this.assets.roster[Math.floor(Math.random() * this.assets.roster.length)];

    // Progressive recipe pool
    const dishPool: DishId[] = ['sausage_plate', 'milk_tea', 'veggie_burger'];
    if (this.elapsed > 15 || this.servedCount >= 2) {
      dishPool.push('meat_burger');
    }
    if (this.elapsed > 45 || this.servedCount >= 5) {
      dishPool.push('deluxe_burger');
    }
    const dishId = dishPool[Math.floor(Math.random() * dishPool.length)];
    const recipe = RECIPES[dishId];

    // Slightly tighter patience in endless mode as time goes on
    const speedFactor =
      this.ruleMode === 'endless' ? Math.max(0.65, 1 - this.elapsed * 0.0014) : 1;
    const maxPatience = recipe.patience * speedFactor;

    this.customers.push({
      id: this.nextCustomerId++,
      slot,
      char,
      dishId,
      patience: maxPatience,
      maxPatience,
      state: 'waiting',
      stateTimer: 0,
      enterT: 0,
    });
  }

  private loop = (ts: number) => {
    if (!this.running) return;
    const dt = Math.min(0.05, (ts - this.lastTs) / 1000);
    this.lastTs = ts;

    if (!this.paused) {
      this.update(dt);
    }
    this.render();
    this.rafId = requestAnimationFrame(this.loop);
  };

  private update(dt: number) {
    this.elapsed += dt;

    if (this.bannerTimer > 0) {
      this.bannerTimer -= dt;
      if (this.bannerTimer <= 0) this.banner = null;
    }

    if (this.shakeTimer > 0) {
      this.shakeTimer -= dt;
    }

    if (this.ruleMode === 'rush') {
      this.timeLeft = Math.max(0, this.timeLeft - dt);
      if (this.timeLeft <= RUSH_HOUR_THRESHOLD && !this.rushHourAnnounced) {
        this.rushHourAnnounced = true;
        this.banner = '🔥 下课铃响！最后45秒午休高峰 1.5倍得分！';
        this.bannerTimer = 3.5;
        kitchenSfx.rushBell();
      }
      if (this.timeLeft <= 0) {
        this.finishGame();
        return;
      }
    }

    this.updateChefs(dt);
    this.updateStations(dt);
    this.updateCustomers(dt);
    this.updateParticles(dt);

    this.hudTimer += dt;
    if (this.hudTimer >= 0.12) {
      this.hudTimer = 0;
      this.emitHud();
    }
  }

  private updateChefs(dt: number) {
    for (const chef of this.chefs) {
      chef.isChopping = false;
      chef.isSpraying = false;
      if (chef.dashCd > 0) chef.dashCd -= dt;
      if (chef.dashTimer > 0) chef.dashTimer -= dt;
      if (chef.stunTimer > 0) chef.stunTimer -= dt;
      if (chef.chopSoundCd > 0) chef.chopSoundCd -= dt;
      if (chef.spraySoundCd > 0) chef.spraySoundCd -= dt;
      if (chef.exprTimer > 0) {
        chef.exprTimer -= dt;
        if (chef.exprTimer <= 0) chef.expr = EXPR.SMILE;
      }

      let ix = 0;
      let iy = 0;
      if (chef.stunTimer <= 0) {
        if (chef.slot === 0) {
          if (this.keys.has('KeyA')) ix -= 1;
          if (this.keys.has('KeyD')) ix += 1;
          if (this.keys.has('KeyW')) iy -= 1;
          if (this.keys.has('KeyS')) iy += 1;
          // In 1P mode, arrow keys also work for convenience!
          if (this.playersMode === '1p') {
            if (this.keys.has('ArrowLeft')) ix -= 1;
            if (this.keys.has('ArrowRight')) ix += 1;
            if (this.keys.has('ArrowUp')) iy -= 1;
            if (this.keys.has('ArrowDown')) iy += 1;
          }
        } else {
          if (this.keys.has('ArrowLeft')) ix -= 1;
          if (this.keys.has('ArrowRight')) ix += 1;
          if (this.keys.has('ArrowUp')) iy -= 1;
          if (this.keys.has('ArrowDown')) iy += 1;
        }
      }

      const len = Math.hypot(ix, iy);
      if (len > 0) {
        ix /= len;
        iy /= len;
        chef.fx = ix;
        chef.fy = iy;
        chef.walkPhase += dt * 14;
      }

      if (chef.stunTimer > 0) {
        chef.vx *= Math.pow(0.05, dt);
        chef.vy *= Math.pow(0.05, dt);
      } else if (chef.dashTimer > 0) {
        chef.vx = chef.fx * DASH_SPEED;
        chef.vy = chef.fy * DASH_SPEED;
      } else {
        chef.vx = ix * CHEF_SPEED;
        chef.vy = iy * CHEF_SPEED;
      }

      // Move X & resolve tile collision
      chef.x += chef.vx * dt;
      this.resolveTileCollision(chef);
      // Move Y & resolve tile collision
      chef.y += chef.vy * dt;
      this.resolveTileCollision(chef);

      // Compute focused station tile right in front of chef
      this.updateFocusTile(chef);

      // Continuous chopping when holding Action key on cutting board
      if (
        chef.stunTimer <= 0 &&
        this.isActionHeld(chef.slot) &&
        chef.focusRow >= 0 &&
        chef.focusCol >= 0
      ) {
        const tile = this.layout[chef.focusRow][chef.focusCol];
        const st = this.getStation(chef.focusRow, chef.focusCol);
        if (
          tile === 'cutting' &&
          st.item?.kind === 'ingredient' &&
          st.item.id === 'raw_lettuce'
        ) {
          chef.isChopping = true;
          st.progress += dt / COOK_TIMES.chop_lettuce;
          chef.expr = EXPR.SHOUT;
          chef.exprTimer = 0.2;
          if (chef.chopSoundCd <= 0) {
            chef.chopSoundCd = 0.2;
            kitchenSfx.chop();
            this.burstParticles(
              (chef.focusCol + 0.5) * TILE_SIZE,
              (chef.focusRow + 0.5) * TILE_SIZE,
              '#4ade80',
              4,
              65
            );
          }
          if (st.progress >= 1) {
            st.item = { kind: 'ingredient', id: 'chopped_lettuce' };
            st.progress = 0;
            kitchenSfx.cookReady();
            this.addFloater(
              (chef.focusCol + 0.5) * TILE_SIZE,
              chef.focusRow * TILE_SIZE,
              '🥗 切好啦!',
              '#4ade80',
              15
            );
          }
        }
      }

      // Continuous extinguisher spraying when holding extinguisher & (Action OR Interact)
      if (
        chef.stunTimer <= 0 &&
        chef.held?.kind === 'extinguisher' &&
        (this.isActionHeld(chef.slot) || this.isInteractHeld(chef.slot)) &&
        chef.focusRow >= 0 &&
        chef.focusCol >= 0
      ) {
        const st = this.getStation(chef.focusRow, chef.focusCol);
        if (st.onFire) {
          chef.isSpraying = true;
          chef.expr = EXPR.NERVOUS;
          chef.exprTimer = 0.2;
          st.fireExtinguish += dt / COOK_TIMES.extinguish_time;
          const fx = (chef.focusCol + 0.5) * TILE_SIZE;
          const fy = (chef.focusRow + 0.5) * TILE_SIZE;
          if (chef.spraySoundCd <= 0) {
            chef.spraySoundCd = 0.14;
            kitchenSfx.extinguish();
            this.burstParticles(fx, fy, '#e2e8f0', 8, 95);
          }
          if (st.fireExtinguish >= 1) {
            st.onFire = false;
            st.fireExtinguish = 0;
            this.firesExtinguished += 1;
            kitchenSfx.cookReady();
            this.setChefExpr(chef, EXPR.COOL, 0.9);
            this.addFloater(fx, fy - 16, '🧯 灭火成功！', '#38bdf8', 17);
          }
        }
      }
    }

    // Chef-vs-Chef collision & 2P dash bump!
    if (this.chefs.length === 2) {
      const a = this.chefs[0];
      const b = this.chefs[1];
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const dist = Math.hypot(dx, dy);
      const minDist = CHEF_RADIUS * 2.05;
      if (dist > 0.001 && dist < minDist) {
        const nx = dx / dist;
        const ny = dy / dist;
        const overlap = (minDist - dist) * 0.52;
        a.x -= nx * overlap;
        a.y -= ny * overlap;
        b.x += nx * overlap;
        b.y += ny * overlap;

        // Dash knockback chaos!
        if (a.dashTimer > 0 && b.stunTimer <= 0) {
          b.vx = nx * 420;
          b.vy = ny * 420;
          b.stunTimer = 0.45;
          this.setChefExpr(b, EXPR.SURPRISE, 0.8);
          this.setChefExpr(a, EXPR.LAUGH, 0.7);
          kitchenSfx.bump();
          this.addFloater(b.x, b.y - 26, '哎哟！别撞我！', '#fb7185', 15);
          this.burstParticles((a.x + b.x) / 2, (a.y + b.y) / 2, '#fde047', 10, 120);
        } else if (b.dashTimer > 0 && a.stunTimer <= 0) {
          a.vx = -nx * 420;
          a.vy = -ny * 420;
          a.stunTimer = 0.45;
          this.setChefExpr(a, EXPR.SURPRISE, 0.8);
          this.setChefExpr(b, EXPR.LAUGH, 0.7);
          kitchenSfx.bump();
          this.addFloater(a.x, a.y - 26, '让一让！', '#38bdf8', 15);
          this.burstParticles((a.x + b.x) / 2, (a.y + b.y) / 2, '#fde047', 10, 120);
        }

        this.resolveTileCollision(a);
        this.resolveTileCollision(b);
      }
    }
  }

  private resolveTileCollision(chef: Chef) {
    const minC = Math.max(0, Math.floor((chef.x - CHEF_RADIUS) / TILE_SIZE));
    const maxC = Math.min(GRID_COLS - 1, Math.floor((chef.x + CHEF_RADIUS) / TILE_SIZE));
    const minR = Math.max(0, Math.floor((chef.y - CHEF_RADIUS) / TILE_SIZE));
    const maxR = Math.min(GRID_ROWS - 1, Math.floor((chef.y + CHEF_RADIUS) / TILE_SIZE));

    for (let r = minR; r <= maxR; r++) {
      for (let c = minC; c <= maxC; c++) {
        if (this.layout[r][c] === 'floor') continue;
        const rx = c * TILE_SIZE;
        const ry = r * TILE_SIZE;
        const closestX = Math.max(rx, Math.min(chef.x, rx + TILE_SIZE));
        const closestY = Math.max(ry, Math.min(chef.y, ry + TILE_SIZE));
        const dx = chef.x - closestX;
        const dy = chef.y - closestY;
        const distSq = dx * dx + dy * dy;
        if (distSq < CHEF_RADIUS * CHEF_RADIUS) {
          const dist = Math.sqrt(distSq);
          if (dist > 0.0001) {
            const push = CHEF_RADIUS - dist;
            chef.x += (dx / dist) * push;
            chef.y += (dy / dist) * push;
          } else {
            chef.y += CHEF_RADIUS;
          }
        }
      }
    }
  }

  private updateFocusTile(chef: Chef) {
    const probeDist = CHEF_RADIUS + 20;
    const px = chef.x + chef.fx * probeDist;
    const py = chef.y + chef.fy * probeDist;
    const c = Math.floor(px / TILE_SIZE);
    const r = Math.floor(py / TILE_SIZE);
    if (
      r >= 1 &&
      r < GRID_ROWS &&
      c >= 0 &&
      c < GRID_COLS &&
      this.layout[r][c] !== 'floor' &&
      this.layout[r][c] !== 'customer_zone'
    ) {
      chef.focusRow = r;
      chef.focusCol = c;
      return;
    }

    // Fallback: check slightly closer or cardinal neighbor in facing direction
    const c2 = Math.floor((chef.x + Math.sign(chef.fx) * 34) / TILE_SIZE);
    const r2 = Math.floor((chef.y + Math.sign(chef.fy) * 34) / TILE_SIZE);
    if (
      r2 >= 1 &&
      r2 < GRID_ROWS &&
      c2 >= 0 &&
      c2 < GRID_COLS &&
      this.layout[r2][c2] !== 'floor' &&
      this.layout[r2][c2] !== 'customer_zone'
    ) {
      chef.focusRow = r2;
      chef.focusCol = c2;
      return;
    }

    chef.focusRow = -1;
    chef.focusCol = -1;
  }

  private updateStations(dt: number) {
    for (let r = 1; r < GRID_ROWS; r++) {
      for (let c = 0; c < GRID_COLS; c++) {
        const tile = this.layout[r][c];
        const st = this.stations.get(this.stationKey(r, c));
        if (!st) continue;
        const tx = (c + 0.5) * TILE_SIZE;
        const ty = (r + 0.5) * TILE_SIZE;

        // Tea machine brewing
        if (tile === 'tea_machine' && st.teaBrewing) {
          st.progress += dt / COOK_TIMES.brew_tea;
          if (Math.random() < 0.15) {
            this.particles.push({
              x: tx + (Math.random() - 0.5) * 20,
              y: ty - 8,
              vx: (Math.random() - 0.5) * 16,
              vy: -35 - Math.random() * 25,
              color: '#d8b4fe',
              size: 4,
              life: 0.45,
              maxLife: 0.45,
            });
          }
          if (st.progress >= 1) {
            st.teaBrewing = false;
            st.progress = 0;
            st.item = { kind: 'milk_tea' };
            kitchenSfx.cookReady();
            this.addFloater(tx, ty - 18, '🧋 奶茶好啦!', '#d8b4fe', 15);
          }
        }

        // Stove cooking / burning / fire
        if (tile === 'stove') {
          if (st.onFire) {
            if (Math.random() < 0.45) {
              this.particles.push({
                x: tx + (Math.random() - 0.5) * 32,
                y: ty - 6,
                vx: (Math.random() - 0.5) * 25,
                vy: -55 - Math.random() * 45,
                color: Math.random() < 0.5 ? '#ef4444' : '#fbbf24',
                size: 6 + Math.random() * 6,
                life: 0.45,
                maxLife: 0.45,
              });
            }
            continue;
          }

          if (st.item?.kind === 'ingredient') {
            const id = st.item.id;
            if (id === 'raw_patty' || id === 'raw_sausage') {
              const dur = id === 'raw_patty' ? COOK_TIMES.cook_patty : COOK_TIMES.cook_sausage;
              st.progress += dt / dur;
              if (Math.random() < 0.18) {
                this.particles.push({
                  x: tx + (Math.random() - 0.5) * 22,
                  y: ty - 4,
                  vx: (Math.random() - 0.5) * 18,
                  vy: -32 - Math.random() * 20,
                  color: '#fef3c7',
                  size: 3.5,
                  life: 0.4,
                  maxLife: 0.4,
                });
              }
              if (st.progress >= 1) {
                st.item = {
                  kind: 'ingredient',
                  id: id === 'raw_patty' ? 'cooked_patty' : 'cooked_sausage',
                };
                st.progress = 1;
                st.burnTimer = 0;
                kitchenSfx.cookReady();
                this.addFloater(tx, ty - 18, '✨ 煎好啦!', '#fde047', 15);
              }
            } else if (id === 'cooked_patty' || id === 'cooked_sausage') {
              st.burnTimer += dt;
              if (st.burnTimer > COOK_TIMES.burn_grace * 0.45) {
                st.warnCooldown -= dt;
                if (st.warnCooldown <= 0) {
                  st.warnCooldown = 0.55;
                  kitchenSfx.burnWarn();
                }
                if (Math.random() < 0.3) {
                  this.particles.push({
                    x: tx + (Math.random() - 0.5) * 20,
                    y: ty - 6,
                    vx: (Math.random() - 0.5) * 18,
                    vy: -40,
                    color: '#475569',
                    size: 5,
                    life: 0.5,
                    maxLife: 0.5,
                  });
                }
              }
              if (st.burnTimer >= COOK_TIMES.burn_grace) {
                st.item = { kind: 'ingredient', id: 'burnt' };
                st.onFire = true;
                st.fireExtinguish = 0;
                this.shakeTimer = 0.35;
                kitchenSfx.fireStart();
                this.addFloater(tx, ty - 22, '🔥 烧焦着火啦！', '#ef4444', 18);
                for (const chef of this.chefs) {
                  this.setChefExpr(chef, EXPR.SURPRISE, 1.0);
                }
              }
            }
          }
        }
      }
    }
  }

  private updateCustomers(dt: number) {
    // Spawn cadence
    this.spawnTimer -= dt;
    const maxOrders = this.playersMode === '2p' ? 4 : 4;
    const waitingCount = this.customers.filter((c) => c.state === 'waiting').length;
    if (this.spawnTimer <= 0 && this.customers.length < maxOrders) {
      this.spawnCustomer();
      const baseInterval = this.playersMode === '2p' ? 6.5 : 8.5;
      const rushFactor = this.isRushHour() ? 0.72 : 1;
      this.spawnTimer = Math.max(3.5, baseInterval * rushFactor);
    } else if (waitingCount === 0 && this.spawnTimer > 1.2) {
      this.spawnTimer = 1.2;
    }

    for (let i = this.customers.length - 1; i >= 0; i--) {
      const cu = this.customers[i];
      cu.enterT = Math.min(1, cu.enterT + dt * 4);

      if (cu.state === 'waiting') {
        cu.patience -= dt;
        if (cu.patience <= 0) {
          cu.state = 'angry';
          cu.stateTimer = 0.85;
          this.combo = 0;
          this.failedCount += 1;
          kitchenSfx.customerAngry();
          this.shakeTimer = 0.25;

          const cx = CUSTOMER_SLOTS_COL[cu.slot] * TILE_SIZE;
          const cy = TILE_SIZE * 0.55;
          if (this.ruleMode === 'endless') {
            this.lives -= 1;
            this.addFloater(cx, cy, '💢 掀桌走人! -1❤️', '#ef4444', 18);
          } else {
            this.score = Math.max(0, this.score - 40);
            this.addFloater(cx, cy, '💢 太慢了! -40', '#ef4444', 18);
          }
          for (const chef of this.chefs) {
            this.setChefExpr(chef, EXPR.SAD, 0.9);
          }
          this.emitHud();

          if (this.ruleMode === 'endless' && this.lives <= 0) {
            this.finishGame();
            return;
          }
        }
      } else {
        cu.stateTimer -= dt;
        if (cu.stateTimer <= 0) {
          this.customers.splice(i, 1);
        }
      }
    }
  }

  private updateParticles(dt: number) {
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.life -= dt;
      if (p.life <= 0) this.particles.splice(i, 1);
    }
    for (let i = this.floaters.length - 1; i >= 0; i--) {
      const f = this.floaters[i];
      f.y -= 36 * dt;
      f.life -= dt;
      if (f.life <= 0) this.floaters.splice(i, 1);
    }
  }

  private finishGame() {
    this.running = false;
    cancelAnimationFrame(this.rafId);
    kitchenSfx.gameOver();

    let stars: 0 | 1 | 2 | 3 | 4 = 0;
    if (this.score >= STAR_THRESHOLDS.S) stars = 4;
    else if (this.score >= STAR_THRESHOLDS[3]) stars = 3;
    else if (this.score >= STAR_THRESHOLDS[2]) stars = 2;
    else if (this.score >= STAR_THRESHOLDS[1]) stars = 1;

    this.onGameOver({
      score: this.score,
      servedCount: this.servedCount,
      failedCount: this.failedCount,
      maxCombo: this.maxCombo,
      firesExtinguished: this.firesExtinguished,
      stars,
      ruleMode: this.ruleMode,
      playersMode: this.playersMode,
      elapsed: Math.round(this.elapsed),
    });
  }

  private getCustomerExpr(cu: Customer): number {
    if (cu.state === 'happy') return EXPR.CELEBRATE;
    if (cu.state === 'angry') return EXPR.ANGRY;
    const ratio = cu.patience / cu.maxPatience;
    if (ratio > 0.55) return EXPR.SMILE;
    if (ratio > 0.25) return EXPR.NERVOUS;
    return EXPR.ANGRY;
  }

  private emitHud() {
    this.onHud({
      score: this.score,
      combo: this.combo,
      maxCombo: this.maxCombo,
      servedCount: this.servedCount,
      failedCount: this.failedCount,
      timeLeft: Math.ceil(this.timeLeft),
      elapsed: Math.floor(this.elapsed),
      lives: this.lives,
      maxLives: ENDLESS_MAX_LIVES,
      isRushHour: this.isRushHour(),
      ruleMode: this.ruleMode,
      playersMode: this.playersMode,
      banner: this.banner,
      orders: this.customers
        .filter((c) => c.state === 'waiting')
        .map((c) => ({
          id: c.id,
          slot: c.slot,
          dishId: c.dishId,
          charId: c.char.id,
          charName: c.char.name,
          patience: c.patience,
          maxPatience: c.maxPatience,
          expr: this.getCustomerExpr(c),
        })),
    });
  }

  // ==================== RENDERING ====================

  private render() {
    const ctx = this.ctx;
    const cw = this.canvas.width;
    const ch = this.canvas.height;
    if (!cw || !ch) return;

    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';

    const scale = Math.min(cw / CANVAS_W, ch / CANVAS_H);
    const ox = (cw - CANVAS_W * scale) / 2;
    const oy = (ch - CANVAS_H * scale) / 2;

    // Seamless full-bleed cafeteria backdrop matching Row 0 customer zone + floor
    const row1Y = oy + TILE_SIZE * scale;
    const topZone = ctx.createLinearGradient(0, 0, 0, Math.max(1, row1Y));
    topZone.addColorStop(0, '#1e1b4b');
    topZone.addColorStop(1, '#312e81');
    ctx.fillStyle = topZone;
    ctx.fillRect(0, 0, cw, Math.max(0, row1Y));
    ctx.fillStyle = '#334155';
    ctx.fillRect(0, row1Y, cw, Math.max(0, ch - row1Y));

    ctx.save();
    ctx.translate(ox, oy);
    ctx.scale(scale, scale);

    if (this.shakeTimer > 0) {
      const mag = 5 * (this.shakeTimer / 0.35);
      ctx.translate((Math.random() - 0.5) * mag, (Math.random() - 0.5) * mag);
    }

    // Background
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);

    // Draw customer zone strip (Row 0)
    const zoneGrad = ctx.createLinearGradient(0, 0, 0, TILE_SIZE);
    zoneGrad.addColorStop(0, '#1e1b4b');
    zoneGrad.addColorStop(1, '#312e81');
    ctx.fillStyle = zoneGrad;
    ctx.fillRect(0, 0, CANVAS_W, TILE_SIZE);

    // Subtle cafeteria banner stripes at top
    ctx.fillStyle = 'rgba(251, 191, 36, 0.14)';
    for (let i = 0; i < GRID_COLS; i += 2) {
      ctx.fillRect(i * TILE_SIZE, 0, TILE_SIZE, 10);
    }

    // Draw kitchen tiles (Row 1..8)
    for (let r = 1; r < GRID_ROWS; r++) {
      for (let c = 0; c < GRID_COLS; c++) {
        this.drawTile(ctx, r, c, this.layout[r][c]);
      }
    }

    // Draw focus highlights for chefs
    for (const chef of this.chefs) {
      if (chef.focusRow >= 0 && chef.focusCol >= 0) {
        const fx = chef.focusCol * TILE_SIZE;
        const fy = chef.focusRow * TILE_SIZE;
        ctx.save();
        ctx.strokeStyle = chef.slot === 0 ? '#38bdf8' : '#fb7185';
        ctx.lineWidth = 4;
        ctx.shadowColor = ctx.strokeStyle;
        ctx.shadowBlur = 12;
        ctx.strokeRect(fx + 3, fy + 3, TILE_SIZE - 6, TILE_SIZE - 6);
        ctx.restore();
      }
    }

    // Draw customers in Row 0
    for (const cu of this.customers) {
      this.drawCustomer(ctx, cu);
    }

    // Draw chefs sorted by Y
    const sortedChefs = [...this.chefs].sort((a, b) => a.y - b.y);
    for (const chef of sortedChefs) {
      this.drawChef(ctx, chef);
    }

    // Draw particles
    for (const p of this.particles) {
      ctx.save();
      ctx.globalAlpha = Math.max(0, p.life / p.maxLife);
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // Draw floating texts
    for (const f of this.floaters) {
      ctx.save();
      ctx.globalAlpha = Math.min(1, (f.life / f.maxLife) * 1.4);
      ctx.font = `900 ${f.size}px system-ui, sans-serif`;
      ctx.textAlign = 'center';
      ctx.lineWidth = 4;
      ctx.strokeStyle = 'rgba(15, 23, 42, 0.9)';
      ctx.strokeText(f.text, f.x, f.y);
      ctx.fillStyle = f.color;
      ctx.fillText(f.text, f.x, f.y);
      ctx.restore();
    }

    // Rush hour vignette border pulse
    if (this.isRushHour()) {
      const pulse = 0.2 + Math.sin(this.elapsed * 8) * 0.12;
      ctx.strokeStyle = `rgba(249, 115, 22, ${pulse})`;
      ctx.lineWidth = 10;
      ctx.strokeRect(5, 5, CANVAS_W - 10, CANVAS_H - 10);
    }

    ctx.restore();
  }

  private drawTile(ctx: CanvasRenderingContext2D, r: number, c: number, type: TileType) {
    const x = c * TILE_SIZE;
    const y = r * TILE_SIZE;

    if (type === 'floor') {
      // Warm cafeteria checkerboard floor
      ctx.fillStyle = (r + c) % 2 === 0 ? '#fef3c7' : '#fde68a';
      ctx.fillRect(x, y, TILE_SIZE, TILE_SIZE);
      ctx.strokeStyle = 'rgba(180, 83, 9, 0.08)';
      ctx.lineWidth = 1;
      ctx.strokeRect(x, y, TILE_SIZE, TILE_SIZE);
      return;
    }

    // Counter base
    ctx.fillStyle = '#475569';
    ctx.fillRect(x, y, TILE_SIZE, TILE_SIZE);

    // Top beveled wooden/steel surface
    let topColor = '#cbd5e1';
    let label = '';
    let icon = '';

    switch (type) {
      case 'counter':
        topColor = '#e2e8f0';
        break;
      case 'serving':
        topColor = '#f59e0b';
        icon = '🔔';
        label = '出餐口';
        break;
      case 'stove':
        topColor = '#334155';
        label = '煎锅';
        break;
      case 'cutting':
        topColor = '#d97706';
        label = '切菜板';
        break;
      case 'trash':
        topColor = '#1e293b';
        icon = '🗑️';
        label = '垃圾桶';
        break;
      case 'plate_rack':
        topColor = '#38bdf8';
        icon = '🍽️';
        label = '盘子';
        break;
      case 'tea_machine':
        topColor = '#a855f7';
        icon = '🧋';
        label = '奶茶机';
        break;
      case 'crate_bun':
        topColor = '#d97706';
        icon = '🍞';
        label = '面包';
        break;
      case 'crate_patty':
        topColor = '#dc2626';
        icon = '🥩';
        label = '生肉饼';
        break;
      case 'crate_lettuce':
        topColor = '#16a34a';
        icon = '🥬';
        label = '生菜';
        break;
      case 'crate_sausage':
        topColor = '#ea580c';
        icon = '🌭';
        label = '生烤肠';
        break;
    }

    ctx.fillStyle = topColor;
    ctx.fillRect(x + 3, y + 3, TILE_SIZE - 6, TILE_SIZE - 10);
    ctx.strokeStyle = 'rgba(15, 23, 42, 0.35)';
    ctx.lineWidth = 2;
    ctx.strokeRect(x + 3, y + 3, TILE_SIZE - 6, TILE_SIZE - 10);

    // Custom details per station type
    if (type === 'stove') {
      // Burner pan
      ctx.fillStyle = '#0f172a';
      ctx.beginPath();
      ctx.arc(x + TILE_SIZE / 2, y + TILE_SIZE / 2 - 2, 22, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#ef4444';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(x + TILE_SIZE / 2, y + TILE_SIZE / 2 - 2, 15, 0, Math.PI * 2);
      ctx.stroke();
    } else if (type === 'cutting') {
      // Wooden cutting board inset
      ctx.fillStyle = '#fde68a';
      ctx.fillRect(x + 10, y + 10, TILE_SIZE - 20, TILE_SIZE - 26);
      ctx.strokeStyle = '#92400e';
      ctx.lineWidth = 2;
      ctx.strokeRect(x + 10, y + 10, TILE_SIZE - 20, TILE_SIZE - 26);
    } else if (type === 'serving') {
      // Conveyor arrows
      ctx.fillStyle = 'rgba(255,255,255,0.28)';
      ctx.fillRect(x + 8, y + 8, TILE_SIZE - 16, TILE_SIZE - 24);
    }

    const st = this.stations.get(this.stationKey(r, c));

    // Station icon when empty
    if (icon && (!st || (!st.item && !st.teaBrewing))) {
      ctx.font = '28px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(icon, x + TILE_SIZE / 2, y + TILE_SIZE / 2 - 6);
    }

    // Station bottom label
    if (label) {
      ctx.font = '800 11px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'alphabetic';
      ctx.fillStyle = 'rgba(15, 23, 42, 0.85)';
      ctx.fillRect(x + 6, y + TILE_SIZE - 20, TILE_SIZE - 12, 15);
      ctx.fillStyle = '#f8fafc';
      ctx.fillText(label, x + TILE_SIZE / 2, y + TILE_SIZE - 9);
    }

    // Draw item on station
    if (st?.item) {
      this.drawHeldItem(ctx, st.item, x + TILE_SIZE / 2, y + TILE_SIZE / 2 - 5, 1);
    }

    // Draw fire overlay
    if (st?.onFire) {
      const flicker = Math.sin(this.elapsed * 22 + r) * 3;
      ctx.font = `${34 + flicker}px system-ui, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('🔥', x + TILE_SIZE / 2, y + TILE_SIZE / 2 - 8);
      if (st.fireExtinguish > 0) {
        this.drawProgressBar(ctx, x + 8, y + 6, TILE_SIZE - 16, 8, st.fireExtinguish, '#38bdf8');
      }
    } else if (st) {
      // Progress bars
      if (type === 'cutting' && st.progress > 0 && st.progress < 1) {
        this.drawProgressBar(ctx, x + 8, y + 6, TILE_SIZE - 16, 8, st.progress, '#4ade80');
      }
      if (type === 'tea_machine' && st.teaBrewing) {
        this.drawProgressBar(ctx, x + 8, y + 6, TILE_SIZE - 16, 8, st.progress, '#c084fc');
        ctx.font = '24px system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('🧋', x + TILE_SIZE / 2, y + TILE_SIZE / 2 - 4);
      }
      if (type === 'stove' && st.item?.kind === 'ingredient') {
        if (st.item.id === 'raw_patty' || st.item.id === 'raw_sausage') {
          this.drawProgressBar(ctx, x + 8, y + 6, TILE_SIZE - 16, 8, st.progress, '#22c55e');
        } else if (st.item.id === 'cooked_patty' || st.item.id === 'cooked_sausage') {
          const burnRatio = st.burnTimer / COOK_TIMES.burn_grace;
          const warnColor = burnRatio > 0.55 ? '#ef4444' : '#facc15';
          this.drawProgressBar(ctx, x + 8, y + 6, TILE_SIZE - 16, 8, burnRatio, warnColor);
          if (burnRatio > 0.45 && Math.floor(this.elapsed * 8) % 2 === 0) {
            ctx.font = '900 13px system-ui, sans-serif';
            ctx.textAlign = 'center';
            ctx.fillStyle = '#fef08a';
            ctx.fillText('⚠️快拿!', x + TILE_SIZE / 2, y - 2);
          }
        }
      }
    }
  }

  private drawProgressBar(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    w: number,
    h: number,
    ratio: number,
    color: string
  ) {
    ctx.fillStyle = 'rgba(15, 23, 42, 0.85)';
    ctx.fillRect(x, y, w, h);
    ctx.fillStyle = color;
    ctx.fillRect(x + 1, y + 1, Math.max(0, (w - 2) * Math.min(1, ratio)), h - 2);
  }

  private drawHeldItem(
    ctx: CanvasRenderingContext2D,
    item: HeldItem,
    x: number,
    y: number,
    scale = 1
  ) {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(scale, scale);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    if (item.kind === 'extinguisher') {
      ctx.font = '30px system-ui, sans-serif';
      ctx.fillText('🧯', 0, 0);
      ctx.restore();
      return;
    }

    if (item.kind === 'milk_tea') {
      ctx.font = '30px system-ui, sans-serif';
      ctx.fillText('🧋', 0, 0);
      ctx.restore();
      return;
    }

    if (item.kind === 'ingredient') {
      const meta = INGREDIENT_META[item.id];
      ctx.font = '28px system-ui, sans-serif';
      ctx.fillText(meta.emoji, 0, 0);
      ctx.restore();
      return;
    }

    if (item.kind === 'plate') {
      // White ceramic plate
      ctx.fillStyle = '#f8fafc';
      ctx.beginPath();
      ctx.arc(0, 2, 22, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#94a3b8';
      ctx.lineWidth = 2.5;
      ctx.stroke();

      const matched = matchPlateToDish(item.ingredients);
      if (matched) {
        ctx.font = '26px system-ui, sans-serif';
        ctx.fillText(RECIPES[matched].emoji, 0, 1);
        // Green check dot
        ctx.fillStyle = '#22c55e';
        ctx.beginPath();
        ctx.arc(15, -14, 7, 0, Math.PI * 2);
        ctx.fill();
        ctx.font = '900 10px system-ui, sans-serif';
        ctx.fillStyle = '#ffffff';
        ctx.fillText('✓', 15, -13);
      } else if (item.ingredients.length > 0) {
        const count = item.ingredients.length;
        ctx.font = '18px system-ui, sans-serif';
        item.ingredients.forEach((ing, idx) => {
          const ox = (idx - (count - 1) / 2) * 14;
          ctx.fillText(INGREDIENT_META[ing].emoji, ox, 1);
        });
      }
    }

    ctx.restore();
  }

  private drawCustomer(ctx: CanvasRenderingContext2D, cu: Customer) {
    const cx = CUSTOMER_SLOTS_COL[cu.slot] * TILE_SIZE;
    const bounce = cu.state === 'happy' ? Math.abs(Math.sin(this.elapsed * 18)) * 10 : 0;
    const shake =
      cu.state === 'angry' || cu.patience / cu.maxPatience < 0.25
        ? Math.sin(this.elapsed * 32) * 3
        : 0;
    const cy = TILE_SIZE * 0.52 - bounce - (1 - cu.enterT) * 40;

    // Head portrait
    this.drawHead(ctx, cu.char.id, this.getCustomerExpr(cu), cx + shake - 42, cy, 27);

    // Speech bubble with wanted dish & mini ingredient recipe
    const bx = cx + 22;
    const by = cy;
    const recipe = RECIPES[cu.dishId];
    const ratio = Math.max(0, cu.patience / cu.maxPatience);

    ctx.save();
    ctx.fillStyle = cu.state === 'angry' ? '#fee2e2' : '#ffffff';
    ctx.strokeStyle =
      cu.state === 'happy'
        ? '#22c55e'
        : ratio < 0.25
          ? '#ef4444'
          : ratio < 0.55
            ? '#f59e0b'
            : '#38bdf8';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.roundRect(bx - 38, by - 26, 98, 52, 12);
    ctx.fill();
    ctx.stroke();

    // Main dish emoji
    ctx.font = '24px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(recipe.emoji, bx - 14, by - 5);

    // Mini ingredients icons right next to dish
    if (recipe.ingredients.length > 0) {
      ctx.font = '13px system-ui, sans-serif';
      const ingText = recipe.ingredients.map((id) => INGREDIENT_META[id].emoji).join('');
      ctx.fillText(ingText, bx + 28, by - 6);
    } else {
      ctx.font = '800 11px system-ui, sans-serif';
      ctx.fillStyle = '#7e22ce';
      ctx.fillText('奶茶机', bx + 28, by - 6);
    }

    // Patience bar inside bubble
    const barColor = ratio > 0.55 ? '#22c55e' : ratio > 0.25 ? '#f59e0b' : '#ef4444';
    this.drawProgressBar(ctx, bx - 30, by + 13, 82, 7, ratio, barColor);
    ctx.restore();
  }

  private drawChef(ctx: CanvasRenderingContext2D, chef: Chef) {
    ctx.save();
    const bob = Math.sin(chef.walkPhase) * 2.5;
    const x = chef.x;
    const y = chef.y;

    // Shadow
    ctx.fillStyle = 'rgba(15, 23, 42, 0.28)';
    ctx.beginPath();
    ctx.ellipse(x, y + 18, 22, 10, 0, 0, Math.PI * 2);
    ctx.fill();

    // Player ring indicator
    const ringColor = chef.slot === 0 ? '#38bdf8' : '#fb7185';
    ctx.strokeStyle = ringColor;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.ellipse(x, y + 16, 23, 11, 0, 0, Math.PI * 2);
    ctx.stroke();

    // Chef apron body
    ctx.fillStyle = chef.slot === 0 ? '#0284c7' : '#e11d48';
    ctx.beginPath();
    ctx.roundRect(x - 16, y - 4 + bob, 32, 24, 10);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(x - 10, y + 2 + bob, 20, 16);

    // Head portrait
    const headY = y - 18 + bob;
    this.drawHead(ctx, chef.char.id, chef.expr, x, headY, 22);

    // White chef toque hat on top
    ctx.fillStyle = '#ffffff';
    ctx.strokeStyle = '#cbd5e1';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(x - 8, headY - 22, 8, 0, Math.PI * 2);
    ctx.arc(x, headY - 25, 10, 0, Math.PI * 2);
    ctx.arc(x + 8, headY - 22, 8, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillRect(x - 12, headY - 20, 24, 7);
    ctx.strokeRect(x - 12, headY - 20, 24, 7);

    // Held item carried in front
    if (chef.held) {
      const hx = x + chef.fx * 24;
      const hy = y + chef.fy * 20;
      this.drawHeldItem(ctx, chef.held, hx, hy, 0.9);
    }

    // Chopping knife animation
    if (chef.isChopping) {
      const swing = Math.sin(this.elapsed * 32) * 0.5;
      ctx.save();
      ctx.translate(x + chef.fx * 24, y + chef.fy * 20);
      ctx.rotate(swing);
      ctx.font = '24px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('🔪', 0, 0);
      ctx.restore();
    }

    // Stun stars
    if (chef.stunTimer > 0) {
      ctx.font = '18px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('💫', x + Math.sin(this.elapsed * 20) * 14, headY - 30);
    }

    // 1P / 2P badge
    ctx.fillStyle = ringColor;
    ctx.beginPath();
    ctx.roundRect(x - 15, headY - 46, 30, 15, 6);
    ctx.fill();
    ctx.font = '900 10px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#ffffff';
    ctx.fillText(chef.slot === 0 ? '1P' : '2P', x, headY - 38.5);

    ctx.restore();
  }

  private drawHead(
    ctx: CanvasRenderingContext2D,
    charId: string,
    exprIndex: number,
    x: number,
    y: number,
    radius: number
  ) {
    const img = this.assets.heads.get(charId);
    ctx.save();
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, Math.PI * 2);
    ctx.closePath();
    ctx.clip();

    if (img && img.complete && img.naturalWidth > 0) {
      const cols = 5;
      const rows = 2;
      const sw = img.naturalWidth / cols;
      const sh = img.naturalHeight / rows;
      const idx = Math.max(0, Math.min(9, exprIndex));
      const sx = (idx % cols) * sw;
      const sy = Math.floor(idx / cols) * sh;
      ctx.drawImage(img, sx, sy, sw, sh, x - radius, y - radius, radius * 2, radius * 2);
    } else {
      ctx.fillStyle = '#fde68a';
      ctx.fill();
    }
    ctx.restore();

    // Crisp outline
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, Math.PI * 2);
    ctx.stroke();
  }
}
