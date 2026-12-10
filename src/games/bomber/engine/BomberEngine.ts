import type { CharacterConfig } from '../../../types.ts';
import type { BomberAssets } from './assets.ts';
import { bomberSfx } from './audio.ts';
import {
  BLAST_DURATION,
  BOARD_H,
  BOARD_W,
  BOMB_FUSE,
  EXPR,
  GRID_COLS,
  GRID_ROWS,
  MATCH_DURATION,
  PLAYER_SLOT_COLORS,
  POWERUP_BY_KIND,
  POWERUP_DEFS,
  SPAWN_CORNERS,
  SUDDEN_DEATH_TIME,
  TILE_PX,
  type BomberMode,
  type PowerupKind,
} from './config.ts';

// 0 = floor, 1 = solid wall/pillar, 2 = soft destructible crate
type CellType = 0 | 1 | 2;

export interface BomberHudPlayer {
  slot: number;
  label: string;
  isAI: boolean;
  charId: string;
  name: string;
  color: string;
  alive: boolean;
  kills: number;
  maxBombs: number;
  fireRange: number;
  speedLevel: number;
  hasShield: boolean;
  hasKick: boolean;
  hasPierce: boolean;
}

export interface BomberHudSnapshot {
  timeLeft: number;
  suddenDeath: boolean;
  players: BomberHudPlayer[];
}

export interface BomberResult {
  winnerSlot: number | null; // null = draw
  winnerName: string;
  winnerCharId: string | null;
  winnerIsHuman: boolean;
  elapsed: number;
  players: Array<BomberHudPlayer & { blocksBroken: number; pickupsGot: number }>;
}

interface Fighter {
  slot: number;
  label: string;
  isAI: boolean;
  char: CharacterConfig;
  headImg?: HTMLImageElement;
  color: string;
  x: number;
  y: number;
  facing: number; // 1 right, -1 left
  animTime: number;
  moving: boolean;
  alive: boolean;
  deathTimer: number;

  maxBombs: number;
  activeBombs: number;
  fireRange: number;
  speedLevel: number;
  hasShield: boolean;
  hasKick: boolean;
  hasPierce: boolean;
  invulnTimer: number;

  kills: number;
  blocksBroken: number;
  pickupsGot: number;

  expr: number;
  exprTimer: number;

  // AI state
  aiThinkTimer: number;
  aiPath: Array<{ c: number; r: number }>;
  aiBombCd: number;
}

interface Bomb {
  id: number;
  ownerSlot: number;
  x: number;
  y: number;
  c: number;
  r: number;
  fuse: number;
  range: number;
  pierce: boolean;
  vx: number;
  vy: number;
  sliding: boolean;
  chainDepth: number;
  passThroughSlots: Set<number>;
}

interface BlastCell {
  c: number;
  r: number;
  ownerSlot: number;
  pierce: boolean;
  life: number;
  maxLife: number;
  isCenter: boolean;
  dir: 'center' | 'h' | 'v';
}

interface PowerupPickup {
  id: number;
  c: number;
  r: number;
  kind: PowerupKind;
  age: number;
  invuln: number; // brief spawn grace so the blast that uncovered it doesn't destroy it
}

interface PixelFxInst {
  def: { img: HTMLCanvasElement; frameW: number; frameH: number; cols: number; count: number; fps: number };
  x: number;
  y: number;
  frame: number;
  scale: number;
  speed: number;
}

interface FloatingText {
  x: number;
  y: number;
  text: string;
  color: string;
  life: number;
  maxLife: number;
}

interface FallingWarning {
  c: number;
  r: number;
  timer: number;
  maxTimer: number;
}

export interface BomberStartConfig {
  mode: BomberMode;
  p1CharId: string;
  p2CharId?: string;
}

const FIGHTER_HALF = TILE_PX * 0.31;

const DIRS = [
  { dc: 0, dr: -1 },
  { dc: 0, dr: 1 },
  { dc: -1, dr: 0 },
  { dc: 1, dr: 0 },
];

export class BomberEngine {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private assets: BomberAssets;
  private onHud: (snap: BomberHudSnapshot) => void;
  private onGameOver: (res: BomberResult) => void;

  private rafId = 0;
  private lastTime = 0;
  private state: 'idle' | 'playing' | 'paused' | 'gameover' = 'idle';
  private hudTimer = 0;

  private grid: CellType[][] = [];
  private floorVariant: number[][] = [];
  private softPropIdx: number[][] = [];

  private fighters: Fighter[] = [];
  private bombs: Bomb[] = [];
  private blasts: BlastCell[] = [];
  private pickups: PowerupPickup[] = [];
  private pixelFx: PixelFxInst[] = [];
  private floatTexts: FloatingText[] = [];
  private warnings: FallingWarning[] = [];

  private nextId = 1;
  private timeLeft = MATCH_DURATION;
  private elapsed = 0;
  private suddenDeathActive = false;
  private spiralOrder: Array<{ c: number; r: number }> = [];
  private spiralIdx = 0;
  private spiralTimer = 0;

  private shakeTimer = 0;
  private shakeMag = 0;
  private hitStopTimer = 0;
  private bannerText = '';
  private bannerTimer = 0;
  private roundEndDelay = -1;

  private keys = new Set<string>();
  private onKeyDown: (e: KeyboardEvent) => void;
  private onKeyUp: (e: KeyboardEvent) => void;
  private onBlur: () => void;

  constructor(
    canvas: HTMLCanvasElement,
    assets: BomberAssets,
    callbacks: {
      onHud: (snap: BomberHudSnapshot) => void;
      onGameOver: (res: BomberResult) => void;
    }
  ) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d')!;
    this.assets = assets;
    this.onHud = callbacks.onHud;
    this.onGameOver = callbacks.onGameOver;

    this.onKeyDown = (e) => {
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) {
        e.preventDefault();
      }
      const fresh = !this.keys.has(e.code);
      this.keys.add(e.code);
      if (fresh && this.state === 'playing') {
        if (e.code === 'Space' || e.code === 'KeyJ') {
          this.tryPlaceBomb(this.fighters[0]);
        }
        if (e.code === 'Enter' || e.code === 'ShiftRight' || e.code === 'KeyM' || e.code === 'Numpad0') {
          const p2 = this.fighters.find((f) => f.slot === 1 && !f.isAI);
          if (p2) this.tryPlaceBomb(p2);
        }
      }
    };
    this.onKeyUp = (e) => this.keys.delete(e.code);
    this.onBlur = () => this.keys.clear();

    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('blur', this.onBlur);
    this.resize();
  }

  resize() {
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

  start(cfg: BomberStartConfig) {
    this.keys.clear();
    this.bombs = [];
    this.blasts = [];
    this.pickups = [];
    this.pixelFx = [];
    this.floatTexts = [];
    this.warnings = [];

    this.timeLeft = MATCH_DURATION;
    this.elapsed = 0;
    this.suddenDeathActive = false;
    this.spiralIdx = 0;
    this.spiralTimer = 0;
    this.shakeTimer = 0;
    this.hitStopTimer = 0;
    this.roundEndDelay = -1;

    this.buildArena();
    this.buildSpiralOrder();
    this.spawnFighters(cfg);

    this.showBanner('开炸！FIGHT!', 1.5);
    this.state = 'playing';
    this.emitHud();
    this.lastTime = performance.now();
    cancelAnimationFrame(this.rafId);
    this.rafId = requestAnimationFrame(this.loop);
  }

  togglePause(): boolean {
    if (this.state === 'playing') {
      this.state = 'paused';
      return true;
    }
    if (this.state === 'paused') {
      this.state = 'playing';
      this.lastTime = performance.now();
      return false;
    }
    return false;
  }

  destroy() {
    cancelAnimationFrame(this.rafId);
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('blur', this.onBlur);
  }

  private buildArena() {
    this.grid = [];
    this.floorVariant = [];
    this.softPropIdx = [];

    // Safe L-zones around the 4 spawn corners
    const safeSet = new Set<string>();
    for (const sp of SPAWN_CORNERS) {
      safeSet.add(`${sp.c},${sp.r}`);
      for (const { dc, dr } of DIRS) {
        const nc = sp.c + dc;
        const nr = sp.r + dr;
        if (nc >= 1 && nc < GRID_COLS - 1 && nr >= 1 && nr < GRID_ROWS - 1) {
          safeSet.add(`${nc},${nr}`);
        }
      }
    }

    for (let r = 0; r < GRID_ROWS; r++) {
      const row: CellType[] = [];
      const fRow: number[] = [];
      const pRow: number[] = [];
      for (let c = 0; c < GRID_COLS; c++) {
        const rand = Math.random();
        fRow.push(rand < 0.6 ? 0 : rand < 0.8 ? 1 : rand < 0.92 ? 2 : 3);
        // Wooden crates (8), barrels (9), and dense bushes (6, 7) — unmistakably solid destructibles
        pRow.push(Math.random() < 0.72 ? (Math.random() < 0.55 ? 8 : 9) : Math.random() < 0.5 ? 6 : 7);

        const isBorder = r === 0 || c === 0 || r === GRID_ROWS - 1 || c === GRID_COLS - 1;
        const isPillar = r % 2 === 0 && c % 2 === 0;
        if (isBorder || isPillar) {
          row.push(1);
        } else if (safeSet.has(`${c},${r}`)) {
          row.push(0);
        } else {
          row.push(Math.random() < 0.66 ? 2 : 0);
        }
      }
      this.grid.push(row);
      this.floorVariant.push(fRow);
      this.softPropIdx.push(pRow);
    }
  }

  private buildSpiralOrder() {
    this.spiralOrder = [];
    let left = 1;
    let right = GRID_COLS - 2;
    let top = 1;
    let bottom = GRID_ROWS - 2;
    while (left <= right && top <= bottom) {
      for (let c = left; c <= right; c++) this.spiralOrder.push({ c, r: top });
      top++;
      for (let r = top; r <= bottom; r++) this.spiralOrder.push({ c: right, r });
      right--;
      if (top <= bottom) {
        for (let c = right; c >= left; c--) this.spiralOrder.push({ c, r: bottom });
        bottom--;
      }
      if (left <= right) {
        for (let r = bottom; r >= top; r--) this.spiralOrder.push({ c: left, r });
        left++;
      }
    }
    // Leave center 3 tiles open so final duel always has room
    this.spiralOrder = this.spiralOrder.slice(0, Math.max(0, this.spiralOrder.length - 4));
  }

  private spawnFighters(cfg: BomberStartConfig) {
    const roster = this.assets.roster;
    const findChar = (id?: string) => roster.find((c) => c.id === id) || roster[0];
    const p1Char = findChar(cfg.p1CharId);
    const remaining = roster.filter((c) => c.id !== p1Char.id);

    const p2Char =
      cfg.p2CharId && cfg.p2CharId !== p1Char.id
        ? findChar(cfg.p2CharId)
        : remaining[0] || roster[0];

    const others = roster.filter((c) => c.id !== p1Char.id && c.id !== p2Char.id);
    const pool = [...others, ...roster];

    const slots: Array<{ char: CharacterConfig; isAI: boolean; label: string }> = [];
    if (cfg.mode === '2p_duel') {
      slots.push({ char: p1Char, isAI: false, label: '1P' });
      slots.push({ char: p2Char, isAI: false, label: '2P' });
    } else if (cfg.mode === '2p_ffa') {
      slots.push({ char: p1Char, isAI: false, label: '1P' });
      slots.push({ char: p2Char, isAI: false, label: '2P' });
      slots.push({ char: pool[0] || roster[0], isAI: true, label: 'AI 1' });
      slots.push({ char: pool[1] || roster[1] || roster[0], isAI: true, label: 'AI 2' });
    } else {
      slots.push({ char: p1Char, isAI: false, label: '1P' });
      slots.push({ char: remaining[0] || roster[0], isAI: true, label: 'AI 1' });
      slots.push({ char: remaining[1] || roster[0], isAI: true, label: 'AI 2' });
      slots.push({ char: remaining[2] || roster[0], isAI: true, label: 'AI 3' });
    }

    this.fighters = slots.map((s, idx) => {
      const sp = SPAWN_CORNERS[idx];
      return {
        slot: idx,
        label: s.label,
        isAI: s.isAI,
        char: s.char,
        headImg: this.assets.heads.get(s.char.id),
        color: PLAYER_SLOT_COLORS[idx],
        x: (sp.c + 0.5) * TILE_PX,
        y: (sp.r + 0.5) * TILE_PX,
        facing: sp.c < GRID_COLS / 2 ? 1 : -1,
        animTime: Math.random() * 4,
        moving: false,
        alive: true,
        deathTimer: 0,

        maxBombs: 1,
        activeBombs: 0,
        fireRange: 2,
        speedLevel: 0,
        hasShield: false,
        hasKick: false,
        hasPierce: false,
        invulnTimer: 0,

        kills: 0,
        blocksBroken: 0,
        pickupsGot: 0,

        expr: EXPR.SMILE,
        exprTimer: 0,

        aiThinkTimer: 0.08 * idx,
        aiPath: [],
        aiBombCd: 0.35 + idx * 0.15,
      };
    });
  }

  private loop = (now: number) => {
    this.rafId = requestAnimationFrame(this.loop);
    const rawDt = Math.min(0.05, Math.max(0.001, (now - this.lastTime) / 1000));
    this.lastTime = now;

    if (this.state === 'playing') {
      if (this.hitStopTimer > 0) {
        this.hitStopTimer -= rawDt;
      } else {
        this.update(rawDt);
      }
    }

    this.render();
  };

  private update(dt: number) {
    this.elapsed += dt;
    this.timeLeft = Math.max(0, this.timeLeft - dt);

    if (this.shakeTimer > 0) this.shakeTimer -= dt;
    if (this.bannerTimer > 0) this.bannerTimer -= dt;

    // Trigger Sudden Death
    if (!this.suddenDeathActive && this.timeLeft <= SUDDEN_DEATH_TIME) {
      this.suddenDeathActive = true;
      this.spiralTimer = 0.4;
      bomberSfx.alarm();
      this.showBanner('⚠️ 缩圈警报！陨石封场！', 2.2);
    }

    if (this.suddenDeathActive && this.roundEndDelay < 0) {
      this.updateSuddenDeath(dt);
    }

    // Update fighters (humans + AI)
    const dangerTime = this.computeDangerMap();
    for (const f of this.fighters) {
      if (!f.alive) {
        f.deathTimer += dt;
        continue;
      }
      if (f.invulnTimer > 0) f.invulnTimer -= dt;
      if (f.exprTimer > 0) {
        f.exprTimer -= dt;
        if (f.exprTimer <= 0) f.expr = EXPR.SMILE;
      }

      const fc = Math.floor(f.x / TILE_PX);
      const fr = Math.floor(f.y / TILE_PX);
      if (f.exprTimer <= 0 && (dangerTime[fr]?.[fc] ?? Infinity) < Infinity) {
        f.expr = EXPR.TENSE;
      } else if (f.exprTimer <= 0 && f.expr === EXPR.TENSE) {
        f.expr = EXPR.SMILE;
      }

      let mx = 0;
      let my = 0;
      if (!f.isAI) {
        const v = this.getHumanMove(f.slot);
        mx = v.mx;
        my = v.my;
      } else {
        const v = this.updateAI(f, dt, dangerTime);
        mx = v.mx;
        my = v.my;
      }

      this.moveFighter(f, mx, my, dt);
      this.checkPickupCollect(f);
    }

    this.updateBombs(dt);
    this.updateBlasts(dt);
    this.updatePickups(dt);
    this.updateFx(dt);

    // Check round end
    if (this.roundEndDelay >= 0) {
      this.roundEndDelay -= dt;
      if (this.roundEndDelay <= 0) {
        this.finishMatch();
      }
    } else {
      const alive = this.fighters.filter((f) => f.alive);
      if (alive.length <= 1 || this.timeLeft <= 0) {
        this.roundEndDelay = 1.15;
        if (alive.length === 1) {
          this.setExpr(alive[0], EXPR.CELEBRATE, 4);
          bomberSfx.win();
          this.showBanner(`🏆 ${alive[0].char.name} 吃鸡！`, 1.4);
        } else {
          this.showBanner('💥 同归于尽！平局！', 1.4);
        }
      }
    }

    this.hudTimer -= dt;
    if (this.hudTimer <= 0) {
      this.hudTimer = 0.1;
      this.emitHud();
    }
  }

  private getHumanMove(slot: number): { mx: number; my: number } {
    let mx = 0;
    let my = 0;
    if (slot === 0) {
      if (this.keys.has('KeyA')) mx -= 1;
      if (this.keys.has('KeyD')) mx += 1;
      if (this.keys.has('KeyW')) my -= 1;
      if (this.keys.has('KeyS')) my += 1;
      // In 1P mode, arrow keys also control 1P for convenience!
      const hasP2Human = this.fighters.some((f) => f.slot === 1 && !f.isAI);
      if (!hasP2Human) {
        if (this.keys.has('ArrowLeft')) mx -= 1;
        if (this.keys.has('ArrowRight')) mx += 1;
        if (this.keys.has('ArrowUp')) my -= 1;
        if (this.keys.has('ArrowDown')) my += 1;
      }
    } else if (slot === 1) {
      if (this.keys.has('ArrowLeft')) mx -= 1;
      if (this.keys.has('ArrowRight')) mx += 1;
      if (this.keys.has('ArrowUp')) my -= 1;
      if (this.keys.has('ArrowDown')) my += 1;
    }
    return { mx: Math.sign(mx), my: Math.sign(my) };
  }

  private moveFighter(f: Fighter, mx: number, my: number, dt: number) {
    f.moving = mx !== 0 || my !== 0;
    if (!f.moving) {
      f.animTime += dt * 4;
      return;
    }

    if (mx !== 0) f.facing = mx > 0 ? 1 : -1;
    f.animTime += dt * (11 + f.speedLevel * 1.4);

    const speed = 215 * (1 + f.speedLevel * 0.14);
    const step = speed * dt;
    const half = FIGHTER_HALF;

    // Normalize diagonal slightly, or prioritize single axis with corner-assist
    const len = Math.hypot(mx, my) || 1;
    const dx = (mx / len) * step;
    const dy = (my / len) * step;

    // Horizontal move + vertical corner-assist
    if (dx !== 0) {
      const nextX = f.x + dx;
      if (!this.collidesAt(f, nextX, f.y, half, Math.sign(dx), 0)) {
        f.x = nextX;
      } else if (my === 0) {
        // Corner assist toward nearest open row center
        const centerRow = Math.floor(f.y / TILE_PX);
        const targetY = (centerRow + 0.5) * TILE_PX;
        const diff = targetY - f.y;
        const targetCol = Math.floor((nextX + Math.sign(dx) * half) / TILE_PX);
        if (Math.abs(diff) <= TILE_PX * 0.52 && this.isTileWalkable(f, targetCol, centerRow)) {
          f.y += Math.sign(diff) * Math.min(Math.abs(diff), step * 0.95);
        }
      }
    }

    // Vertical move + horizontal corner-assist
    if (dy !== 0) {
      const nextY = f.y + dy;
      if (!this.collidesAt(f, f.x, nextY, half, 0, Math.sign(dy))) {
        f.y = nextY;
      } else if (mx === 0) {
        const centerCol = Math.floor(f.x / TILE_PX);
        const targetX = (centerCol + 0.5) * TILE_PX;
        const diff = targetX - f.x;
        const targetRow = Math.floor((nextY + Math.sign(dy) * half) / TILE_PX);
        if (Math.abs(diff) <= TILE_PX * 0.52 && this.isTileWalkable(f, centerCol, targetRow)) {
          f.x += Math.sign(diff) * Math.min(Math.abs(diff), step * 0.95);
        }
      }
    }

    // Release passThrough flags ONLY once fighter's full AABB has completely cleared the bomb's tile
    for (const b of this.bombs) {
      if (b.passThroughSlots.has(f.slot) && !this.fighterOverlapsTile(f.x, f.y, FIGHTER_HALF, b.c, b.r)) {
        b.passThroughSlots.delete(f.slot);
      }
    }
  }

  private fighterOverlapsTile(x: number, y: number, half: number, c: number, r: number): boolean {
    const minX = c * TILE_PX;
    const maxX = (c + 1) * TILE_PX;
    const minY = r * TILE_PX;
    const maxY = (r + 1) * TILE_PX;
    return x + half > minX && x - half < maxX && y + half > minY && y - half < maxY;
  }

  private isTileWalkable(f: Fighter, c: number, r: number): boolean {
    if (c < 0 || c >= GRID_COLS || r < 0 || r >= GRID_ROWS) return false;
    if (this.grid[r][c] !== 0) return false;
    for (const b of this.bombs) {
      if (b.c === c && b.r === r && !b.passThroughSlots.has(f.slot)) {
        return false;
      }
    }
    return true;
  }

  private collidesAt(
    f: Fighter,
    nx: number,
    ny: number,
    half: number,
    pushDirX: number,
    pushDirY: number
  ): boolean {
    const corners = [
      { x: nx - half, y: ny - half },
      { x: nx + half, y: ny - half },
      { x: nx - half, y: ny + half },
      { x: nx + half, y: ny + half },
    ];
    for (const pt of corners) {
      const c = Math.floor(pt.x / TILE_PX);
      const r = Math.floor(pt.y / TILE_PX);
      if (c < 0 || c >= GRID_COLS || r < 0 || r >= GRID_ROWS) return true;
      if (this.grid[r][c] !== 0) return true;
      for (const b of this.bombs) {
        if (b.c === c && b.r === r && !b.passThroughSlots.has(f.slot)) {
          // Kick bomb if fighter has kick ability!
          if (f.hasKick && !b.sliding && (pushDirX !== 0 || pushDirY !== 0)) {
            this.kickBomb(b, pushDirX, pushDirY);
          }
          return true;
        }
      }
    }
    return false;
  }

  private kickBomb(b: Bomb, dx: number, dy: number) {
    const nc = b.c + dx;
    const nr = b.r + dy;
    if (nc < 0 || nc >= GRID_COLS || nr < 0 || nr >= GRID_ROWS) return;
    if (this.grid[nr][nc] !== 0) return;
    if (this.bombs.some((other) => other.id !== b.id && other.c === nc && other.r === nr)) return;
    b.sliding = true;
    b.vx = dx * 420;
    b.vy = dy * 420;
    bomberSfx.kick();
  }

  private tryPlaceBomb(f?: Fighter) {
    if (!f || !f.alive) return;
    if (f.activeBombs >= f.maxBombs) return;
    const c = Math.floor(f.x / TILE_PX);
    const r = Math.floor(f.y / TILE_PX);
    if (this.grid[r]?.[c] !== 0) return;
    if (this.bombs.some((b) => b.c === c && b.r === r)) return;

    const passThrough = new Set<number>();
    for (const other of this.fighters) {
      if (!other.alive) continue;
      if (this.fighterOverlapsTile(other.x, other.y, FIGHTER_HALF, c, r)) {
        passThrough.add(other.slot);
      }
    }

    this.bombs.push({
      id: this.nextId++,
      ownerSlot: f.slot,
      x: (c + 0.5) * TILE_PX,
      y: (r + 0.5) * TILE_PX,
      c,
      r,
      fuse: BOMB_FUSE,
      range: f.fireRange,
      pierce: f.hasPierce,
      vx: 0,
      vy: 0,
      sliding: false,
      chainDepth: 0,
      passThroughSlots: passThrough,
    });
    f.activeBombs++;
    this.setExpr(f, EXPR.COOL, 0.5);
    bomberSfx.placeBomb();
  }

  private updateBombs(dt: number) {
    for (let i = this.bombs.length - 1; i >= 0; i--) {
      const b = this.bombs[i];
      b.fuse -= dt;

      if (b.sliding) {
        const nx = b.x + b.vx * dt;
        const ny = b.y + b.vy * dt;
        const aheadX = nx + Math.sign(b.vx) * TILE_PX * 0.44;
        const aheadY = ny + Math.sign(b.vy) * TILE_PX * 0.44;
        const ac = Math.floor(aheadX / TILE_PX);
        const ar = Math.floor(aheadY / TILE_PX);

        const blockedWall = ac < 0 || ac >= GRID_COLS || ar < 0 || ar >= GRID_ROWS || this.grid[ar][ac] !== 0;
        const blockedBomb = this.bombs.some((o) => o.id !== b.id && o.c === ac && o.r === ar);
        const blockedFighter = this.fighters.some(
          (f) => f.alive && !b.passThroughSlots.has(f.slot) && Math.hypot(f.x - nx, f.y - ny) < TILE_PX * 0.55
        );

        if (blockedWall || blockedBomb || blockedFighter) {
          b.sliding = false;
          b.vx = 0;
          b.vy = 0;
          b.c = Math.max(1, Math.min(GRID_COLS - 2, Math.floor(b.x / TILE_PX)));
          b.r = Math.max(1, Math.min(GRID_ROWS - 2, Math.floor(b.y / TILE_PX)));
          b.x = (b.c + 0.5) * TILE_PX;
          b.y = (b.r + 0.5) * TILE_PX;
          for (const f of this.fighters) {
            if (f.alive && this.fighterOverlapsTile(f.x, f.y, FIGHTER_HALF, b.c, b.r)) {
              b.passThroughSlots.add(f.slot);
            }
          }
        } else {
          b.x = nx;
          b.y = ny;
          b.c = Math.floor(b.x / TILE_PX);
          b.r = Math.floor(b.y / TILE_PX);
        }
      }

      if (b.fuse <= 0) {
        this.bombs.splice(i, 1);
        this.detonateBomb(b);
      }
    }
  }

  private detonateBomb(b: Bomb) {
    const owner = this.fighters.find((f) => f.slot === b.ownerSlot);
    if (owner) owner.activeBombs = Math.max(0, owner.activeBombs - 1);

    bomberSfx.explode(b.chainDepth);
    this.shakeTimer = 0.22;
    this.shakeMag = Math.min(12, 5 + b.range * 1.1 + b.chainDepth * 1.5);

    const cx = (b.c + 0.5) * TILE_PX;
    const cy = (b.r + 0.5) * TILE_PX;
    this.spawnPixelFx(b.pierce ? 'zap' : 'explosion', cx, cy, 0.85, 1.35);

    this.addBlastCell(b.c, b.r, b.ownerSlot, b.pierce, true, 'center', b.chainDepth);

    for (const { dc, dr } of DIRS) {
      const dir = dc !== 0 ? 'h' : 'v';
      for (let dist = 1; dist <= b.range; dist++) {
        const nc = b.c + dc * dist;
        const nr = b.r + dr * dist;
        if (nc < 0 || nc >= GRID_COLS || nr < 0 || nr >= GRID_ROWS) break;

        const cell = this.grid[nr][nc];
        if (cell === 1) break; // solid wall stops blast

        if (cell === 2) {
          // Break soft block!
          this.grid[nr][nc] = 0;
          if (owner) owner.blocksBroken++;
          this.addBlastCell(nc, nr, b.ownerSlot, b.pierce, false, dir, b.chainDepth);
          this.spawnPixelFx('pow', (nc + 0.5) * TILE_PX, (nr + 0.5) * TILE_PX, 0.55, 1.4);
          this.maybeSpawnPowerup(nc, nr);
          if (!b.pierce) break;
        } else {
          this.addBlastCell(nc, nr, b.ownerSlot, b.pierce, false, dir, b.chainDepth);
        }
      }
    }
  }

  private addBlastCell(
    c: number,
    r: number,
    ownerSlot: number,
    pierce: boolean,
    isCenter: boolean,
    dir: 'center' | 'h' | 'v',
    chainDepth: number
  ) {
    this.blasts.push({
      c,
      r,
      ownerSlot,
      pierce,
      life: BLAST_DURATION,
      maxLife: BLAST_DURATION,
      isCenter,
      dir,
    });

    // Chain-detonate other bombs in this tile!
    for (const other of this.bombs) {
      if (other.c === c && other.r === r && other.fuse > 0.06) {
        other.fuse = 0.06;
        other.chainDepth = chainDepth + 1;
        if (chainDepth >= 1) {
          this.spawnFloatText((c + 0.5) * TILE_PX, r * TILE_PX, '连环爆!', '#fde047');
        }
      }
    }

    // Destroy exposed pickups (only if not newly spawned this explosion)
    for (let i = this.pickups.length - 1; i >= 0; i--) {
      const pk = this.pickups[i];
      if (pk.c === c && pk.r === r && pk.invuln <= 0) {
        this.pickups.splice(i, 1);
      }
    }
  }

  private maybeSpawnPowerup(c: number, r: number) {
    if (Math.random() > 0.4) return;
    const totalWeight = POWERUP_DEFS.reduce((acc, p) => acc + p.weight, 0);
    let roll = Math.random() * totalWeight;
    let chosen: PowerupKind = 'fire_up';
    for (const p of POWERUP_DEFS) {
      roll -= p.weight;
      if (roll <= 0) {
        chosen = p.kind;
        break;
      }
    }
    this.pickups.push({
      id: this.nextId++,
      c,
      r,
      kind: chosen,
      age: 0,
      invuln: BLAST_DURATION + 0.12,
    });
  }

  private updateBlasts(dt: number) {
    for (let i = this.blasts.length - 1; i >= 0; i--) {
      const bl = this.blasts[i];
      bl.life -= dt;
      if (bl.life <= 0) {
        this.blasts.splice(i, 1);
        continue;
      }

      // Active lethal window (first 75% of visual duration)
      if (bl.life > bl.maxLife * 0.25) {
        const bx = (bl.c + 0.5) * TILE_PX;
        const by = (bl.r + 0.5) * TILE_PX;
        for (const f of this.fighters) {
          if (!f.alive || f.invulnTimer > 0) continue;
          if (Math.abs(f.x - bx) < TILE_PX * 0.44 && Math.abs(f.y - by) < TILE_PX * 0.44) {
            this.hitFighter(f, bl.ownerSlot);
          }
        }
      }
    }
  }

  private hitFighter(f: Fighter, attackerSlot: number) {
    if (f.hasShield) {
      f.hasShield = false;
      f.invulnTimer = 1.4;
      this.setExpr(f, EXPR.SURPRISED, 1.1);
      bomberSfx.shieldBreak();
      this.spawnPixelFx('ice', f.x, f.y - 16, 0.85, 1.3);
      this.spawnFloatText(f.x, f.y - 44, '护盾挡下!', '#38bdf8');
      return;
    }

    f.alive = false;
    f.deathTimer = 0;
    f.expr = EXPR.SAD;
    this.hitStopTimer = 0.08;
    this.shakeTimer = 0.32;
    this.shakeMag = 11;
    bomberSfx.ko();
    this.spawnPixelFx('pow', f.x, f.y - 12, 1.1, 1.1);

    const attacker = this.fighters.find((a) => a.slot === attackerSlot);
    if (attacker && attacker.slot !== f.slot) {
      attacker.kills++;
      this.setExpr(attacker, EXPR.LAUGH, 1.8);
      this.spawnFloatText(f.x, f.y - 44, `KO! ${attacker.char.name} +1`, '#fde047');
    } else {
      this.spawnFloatText(f.x, f.y - 44, '自爆出局!', '#fb7185');
    }
  }

  private updatePickups(dt: number) {
    for (const pk of this.pickups) {
      pk.age += dt;
      if (pk.invuln > 0) pk.invuln -= dt;
    }
  }

  private checkPickupCollect(f: Fighter) {
    for (let i = this.pickups.length - 1; i >= 0; i--) {
      const pk = this.pickups[i];
      const px = (pk.c + 0.5) * TILE_PX;
      const py = (pk.r + 0.5) * TILE_PX;
      if (Math.hypot(f.x - px, f.y - py) < TILE_PX * 0.48) {
        this.pickups.splice(i, 1);
        this.applyPowerup(f, pk.kind, px, py);
      }
    }
  }

  private applyPowerup(f: Fighter, kind: PowerupKind, x: number, y: number) {
    f.pickupsGot++;
    bomberSfx.pickup();
    this.spawnPixelFx('pickup', x, y - 8, 0.75, 1.4);
    this.setExpr(f, EXPR.LAUGH, 0.9);

    const def = POWERUP_BY_KIND[kind];
    if (kind === 'bomb_up') {
      f.maxBombs = Math.min(6, f.maxBombs + 1);
    } else if (kind === 'fire_up') {
      f.fireRange = Math.min(6, f.fireRange + 1);
    } else if (kind === 'speed_up') {
      f.speedLevel = Math.min(5, f.speedLevel + 1);
    } else if (kind === 'shield') {
      f.hasShield = true;
    } else if (kind === 'kick') {
      f.hasKick = true;
    } else if (kind === 'pierce') {
      f.hasPierce = true;
    } else if (kind === 'super_gold') {
      f.maxBombs = Math.min(6, f.maxBombs + 1);
      f.fireRange = Math.min(6, f.fireRange + 2);
    }
    this.spawnFloatText(x, y - 28, def.name, def.color);
  }

  private updateSuddenDeath(dt: number) {
    this.spiralTimer -= dt;
    if (this.spiralTimer <= 0 && this.spiralIdx < this.spiralOrder.length) {
      const next = this.spiralOrder[this.spiralIdx++];
      this.spiralTimer = 0.72;
      if (this.grid[next.r][next.c] !== 1) {
        this.warnings.push({ c: next.c, r: next.r, timer: 0.75, maxTimer: 0.75 });
      }
    }

    for (let i = this.warnings.length - 1; i >= 0; i--) {
      const w = this.warnings[i];
      w.timer -= dt;
      if (w.timer <= 0) {
        this.warnings.splice(i, 1);
        this.grid[w.r][w.c] = 1;
        // Clear pickups & bombs on crushed tile
        this.pickups = this.pickups.filter((pk) => pk.c !== w.c || pk.r !== w.r);
        this.bombs = this.bombs.filter((b) => {
          if (b.c === w.c && b.r === w.r) {
            const o = this.fighters.find((f) => f.slot === b.ownerSlot);
            if (o) o.activeBombs = Math.max(0, o.activeBombs - 1);
            return false;
          }
          return true;
        });
        this.spawnPixelFx('pow', (w.c + 0.5) * TILE_PX, (w.r + 0.5) * TILE_PX, 0.65, 1.3);
        this.shakeTimer = 0.1;
        this.shakeMag = 4;

        // Crush any fighter on that tile!
        const cx = (w.c + 0.5) * TILE_PX;
        const cy = (w.r + 0.5) * TILE_PX;
        for (const f of this.fighters) {
          if (!f.alive) continue;
          if (Math.abs(f.x - cx) < TILE_PX * 0.52 && Math.abs(f.y - cy) < TILE_PX * 0.52) {
            f.hasShield = false; // Meteor crushes through shield!
            this.hitFighter(f, -1);
          }
        }
      }
    }
  }

  // ==================== AI ====================

  /** Returns seconds until danger hits each cell (Infinity = safe, 0 = active blast now). */
  private computeDangerMap(
    extraBomb?: { c: number; r: number; range: number; pierce: boolean; fuse: number }
  ): number[][] {
    const danger: number[][] = Array.from({ length: GRID_ROWS }, () => Array(GRID_COLS).fill(Infinity));

    for (const bl of this.blasts) {
      danger[bl.r][bl.c] = 0;
    }
    for (const w of this.warnings) {
      danger[w.r][w.c] = Math.min(danger[w.r][w.c], w.timer);
    }

    // Collect all bombs (including hypothetical extra bomb) and propagate chain-reaction fuse times
    const allBombs: Array<{ c: number; r: number; range: number; pierce: boolean; fuse: number }> =
      this.bombs.map((b) => ({ c: b.c, r: b.r, range: b.range, pierce: b.pierce, fuse: Math.max(0.05, b.fuse) }));
    if (extraBomb) allBombs.push({ ...extraBomb });

    const markBomb = (b: { c: number; r: number; range: number; pierce: boolean; fuse: number }) => {
      danger[b.r][b.c] = Math.min(danger[b.r][b.c], b.fuse);
      for (const { dc, dr } of DIRS) {
        for (let d = 1; d <= b.range; d++) {
          const nc = b.c + dc * d;
          const nr = b.r + dr * d;
          if (nc < 0 || nc >= GRID_COLS || nr < 0 || nr >= GRID_ROWS) break;
          if (this.grid[nr][nc] === 1) break;
          danger[nr][nc] = Math.min(danger[nr][nc], b.fuse);
          if (this.grid[nr][nc] === 2 && !b.pierce) break;
        }
      }
    };

    // Two passes propagate chain reactions accurately
    for (let pass = 0; pass < 2; pass++) {
      for (const b of allBombs) markBomb(b);
      for (const b of allBombs) {
        const hitTime = danger[b.r][b.c];
        if (hitTime + 0.06 < b.fuse) {
          b.fuse = hitTime + 0.06;
        }
      }
    }
    for (const b of allBombs) markBomb(b);

    return danger;
  }

  private hasBlastLineOfSight(
    c: number,
    r: number,
    tc: number,
    tr: number,
    range: number,
    pierce: boolean
  ): boolean {
    if (c === tc) {
      const dist = Math.abs(tr - r);
      if (dist === 0 || dist > range) return false;
      const step = Math.sign(tr - r);
      for (let d = 1; d < dist; d++) {
        const cell = this.grid[r + step * d]?.[c];
        if (cell === 1 || (cell === 2 && !pierce)) return false;
      }
      return true;
    }
    if (r === tr) {
      const dist = Math.abs(tc - c);
      if (dist === 0 || dist > range) return false;
      const step = Math.sign(tc - c);
      for (let d = 1; d < dist; d++) {
        const cell = this.grid[r]?.[c + step * d];
        if (cell === 1 || (cell === 2 && !pierce)) return false;
      }
      return true;
    }
    return false;
  }

  private findSafePath(
    f: Fighter,
    startC: number,
    startR: number,
    danger: number[][],
    blockedBomb?: { c: number; r: number }
  ): Array<{ c: number; r: number }> | null {
    const speed = 215 * (1 + f.speedLevel * 0.14);
    const tileTime = TILE_PX / speed;
    const visited = new Set<string>([`${startC},${startR}`]);
    const queue: Array<{ c: number; r: number; path: Array<{ c: number; r: number }> }> = [
      { c: startC, r: startR, path: [] },
    ];

    while (queue.length > 0) {
      const cur = queue.shift()!;
      if (danger[cur.r][cur.c] === Infinity) {
        return cur.path;
      }
      if (cur.path.length >= 8) continue;

      for (const { dc, dr } of DIRS) {
        const nc = cur.c + dc;
        const nr = cur.r + dr;
        const key = `${nc},${nr}`;
        if (visited.has(key)) continue;
        if (blockedBomb && nc === blockedBomb.c && nr === blockedBomb.r) continue;
        if (!this.isTileWalkable(f, nc, nr)) continue;

        const arriveTime = (cur.path.length + 1) * tileTime;
        // Never step into an active blast or a tile exploding before we cross it
        if (danger[nr][nc] <= arriveTime + 0.18) continue;

        visited.add(key);
        queue.push({ c: nc, r: nr, path: [...cur.path, { c: nc, r: nr }] });
      }
    }
    return null;
  }

  private findSafeTargetPath(
    f: Fighter,
    startC: number,
    startR: number,
    danger: number[][],
    scoreTarget: (c: number, r: number, dist: number) => number,
    maxDepth = 16
  ): Array<{ c: number; r: number }> | null {
    const visited = new Set<string>([`${startC},${startR}`]);
    const queue: Array<{ c: number; r: number; path: Array<{ c: number; r: number }> }> = [
      { c: startC, r: startR, path: [] },
    ];

    let bestScore = -Infinity;
    let bestPath: Array<{ c: number; r: number }> | null = null;

    while (queue.length > 0) {
      const cur = queue.shift()!;
      if (cur.path.length > 0) {
        const s = scoreTarget(cur.c, cur.r, cur.path.length);
        if (s > bestScore) {
          bestScore = s;
          bestPath = cur.path;
        }
      }
      if (cur.path.length >= maxDepth) continue;

      for (const { dc, dr } of DIRS) {
        const nc = cur.c + dc;
        const nr = cur.r + dr;
        const key = `${nc},${nr}`;
        if (visited.has(key)) continue;
        if (!this.isTileWalkable(f, nc, nr)) continue;
        if (danger[nr][nc] < Infinity) continue;
        visited.add(key);
        queue.push({ c: nc, r: nr, path: [...cur.path, { c: nc, r: nr }] });
      }
    }
    return bestScore > 0 ? bestPath : null;
  }

  private updateAI(f: Fighter, dt: number, danger: number[][]): { mx: number; my: number } {
    const c = Math.floor(f.x / TILE_PX);
    const r = Math.floor(f.y / TILE_PX);
    if (f.aiBombCd > 0) f.aiBombCd -= dt;
    f.aiThinkTimer -= dt;

    const curDanger = danger[r]?.[c] ?? Infinity;
    const inDanger = curDanger < Infinity;

    // Drop reached waypoints
    while (f.aiPath.length > 0) {
      const wp = f.aiPath[0];
      const wx = (wp.c + 0.5) * TILE_PX;
      const wy = (wp.r + 0.5) * TILE_PX;
      if (Math.hypot(f.x - wx, f.y - wy) < 8) {
        f.aiPath.shift();
      } else {
        break;
      }
    }

    // Invalidate path if next waypoint is now blocked or dangerous (when we're currently safe)
    if (f.aiPath.length > 0) {
      const next = f.aiPath[0];
      if (!this.isTileWalkable(f, next.c, next.r) || (!inDanger && danger[next.r][next.c] < Infinity)) {
        f.aiPath = [];
      }
    }

    if (inDanger) {
      // Check if existing path ends on a safe tile and stays safe along the way
      const last = f.aiPath[f.aiPath.length - 1];
      const pathStillGood = last && danger[last.r][last.c] === Infinity;
      if (!pathStillGood || f.aiThinkTimer <= 0) {
        f.aiThinkTimer = 0.1;
        const esc = this.findSafePath(f, c, r, danger);
        if (esc && esc.length > 0) {
          f.aiPath = esc;
        }
      }
    } else if (f.aiThinkTimer <= 0 || f.aiPath.length === 0) {
      f.aiThinkTimer = 0.22 + Math.random() * 0.1;

      const centered = Math.hypot(f.x - (c + 0.5) * TILE_PX, f.y - (r + 0.5) * TILE_PX) < 18;
      const enemies = this.fighters.filter((o) => o.alive && o.slot !== f.slot);

      // 1. Check if we should drop a bomb right here
      if (centered && f.activeBombs < f.maxBombs && f.aiBombCd <= 0) {
        const enemyInSight = enemies.some((o) => {
          const oc = Math.floor(o.x / TILE_PX);
          const or = Math.floor(o.y / TILE_PX);
          return (
            this.hasBlastLineOfSight(c, r, oc, or, f.fireRange, f.hasPierce) ||
            Math.abs(oc - c) + Math.abs(or - r) <= 1
          );
        });
        const nearSoft = DIRS.some(({ dc, dr }) => this.grid[r + dr]?.[c + dc] === 2);

        if (enemyInSight || nearSoft) {
          const hypothetical = this.computeDangerMap({
            c,
            r,
            range: f.fireRange,
            pierce: f.hasPierce,
            fuse: BOMB_FUSE,
          });
          const esc = this.findSafePath(f, c, r, hypothetical, { c, r });
          if (esc && esc.length > 0) {
            this.tryPlaceBomb(f);
            f.aiBombCd = enemyInSight ? 0.55 : 0.9;
            f.aiPath = esc;
            return this.steerAlongPath(f, c, r);
          }
        }
      }

      // 2. Plan next safe objective: Pickup > Enemy attack spot > Soft block nearest an enemy
      const pickupPath = this.findSafeTargetPath(
        f,
        c,
        r,
        danger,
        (tc, tr, dist) => (this.pickups.some((pk) => pk.c === tc && pk.r === tr) ? 100 - dist * 5 : 0),
        10
      );

      if (pickupPath) {
        f.aiPath = pickupPath;
      } else {
        const huntPath = this.findSafeTargetPath(
          f,
          c,
          r,
          danger,
          (tc, tr, dist) => {
            let best = 0;
            // Attack position with blast line-of-sight to an enemy
            for (const o of enemies) {
              const oc = Math.floor(o.x / TILE_PX);
              const or = Math.floor(o.y / TILE_PX);
              if (this.hasBlastLineOfSight(tc, tr, oc, or, f.fireRange, f.hasPierce)) {
                best = Math.max(best, 90 - dist * 4);
              }
            }
            // Or tile adjacent to a soft block, biased toward nearest enemy
            if (DIRS.some(({ dc, dr }) => this.grid[tr + dr]?.[tc + dc] === 2)) {
              let minEnemyDist = 20;
              for (const o of enemies) {
                const d = Math.abs(Math.floor(o.x / TILE_PX) - tc) + Math.abs(Math.floor(o.y / TILE_PX) - tr);
                if (d < minEnemyDist) minEnemyDist = d;
              }
              best = Math.max(best, 55 - dist * 3 - minEnemyDist * 1.2);
            }
            return best;
          },
          16
        );

        if (huntPath) {
          f.aiPath = huntPath;
        }
      }
    }

    return this.steerAlongPath(f, c, r);
  }

  /** Aligns perpendicular corridor axis first so AI never snags on pillar corners. */
  private steerAlongPath(f: Fighter, c: number, r: number): { mx: number; my: number } {
    if (f.aiPath.length === 0) return { mx: 0, my: 0 };
    const next = f.aiPath[0];
    const centerX = (c + 0.5) * TILE_PX;
    const centerY = (r + 0.5) * TILE_PX;
    const tx = (next.c + 0.5) * TILE_PX;
    const ty = (next.r + 0.5) * TILE_PX;

    // Moving horizontally to next tile -> center Y in current row first!
    if (next.c !== c && Math.abs(f.y - centerY) > 6) {
      return { mx: 0, my: Math.sign(centerY - f.y) };
    }
    // Moving vertically to next tile -> center X in current col first!
    if (next.r !== r && Math.abs(f.x - centerX) > 6) {
      return { mx: Math.sign(centerX - f.x), my: 0 };
    }

    const dx = tx - f.x;
    const dy = ty - f.y;
    if (Math.abs(dx) > Math.abs(dy)) {
      return { mx: Math.sign(dx), my: 0 };
    }
    if (Math.abs(dy) > 1) {
      return { mx: 0, my: Math.sign(dy) };
    }
    return { mx: 0, my: 0 };
  }

  // ==================== FX & Helpers ====================

  private spawnPixelFx(key: string, x: number, y: number, scale = 1, speed = 1) {
    const def = this.assets.fxBank.get(key);
    if (!def) return;
    this.pixelFx.push({ def, x, y, frame: 0, scale, speed });
  }

  private spawnFloatText(x: number, y: number, text: string, color: string) {
    this.floatTexts.push({ x, y, text, color, life: 1.0, maxLife: 1.0 });
  }

  private showBanner(text: string, duration: number) {
    this.bannerText = text;
    this.bannerTimer = duration;
  }

  private setExpr(f: Fighter, expr: number, duration: number) {
    f.expr = expr;
    f.exprTimer = Math.max(f.exprTimer, duration);
  }

  private updateFx(dt: number) {
    for (let i = this.pixelFx.length - 1; i >= 0; i--) {
      const fx = this.pixelFx[i];
      fx.frame += dt * fx.def.fps * fx.speed;
      if (fx.frame >= fx.def.count) this.pixelFx.splice(i, 1);
    }
    for (let i = this.floatTexts.length - 1; i >= 0; i--) {
      const t = this.floatTexts[i];
      t.life -= dt;
      t.y -= 36 * dt;
      if (t.life <= 0) this.floatTexts.splice(i, 1);
    }
  }

  private finishMatch() {
    this.state = 'gameover';
    const alive = this.fighters.filter((f) => f.alive);
    let winner: Fighter | null = null;
    if (alive.length === 1) {
      winner = alive[0];
    } else if (alive.length > 1) {
      // Time up: winner by kills then blocks broken
      winner = [...alive].sort((a, b) => b.kills - a.kills || b.blocksBroken - a.blocksBroken)[0];
    }

    this.onGameOver({
      winnerSlot: winner ? winner.slot : null,
      winnerName: winner ? `${winner.label} · ${winner.char.name}` : '平局！全员同归于尽',
      winnerCharId: winner ? winner.char.id : null,
      winnerIsHuman: winner ? !winner.isAI : false,
      elapsed: Math.round(this.elapsed),
      players: this.fighters.map((f) => ({
        slot: f.slot,
        label: f.label,
        isAI: f.isAI,
        charId: f.char.id,
        name: f.char.name,
        color: f.color,
        alive: f.alive,
        kills: f.kills,
        maxBombs: f.maxBombs,
        fireRange: f.fireRange,
        speedLevel: f.speedLevel,
        hasShield: f.hasShield,
        hasKick: f.hasKick,
        hasPierce: f.hasPierce,
        blocksBroken: f.blocksBroken,
        pickupsGot: f.pickupsGot,
      })),
    });
  }

  private emitHud() {
    this.onHud({
      timeLeft: Math.ceil(this.timeLeft),
      suddenDeath: this.suddenDeathActive,
      players: this.fighters.map((f) => ({
        slot: f.slot,
        label: f.label,
        isAI: f.isAI,
        charId: f.char.id,
        name: f.char.name,
        color: f.color,
        alive: f.alive,
        kills: f.kills,
        maxBombs: f.maxBombs,
        fireRange: f.fireRange,
        speedLevel: f.speedLevel,
        hasShield: f.hasShield,
        hasKick: f.hasKick,
        hasPierce: f.hasPierce,
      })),
    });
  }

  // ==================== Rendering ====================

  private render() {
    const ctx = this.ctx;
    const cw = this.canvas.width;
    const ch = this.canvas.height;
    if (!cw || !ch) return;

    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.clearRect(0, 0, cw, ch);

    // Background
    const bgGrad = ctx.createRadialGradient(cw / 2, ch / 2, 40, cw / 2, ch / 2, Math.max(cw, ch) * 0.7);
    bgGrad.addColorStop(0, '#1e1b4b');
    bgGrad.addColorStop(1, '#090d1f');
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, cw, ch);

    // Compute board scale & centered offset
    const pad = 4;
    const scale = Math.min((cw - pad * 2) / BOARD_W, (ch - pad * 2) / BOARD_H);
    const sx = this.shakeTimer > 0 ? (Math.random() - 0.5) * this.shakeMag * 2 : 0;
    const sy = this.shakeTimer > 0 ? (Math.random() - 0.5) * this.shakeMag * 2 : 0;
    const ox = (cw - BOARD_W * scale) / 2 + sx * scale;
    const oy = (ch - BOARD_H * scale) / 2 + sy * scale;

    ctx.save();
    ctx.translate(ox, oy);
    ctx.scale(scale, scale);

    // Outer neon arcade frame
    ctx.shadowColor = this.suddenDeathActive ? 'rgba(244,63,94,0.55)' : 'rgba(251,146,60,0.35)';
    ctx.shadowBlur = 24;
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(-6, -6, BOARD_W + 12, BOARD_H + 12);
    ctx.shadowBlur = 0;

    this.drawBoard(ctx);
    this.drawWarnings(ctx);
    this.drawPickups(ctx);
    this.drawBombs(ctx);
    this.drawBlasts(ctx);
    this.drawFighters(ctx);
    this.drawPixelFx(ctx);
    this.drawFloatTexts(ctx);

    ctx.restore();

    // Top Center Banner
    if (this.bannerTimer > 0 && this.bannerText) {
      ctx.save();
      ctx.globalAlpha = Math.min(1, this.bannerTimer * 2.2);
      const fontSize = Math.round(Math.min(cw, ch) * 0.065);
      ctx.font = `900 ${fontSize}px "PingFang SC", "Impact", sans-serif`;
      ctx.textAlign = 'center';
      ctx.lineWidth = Math.max(6, fontSize * 0.16);
      ctx.strokeStyle = '#090d1f';
      ctx.strokeText(this.bannerText, cw / 2, ch * 0.22);
      ctx.fillStyle = '#fde047';
      ctx.fillText(this.bannerText, cw / 2, ch * 0.22);
      ctx.restore();
    }
  }

  private drawBoard(ctx: CanvasRenderingContext2D) {
    const tiles = this.assets.tiles;
    const props = this.assets.props;

    for (let r = 0; r < GRID_ROWS; r++) {
      for (let c = 0; c < GRID_COLS; c++) {
        const x = c * TILE_PX;
        const y = r * TILE_PX;
        const cell = this.grid[r][c];

        // Grass floor underneath
        if (tiles) {
          const v = this.floorVariant[r][c];
          ctx.drawImage(tiles, v * 128, 0, 128, 128, x, y, TILE_PX + 0.5, TILE_PX + 0.5);
        } else {
          ctx.fillStyle = (r + c) % 2 === 0 ? '#3f7d38' : '#366b30';
          ctx.fillRect(x, y, TILE_PX, TILE_PX);
        }

        // Subtle checkerboard overlay for crisp lane readability
        if ((r + c) % 2 === 1 && cell === 0) {
          ctx.fillStyle = 'rgba(0,0,0,0.07)';
          ctx.fillRect(x, y, TILE_PX, TILE_PX);
        }

        if (cell === 1) {
          // Solid indestructible stone block
          if (tiles) {
            ctx.drawImage(tiles, 6 * 128, 0, 128, 128, x, y, TILE_PX, TILE_PX);
          } else {
            ctx.fillStyle = '#334155';
            ctx.fillRect(x, y, TILE_PX, TILE_PX);
          }
          // 3D bevel highlight & shadow
          ctx.fillStyle = 'rgba(255,255,255,0.16)';
          ctx.fillRect(x, y, TILE_PX, 5);
          ctx.fillStyle = 'rgba(0,0,0,0.38)';
          ctx.fillRect(x, y + TILE_PX - 7, TILE_PX, 7);
          ctx.strokeStyle = 'rgba(15,23,42,0.55)';
          ctx.lineWidth = 2;
          ctx.strokeRect(x + 1, y + 1, TILE_PX - 2, TILE_PX - 2);
        } else if (cell === 2) {
          // Destructible crate/prop with warm wood pad
          ctx.fillStyle = 'rgba(15,23,42,0.28)';
          ctx.beginPath();
          ctx.ellipse(x + TILE_PX / 2, y + TILE_PX - 8, 22, 7, 0, 0, Math.PI * 2);
          ctx.fill();

          if (props) {
            const idx = this.softPropIdx[r][c];
            const pc = idx % 4;
            const pr = Math.floor(idx / 4);
            ctx.drawImage(props, pc * 192, pr * 192, 192, 192, x + 2, y - 4, TILE_PX - 4, TILE_PX + 2);
          } else {
            ctx.fillStyle = '#b45309';
            ctx.fillRect(x + 4, y + 4, TILE_PX - 8, TILE_PX - 8);
          }
        }
      }
    }
  }

  private drawWarnings(ctx: CanvasRenderingContext2D) {
    for (const w of this.warnings) {
      const pulse = 0.5 + 0.5 * Math.sin(w.timer * 24);
      const x = w.c * TILE_PX;
      const y = w.r * TILE_PX;
      ctx.save();
      ctx.fillStyle = `rgba(244, 63, 94, ${0.28 + pulse * 0.35})`;
      ctx.fillRect(x + 2, y + 2, TILE_PX - 4, TILE_PX - 4);
      ctx.strokeStyle = '#fb7185';
      ctx.lineWidth = 3;
      ctx.strokeRect(x + 3, y + 3, TILE_PX - 6, TILE_PX - 6);
      ctx.fillStyle = '#fff';
      ctx.font = '900 26px "Impact", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('!', x + TILE_PX / 2, y + TILE_PX / 2 + 9);
      ctx.restore();
    }
  }

  private drawPickups(ctx: CanvasRenderingContext2D) {
    const sheet = this.assets.items;
    for (const pk of this.pickups) {
      const def = POWERUP_BY_KIND[pk.kind];
      const cx = (pk.c + 0.5) * TILE_PX;
      const cy = (pk.r + 0.5) * TILE_PX;
      const bob = Math.sin(pk.age * 5.5) * 4;

      ctx.save();
      // Glowing halo
      ctx.fillStyle = def.color;
      ctx.globalAlpha = 0.24 + 0.1 * Math.sin(pk.age * 6);
      ctx.beginPath();
      ctx.arc(cx, cy, 24, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 1;

      ctx.strokeStyle = def.color;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(cx, cy + bob, 20, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(15,23,42,0.78)';
      ctx.fill();
      ctx.stroke();

      if (sheet) {
        const col = def.itemIdx % 7;
        const row = Math.floor(def.itemIdx / 7);
        ctx.drawImage(sheet, col * 160, row * 160, 160, 160, cx - 18, cy - 18 + bob, 36, 36);
      }

      // Tiny tag label
      ctx.font = '900 11px "PingFang SC", sans-serif';
      ctx.textAlign = 'center';
      ctx.lineWidth = 3;
      ctx.strokeStyle = '#090d1f';
      ctx.strokeText(def.short, cx, cy + 26);
      ctx.fillStyle = '#fff';
      ctx.fillText(def.short, cx, cy + 26);
      ctx.restore();
    }
  }

  private drawBombs(ctx: CanvasRenderingContext2D) {
    const sheet = this.assets.items;
    for (const b of this.bombs) {
      const urgency = 1 - Math.max(0, b.fuse / BOMB_FUSE);
      const pulseSpeed = 8 + urgency * 18;
      const scale = 1 + Math.sin(this.elapsed * pulseSpeed) * (0.06 + urgency * 0.08);
      const size = 50 * scale;

      ctx.save();
      ctx.translate(b.x, b.y);

      // Shadow
      ctx.fillStyle = 'rgba(0,0,0,0.4)';
      ctx.beginPath();
      ctx.ellipse(0, 18, 20, 7, 0, 0, Math.PI * 2);
      ctx.fill();

      // Danger ring when about to explode
      if (urgency > 0.6) {
        ctx.strokeStyle = b.pierce ? '#c084fc' : '#fb923c';
        ctx.globalAlpha = 0.5 + 0.5 * Math.sin(this.elapsed * 26);
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(0, 0, 26, 0, Math.PI * 2);
        ctx.stroke();
        ctx.globalAlpha = 1;
      }

      if (sheet) {
        // Bomb icon = idx 13 (col 6, row 1)
        const idx = b.pierce ? 2 : 13;
        const col = idx % 7;
        const row = Math.floor(idx / 7);
        if (urgency > 0.72 && Math.floor(this.elapsed * 24) % 2 === 0) {
          ctx.filter = 'brightness(1.85)';
        }
        ctx.drawImage(sheet, col * 160, row * 160, 160, 160, -size / 2, -size / 2 - 2, size, size);
      } else {
        ctx.fillStyle = '#1e293b';
        ctx.beginPath();
        ctx.arc(0, 0, 18 * scale, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
  }

  private drawBlasts(ctx: CanvasRenderingContext2D) {
    for (const bl of this.blasts) {
      const ratio = bl.life / bl.maxLife;
      const alpha = Math.min(1, ratio * 2.2);
      const thick = TILE_PX * (0.45 + 0.45 * Math.sin(ratio * Math.PI));
      const cx = (bl.c + 0.5) * TILE_PX;
      const cy = (bl.r + 0.5) * TILE_PX;

      ctx.save();
      ctx.globalAlpha = alpha;
      const outerColor = bl.pierce ? '#a855f7' : '#f97316';
      const innerColor = bl.pierce ? '#e9d5ff' : '#fef08a';

      ctx.fillStyle = outerColor;
      if (bl.isCenter) {
        ctx.beginPath();
        ctx.arc(cx, cy, thick * 0.65, 0, Math.PI * 2);
        ctx.fill();
      } else if (bl.dir === 'h') {
        ctx.fillRect(bl.c * TILE_PX, cy - thick / 2, TILE_PX, thick);
      } else {
        ctx.fillRect(cx - thick / 2, bl.r * TILE_PX, thick, TILE_PX);
      }

      // Bright core
      ctx.fillStyle = innerColor;
      const core = thick * 0.48;
      if (bl.isCenter) {
        ctx.beginPath();
        ctx.arc(cx, cy, core * 0.7, 0, Math.PI * 2);
        ctx.fill();
      } else if (bl.dir === 'h') {
        ctx.fillRect(bl.c * TILE_PX, cy - core / 2, TILE_PX, core);
      } else {
        ctx.fillRect(cx - core / 2, bl.r * TILE_PX, core, TILE_PX);
      }
      ctx.restore();
    }
  }

  private drawFighters(ctx: CanvasRenderingContext2D) {
    // Y-sort fighters so front overlaps back naturally
    const sorted = [...this.fighters].sort((a, b) => a.y - b.y);
    for (const f of sorted) {
      if (!f.alive) continue;

      ctx.save();
      ctx.translate(f.x, f.y);

      // Colored player indicator ring on ground
      ctx.strokeStyle = f.color;
      ctx.lineWidth = 3;
      ctx.globalAlpha = 0.85;
      ctx.beginPath();
      ctx.ellipse(0, 14, 21, 9, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.globalAlpha = 1;

      // Shadow
      ctx.fillStyle = 'rgba(0,0,0,0.35)';
      ctx.beginPath();
      ctx.ellipse(0, 14, 18, 7, 0, 0, Math.PI * 2);
      ctx.fill();

      // Shield bubble
      if (f.hasShield) {
        ctx.strokeStyle = 'rgba(56, 189, 248, 0.9)';
        ctx.fillStyle = 'rgba(56, 189, 248, 0.16)';
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.arc(0, -14, 30, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }

      if (f.invulnTimer > 0 && Math.floor(f.invulnTimer * 20) % 2 === 0) {
        ctx.globalAlpha = 0.5;
      }

      ctx.save();
      ctx.scale(f.facing, 1);

      const row = f.moving ? 1 : 0;
      const frame = Math.floor(f.animTime) % 8;
      const bodySize = 58;
      if (this.assets.heroBody) {
        ctx.drawImage(
          this.assets.heroBody,
          frame * 160,
          row * 160,
          160,
          160,
          -bodySize / 2,
          -bodySize + 18,
          bodySize,
          bodySize
        );
      }

      const headBob = f.moving ? Math.sin(f.animTime * 1.6) * 2.5 : Math.sin(f.animTime) * 1.2;
      const headSize = 46;
      if (f.headImg && f.headImg.complete) {
        const col = f.expr % 5;
        const hRow = Math.floor(f.expr / 5);
        ctx.drawImage(
          f.headImg,
          col * 256,
          hRow * 256,
          256,
          256,
          -headSize / 2 + (f.moving ? 3 : 0),
          -bodySize - 10 + headBob,
          headSize,
          headSize
        );
      }
      ctx.restore();

      // Slot badge above head
      ctx.font = '900 12px "PingFang SC", "Impact", sans-serif';
      ctx.textAlign = 'center';
      ctx.lineWidth = 3.5;
      ctx.strokeStyle = '#090d1f';
      ctx.strokeText(f.label, 0, -56);
      ctx.fillStyle = f.color;
      ctx.fillText(f.label, 0, -56);

      ctx.restore();
    }
  }

  private drawPixelFx(ctx: CanvasRenderingContext2D) {
    if (this.pixelFx.length === 0) return;
    ctx.save();
    ctx.imageSmoothingEnabled = false;
    for (const fx of this.pixelFx) {
      const idx = Math.min(fx.def.count - 1, Math.floor(fx.frame));
      const col = idx % fx.def.cols;
      const row = Math.floor(idx / fx.def.cols);
      const dw = fx.def.frameW * fx.scale;
      const dh = fx.def.frameH * fx.scale;
      ctx.drawImage(
        fx.def.img,
        col * fx.def.frameW,
        row * fx.def.frameH,
        fx.def.frameW,
        fx.def.frameH,
        fx.x - dw / 2,
        fx.y - dh / 2,
        dw,
        dh
      );
    }
    ctx.restore();
  }

  private drawFloatTexts(ctx: CanvasRenderingContext2D) {
    for (const t of this.floatTexts) {
      ctx.save();
      ctx.globalAlpha = Math.min(1, t.life * 2);
      ctx.font = '900 18px "PingFang SC", "Impact", sans-serif';
      ctx.textAlign = 'center';
      ctx.lineWidth = 4;
      ctx.strokeStyle = '#090d1f';
      ctx.strokeText(t.text, t.x, t.y);
      ctx.fillStyle = t.color;
      ctx.fillText(t.text, t.x, t.y);
      ctx.restore();
    }
  }
}
