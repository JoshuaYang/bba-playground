import type { CharacterConfig } from '../../../types.ts';
import type { DefenseAssets } from './assets.ts';
import { defenseSfx } from './audio.ts';
import {
  BOARD_H,
  BOARD_W,
  EXPR,
  GRID_COLS,
  GRID_ROWS,
  PATH_WAYPOINTS,
  STANDARD_WAVES,
  START_GOLD,
  START_LIVES,
  TD_ENEMIES,
  TILE_PX,
  TOWER_BY_KIND,
  type TowerKind,
} from './config.ts';

export interface SelectedTowerInfo {
  id: number;
  kind: TowerKind;
  name: string;
  charName: string;
  level: number;
  damage: number;
  range: number;
  kills: number;
  upgradeCost: number | null; // null if max level
  sellValue: number;
}

export interface DefenseHudSnapshot {
  gold: number;
  lives: number;
  maxLives: number;
  wave: number;
  totalWaves: number;
  endless: boolean;
  kills: number;
  speedMult: 1 | 2;
  wavePrepTimer: number; // >0 between waves
  nukeReady: number; // 0..1
  selectedBuildKind: TowerKind;
  selectedTower: SelectedTowerInfo | null;
}

export interface DefenseResult {
  victory: boolean;
  endless: boolean;
  waveReached: number;
  kills: number;
  goldEarned: number;
  livesLeft: number;
}

interface Tower {
  id: number;
  c: number;
  r: number;
  x: number;
  y: number;
  kind: TowerKind;
  level: number; // 1..3
  char: CharacterConfig;
  headImg?: HTMLImageElement;
  facing: number;
  cooldown: number;
  attackAnim: number;
  kills: number;
  totalSpent: number;
}

interface Enemy {
  id: number;
  archId: string;
  x: number;
  y: number;
  wpIdx: number;
  progress: number; // total distance walked
  hp: number;
  maxHp: number;
  speed: number;
  gold: number;
  livesCost: number;
  drawSize: number;
  isBoss: boolean;
  facing: number;
  animTime: number;
  slowTimer: number;
  hitFlash: number;
}

interface Projectile {
  kind: TowerKind;
  towerId: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  targetId: number;
  damage: number;
  splash: number;
  color: string;
  life: number;
}

interface LightningArc {
  points: Array<{ x: number; y: number }>;
  life: number;
  maxLife: number;
}

interface PixelFxInst {
  def: { img: HTMLCanvasElement; frameW: number; frameH: number; cols: number; count: number; fps: number };
  x: number;
  y: number;
  frame: number;
  scale: number;
  speed: number;
}

interface FloatText {
  x: number;
  y: number;
  text: string;
  color: string;
  life: number;
}

export class DefenseEngine {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private assets: DefenseAssets;
  private onHud: (snap: DefenseHudSnapshot) => void;
  private onGameOver: (res: DefenseResult) => void;

  private rafId = 0;
  private lastTime = 0;
  private state: 'idle' | 'playing' | 'paused' | 'gameover' = 'idle';
  private hudTimer = 0;

  private roadGrid: boolean[][] = [];
  private floorVariant: number[][] = [];
  private decors: Array<{ c: number; r: number; iconIdx: number }> = [];
  private waypointsPx: Array<{ x: number; y: number }> = [];

  private gold = START_GOLD;
  private goldEarned = START_GOLD;
  private lives = START_LIVES;
  private wave = 0;
  private endless = false;
  private kills = 0;
  private speedMult: 1 | 2 = 1;

  private waveQueue: string[] = [];
  private spawnCd = 0;
  private wavePrepTimer = 3.0;
  private nukeCd = 0;

  private towers: Tower[] = [];
  private enemies: Enemy[] = [];
  private projectiles: Projectile[] = [];
  private arcs: LightningArc[] = [];
  private pixelFx: PixelFxInst[] = [];
  private floatTexts: FloatText[] = [];
  private nextId = 1;

  private selectedBuildKind: TowerKind = 'fire';
  private selectedTowerId: number | null = null;
  private hoverCell: { c: number; r: number } | null = null;

  private boardScale = 1;
  private boardOx = 0;
  private boardOy = 0;
  private shakeTimer = 0;
  private shakeMag = 0;
  private flashAlpha = 0;
  private bannerText = '';
  private bannerTimer = 0;

  private onPointerMove: (e: PointerEvent) => void;
  private onPointerDown: (e: PointerEvent) => void;
  private onPointerLeave: () => void;

  constructor(
    canvas: HTMLCanvasElement,
    assets: DefenseAssets,
    callbacks: {
      onHud: (snap: DefenseHudSnapshot) => void;
      onGameOver: (res: DefenseResult) => void;
    }
  ) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d')!;
    this.assets = assets;
    this.onHud = callbacks.onHud;
    this.onGameOver = callbacks.onGameOver;

    this.buildMapLayout();

    this.onPointerMove = (e) => {
      this.hoverCell = this.clientToCell(e.clientX, e.clientY);
    };
    this.onPointerLeave = () => {
      this.hoverCell = null;
    };
    this.onPointerDown = (e) => {
      if (this.state !== 'playing') return;
      const cell = this.clientToCell(e.clientX, e.clientY);
      if (!cell) {
        this.selectedTowerId = null;
        this.emitHud();
        return;
      }
      this.handleCellClick(cell.c, cell.r);
    };

    canvas.addEventListener('pointermove', this.onPointerMove);
    canvas.addEventListener('pointerleave', this.onPointerLeave);
    canvas.addEventListener('pointerdown', this.onPointerDown);
    this.resize();
  }

  private buildMapLayout() {
    this.roadGrid = Array.from({ length: GRID_ROWS }, () => Array(GRID_COLS).fill(false));
    this.floorVariant = Array.from({ length: GRID_ROWS }, () =>
      Array.from({ length: GRID_COLS }, () => {
        const r = Math.random();
        return r < 0.62 ? 0 : r < 0.8 ? 1 : r < 0.92 ? 2 : 3;
      })
    );

    this.waypointsPx = PATH_WAYPOINTS.map((wp) => ({
      x: (wp.c + 0.5) * TILE_PX,
      y: (wp.r + 0.5) * TILE_PX,
    }));

    // Mark road tiles along straight segments between waypoints
    for (let i = 0; i < PATH_WAYPOINTS.length - 1; i++) {
      const a = PATH_WAYPOINTS[i];
      const b = PATH_WAYPOINTS[i + 1];
      const dc = Math.sign(b.c - a.c);
      const dr = Math.sign(b.r - a.r);
      let c = a.c;
      let r = a.r;
      this.roadGrid[r][c] = true;
      while (c !== b.c || r !== b.r) {
        c += dc;
        r += dr;
        this.roadGrid[r][c] = true;
      }
    }

    // Subtle decorative trees on far corners (never blocking good build spots next to road)
    this.decors = [];
    const cornerDecors = [
      { c: 0, r: 7, iconIdx: 0 },
      { c: 0, r: 8, iconIdx: 6 },
      { c: 1, r: 8, iconIdx: 1 },
      { c: 13, r: 0, iconIdx: 0 },
      { c: 12, r: 0, iconIdx: 7 },
      { c: 13, r: 8, iconIdx: 1 },
    ];
    for (const d of cornerDecors) {
      if (!this.roadGrid[d.r][d.c]) this.decors.push(d);
    }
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

  private clientToCell(clientX: number, clientY: number): { c: number; r: number } | null {
    const rect = this.canvas.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const px = (clientX - rect.left) * dpr;
    const py = (clientY - rect.top) * dpr;
    const bx = (px - this.boardOx) / this.boardScale;
    const by = (py - this.boardOy) / this.boardScale;
    const c = Math.floor(bx / TILE_PX);
    const r = Math.floor(by / TILE_PX);
    if (c < 0 || c >= GRID_COLS || r < 0 || r >= GRID_ROWS) return null;
    return { c, r };
  }

  start(endless = false) {
    this.endless = endless;
    this.gold = START_GOLD;
    this.goldEarned = START_GOLD;
    this.lives = START_LIVES;
    this.wave = 0;
    this.kills = 0;
    this.speedMult = 1;
    this.waveQueue = [];
    this.spawnCd = 0;
    this.wavePrepTimer = 4.0;
    this.nukeCd = 0;

    this.towers = [];
    this.enemies = [];
    this.projectiles = [];
    this.arcs = [];
    this.pixelFx = [];
    this.floatTexts = [];
    this.selectedTowerId = null;
    this.selectedBuildKind = 'fire';

    this.showBanner(
      endless ? '♾️ 无尽塔防开启！点击草地部署同学防御塔！' : '🏰 守卫教室！点击草地布置同学防御塔！',
      2.4
    );

    this.state = 'playing';
    this.emitHud();
    this.lastTime = performance.now();
    cancelAnimationFrame(this.rafId);
    this.rafId = requestAnimationFrame(this.loop);
  }

  continueEndless() {
    if (this.state !== 'gameover') return;
    this.endless = true;
    this.wavePrepTimer = 4.0;
    this.lives = Math.min(START_LIVES, this.lives + 5);
    this.showBanner('♾️ 进入无尽波次！生命 +5，准备迎接更强怪物！', 2.4);
    this.state = 'playing';
    this.emitHud();
    this.lastTime = performance.now();
  }

  setBuildKind(kind: TowerKind) {
    this.selectedBuildKind = kind;
    this.selectedTowerId = null;
    this.emitHud();
  }

  toggleSpeed(): 1 | 2 {
    this.speedMult = this.speedMult === 1 ? 2 : 1;
    this.emitHud();
    return this.speedMult;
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

  sendWaveEarly() {
    if (this.state !== 'playing' || this.wavePrepTimer <= 0) return;
    const bonus = Math.min(30, Math.max(10, Math.ceil(this.wavePrepTimer * 4)));
    this.gold += bonus;
    this.goldEarned += bonus;
    this.wavePrepTimer = 0;
    this.spawnFloatText(this.waypointsPx[0].x + 60, this.waypointsPx[0].y, `+${bonus}G 提前发波`, '#fde047');
    this.startNextWave();
  }

  triggerNuke() {
    if (this.state !== 'playing' || this.nukeCd > 0) return;
    this.nukeCd = 24;
    const dmg = 260 + this.wave * 38;
    defenseSfx.explode();
    this.shakeTimer = 0.35;
    this.shakeMag = 12;
    this.flashAlpha = 0.4;
    this.showBanner('💣 全屏超级清场大招！', 1.5);

    for (let i = this.enemies.length - 1; i >= 0; i--) {
      const e = this.enemies[i];
      this.spawnPixelFx('explosion', e.x, e.y, 1.1, 1.3);
      this.damageEnemy(e, dmg);
    }
    this.emitHud();
  }

  upgradeSelectedTower() {
    const t = this.towers.find((x) => x.id === this.selectedTowerId);
    if (!t || t.level >= 3) return;
    const def = TOWER_BY_KIND[t.kind];
    const cost = def.upgradeCosts[t.level - 1];
    if (this.gold < cost) return;
    this.gold -= cost;
    t.level += 1;
    t.totalSpent += cost;
    defenseSfx.upgrade();
    this.spawnPixelFx('pickup', t.x, t.y - 16, 1.2, 1.3);
    this.spawnFloatText(t.x, t.y - 44, `⬆️ Lv.${t.level}!`, '#fde047');
    this.emitHud();
  }

  sellSelectedTower() {
    const idx = this.towers.findIndex((x) => x.id === this.selectedTowerId);
    if (idx === -1) return;
    const t = this.towers[idx];
    const refund = Math.round(t.totalSpent * 0.7);
    this.gold += refund;
    this.towers.splice(idx, 1);
    this.selectedTowerId = null;
    defenseSfx.place();
    this.spawnFloatText(t.x, t.y - 30, `+${refund}G 出售`, '#4ade80');
    this.emitHud();
  }

  destroy() {
    cancelAnimationFrame(this.rafId);
    this.canvas.removeEventListener('pointermove', this.onPointerMove);
    this.canvas.removeEventListener('pointerleave', this.onPointerLeave);
    this.canvas.removeEventListener('pointerdown', this.onPointerDown);
  }

  private isDecorAt(c: number, r: number): boolean {
    return this.decors.some((d) => d.c === c && d.r === r);
  }

  private canBuildAt(c: number, r: number): boolean {
    if (this.roadGrid[r]?.[c]) return false;
    if (this.isDecorAt(c, r)) return false;
    if (this.towers.some((t) => t.c === c && t.r === r)) return false;
    return true;
  }

  private handleCellClick(c: number, r: number) {
    const existing = this.towers.find((t) => t.c === c && t.r === r);
    if (existing) {
      this.selectedTowerId = existing.id === this.selectedTowerId ? null : existing.id;
      this.emitHud();
      return;
    }

    if (!this.canBuildAt(c, r)) {
      this.selectedTowerId = null;
      this.emitHud();
      return;
    }

    const def = TOWER_BY_KIND[this.selectedBuildKind];
    if (this.gold < def.cost) {
      this.spawnFloatText((c + 0.5) * TILE_PX, (r + 0.5) * TILE_PX - 16, '金币不足!', '#fb7185');
      return;
    }

    this.gold -= def.cost;
    const roster = this.assets.roster;
    const char = roster[def.charSlot % roster.length] || roster[0];
    const tower: Tower = {
      id: this.nextId++,
      c,
      r,
      x: (c + 0.5) * TILE_PX,
      y: (r + 0.5) * TILE_PX,
      kind: def.kind,
      level: 1,
      char,
      headImg: this.assets.heads.get(char.id),
      facing: 1,
      cooldown: 0.1,
      attackAnim: 0,
      kills: 0,
      totalSpent: def.cost,
    };
    this.towers.push(tower);
    this.selectedTowerId = tower.id;
    defenseSfx.place();
    this.spawnPixelFx('pickup', tower.x, tower.y - 12, 1.0, 1.4);
    this.emitHud();
  }

  private buildWaveQueue(waveNum: number): string[] {
    const list: string[] = [];
    const count = 8 + waveNum * 3;
    for (let i = 0; i < count; i++) {
      if (waveNum === 1) list.push('slime');
      else if (waveNum === 2) list.push(i % 3 === 0 ? 'exam' : 'slime');
      else if (waveNum === 3) list.push(i % 4 === 0 ? 'book' : i % 2 === 0 ? 'exam' : 'slime');
      else if (waveNum === 4) list.push(i % 4 === 0 ? 'ghost' : i % 3 === 0 ? 'book' : 'exam');
      else if (waveNum === 5) list.push(i % 5 === 0 ? 'robot' : i % 2 === 0 ? 'book' : 'ghost');
      else if (waveNum <= 8) {
        const pool = ['exam', 'book', 'ghost', 'robot', 'golem'];
        list.push(pool[i % pool.length]);
      } else {
        const pool = ['ghost', 'robot', 'golem', 'book', 'robot'];
        list.push(pool[i % pool.length]);
      }
    }
    if (waveNum % 5 === 0) {
      const bossCount = Math.min(3, Math.floor(waveNum / 5));
      for (let b = 0; b < bossCount; b++) list.push('boss');
    }
    return list;
  }

  private startNextWave() {
    this.wave += 1;
    this.waveQueue = this.buildWaveQueue(this.wave);
    this.spawnCd = 0.25;
    defenseSfx.waveStart();
    if (this.wave % 5 === 0) {
      this.showBanner(`👑 第 ${this.wave} 波 · 史莱姆王 Boss 来袭！`, 2.2);
    } else {
      this.showBanner(`⚔️ 第 ${this.wave} 波进攻开始！`, 1.4);
    }
    this.emitHud();
  }

  private loop = (now: number) => {
    this.rafId = requestAnimationFrame(this.loop);
    const rawDt = Math.min(0.05, Math.max(0.001, (now - this.lastTime) / 1000));
    this.lastTime = now;

    if (this.state === 'playing') {
      this.update(rawDt * this.speedMult);
    }
    this.render();
  };

  private update(dt: number) {
    if (this.shakeTimer > 0) this.shakeTimer -= dt;
    if (this.flashAlpha > 0) this.flashAlpha = Math.max(0, this.flashAlpha - dt * 2.4);
    if (this.bannerTimer > 0) this.bannerTimer -= dt;
    if (this.nukeCd > 0) this.nukeCd = Math.max(0, this.nukeCd - dt);

    // Wave management
    if (this.waveQueue.length > 0) {
      this.spawnCd -= dt;
      if (this.spawnCd <= 0) {
        const archId = this.waveQueue.shift()!;
        this.spawnEnemy(archId);
        this.spawnCd = Math.max(0.32, 0.85 - this.wave * 0.035);
      }
    } else if (this.enemies.length === 0) {
      if (!this.endless && this.wave >= STANDARD_WAVES) {
        this.finishMatch(true);
        return;
      }
      if (this.wavePrepTimer <= 0) {
        this.wavePrepTimer = 7.5;
        if (this.wave > 0) {
          const waveBonus = 30 + this.wave * 8;
          this.gold += waveBonus;
          this.goldEarned += waveBonus;
          this.showBanner(`✅ 第 ${this.wave} 波守住了！奖励 +${waveBonus}G`, 1.8);
        }
      } else {
        this.wavePrepTimer -= dt;
        if (this.wavePrepTimer <= 0) {
          this.startNextWave();
        }
      }
    }

    this.updateEnemies(dt);
    this.updateTowers(dt);
    this.updateProjectiles(dt);
    this.updateFx(dt);

    this.hudTimer -= dt;
    if (this.hudTimer <= 0) {
      this.hudTimer = 0.1;
      this.emitHud();
    }
  }

  private spawnEnemy(archId: string) {
    const arch = TD_ENEMIES[archId] || TD_ENEMIES.slime;
    const scale = 1 + (this.wave - 1) * 0.22 + Math.max(0, this.wave - 10) * 0.28;
    const hp = Math.round(arch.hp * scale);
    const start = this.waypointsPx[0];
    this.enemies.push({
      id: this.nextId++,
      archId: arch.id,
      x: start.x - 24,
      y: start.y,
      wpIdx: 1,
      progress: 0,
      hp,
      maxHp: hp,
      speed: arch.speed * (1 + Math.min(0.4, (this.wave - 1) * 0.025)),
      gold: arch.gold,
      livesCost: arch.livesCost,
      drawSize: arch.drawSize,
      isBoss: Boolean(arch.isBoss),
      facing: 1,
      animTime: Math.random() * 5,
      slowTimer: 0,
      hitFlash: 0,
    });
  }

  private updateEnemies(dt: number) {
    for (let i = this.enemies.length - 1; i >= 0; i--) {
      const e = this.enemies[i];
      e.animTime += dt;
      if (e.slowTimer > 0) e.slowTimer -= dt;
      if (e.hitFlash > 0) e.hitFlash -= dt;

      const target = this.waypointsPx[e.wpIdx];
      if (!target) {
        // Reached campus gate!
        this.enemies.splice(i, 1);
        this.lives = Math.max(0, this.lives - e.livesCost);
        defenseSfx.leak();
        this.shakeTimer = 0.22;
        this.shakeMag = 8;
        this.spawnFloatText(
          this.waypointsPx[this.waypointsPx.length - 1].x - 20,
          this.waypointsPx[this.waypointsPx.length - 1].y - 30,
          `-${e.livesCost} ❤️`,
          '#fb7185'
        );
        if (this.lives <= 0) {
          this.finishMatch(false);
          return;
        }
        continue;
      }

      const spd = e.speed * (e.slowTimer > 0 ? 0.55 : 1);
      const step = spd * dt;
      const dx = target.x - e.x;
      const dy = target.y - e.y;
      const dist = Math.hypot(dx, dy);

      if (Math.abs(dx) > 1) e.facing = dx > 0 ? 1 : -1;

      if (dist <= step) {
        e.x = target.x;
        e.y = target.y;
        e.progress += dist;
        e.wpIdx += 1;
      } else {
        e.x += (dx / dist) * step;
        e.y += (dy / dist) * step;
        e.progress += step;
      }
    }
  }

  private updateTowers(dt: number) {
    for (const t of this.towers) {
      if (t.attackAnim > 0) t.attackAnim = Math.max(0, t.attackAnim - dt);
      if (t.cooldown > 0) {
        t.cooldown -= dt;
        continue;
      }

      const def = TOWER_BY_KIND[t.kind];
      const range = def.range[t.level - 1];
      const dmg = def.damage[t.level - 1];

      // Target enemy furthest along the path within range
      let target: Enemy | null = null;
      for (const e of this.enemies) {
        if (Math.hypot(e.x - t.x, e.y - t.y) <= range) {
          if (!target || e.progress > target.progress) target = e;
        }
      }
      if (!target) continue;

      t.facing = target.x >= t.x ? 1 : -1;
      t.cooldown = def.cooldown[t.level - 1];
      t.attackAnim = 0.24;
      defenseSfx.shoot(t.kind);

      if (t.kind === 'lightning') {
        this.fireChainLightning(t, target, dmg, 2 + t.level);
      } else {
        const ang = Math.atan2(target.y - t.y, target.x - t.x);
        const speed = t.kind === 'rocket' ? 380 : 540;
        this.projectiles.push({
          kind: t.kind,
          towerId: t.id,
          x: t.x,
          y: t.y - 18,
          vx: Math.cos(ang) * speed,
          vy: Math.sin(ang) * speed,
          targetId: target.id,
          damage: dmg,
          splash: t.kind === 'rocket' ? 95 : t.kind === 'frost' ? 78 : 34,
          color: def.color,
          life: 2.2,
        });
      }
    }
  }

  private fireChainLightning(tower: Tower, first: Enemy, dmg: number, maxChains: number) {
    const hitSet = new Set<number>();
    const pts: Array<{ x: number; y: number }> = [{ x: tower.x, y: tower.y - 24 }];
    let cur: Enemy | null = first;
    let curDmg = dmg;

    for (let step = 0; step < maxChains && cur; step++) {
      hitSet.add(cur.id);
      pts.push({ x: cur.x, y: cur.y - 12 });
      this.spawnPixelFx('zap', cur.x, cur.y - 12, 0.7, 1.5);
      const cx = cur.x;
      const cy = cur.y;
      this.damageEnemy(cur, curDmg, tower);
      curDmg = Math.round(curDmg * 0.85);

      let next: Enemy | null = null;
      let bestD = 160;
      for (const e of this.enemies) {
        if (hitSet.has(e.id)) continue;
        const d = Math.hypot(e.x - cx, e.y - cy);
        if (d < bestD) {
          bestD = d;
          next = e;
        }
      }
      cur = next;
    }

    this.arcs.push({ points: pts, life: 0.22, maxLife: 0.22 });
  }

  private updateProjectiles(dt: number) {
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const pr = this.projectiles[i];
      pr.life -= dt;
      if (pr.life <= 0) {
        this.projectiles.splice(i, 1);
        continue;
      }

      const target = this.enemies.find((e) => e.id === pr.targetId);
      if (target) {
        const ang = Math.atan2(target.y - 10 - pr.y, target.x - pr.x);
        const spd = pr.kind === 'rocket' ? 400 : 560;
        pr.vx = Math.cos(ang) * spd;
        pr.vy = Math.sin(ang) * spd;
      }

      pr.x += pr.vx * dt;
      pr.y += pr.vy * dt;

      // Impact check
      let hitTarget: Enemy | null = null;
      if (target && Math.hypot(target.x - pr.x, target.y - 10 - pr.y) < 24) {
        hitTarget = target;
      } else if (!target) {
        hitTarget = this.enemies.find((e) => Math.hypot(e.x - pr.x, e.y - 10 - pr.y) < 24) || null;
      }

      if (hitTarget) {
        this.projectiles.splice(i, 1);
        const tower = this.towers.find((t) => t.id === pr.towerId);
        if (pr.kind === 'rocket') {
          defenseSfx.explode();
          this.spawnPixelFx('explosion', pr.x, pr.y, 1.15, 1.3);
        } else if (pr.kind === 'frost') {
          this.spawnPixelFx('ice', pr.x, pr.y, 0.9, 1.5);
        } else {
          this.spawnPixelFx('pow', pr.x, pr.y, 0.55, 1.5);
        }

        for (let k = this.enemies.length - 1; k >= 0; k--) {
          const e = this.enemies[k];
          if (Math.hypot(e.x - pr.x, e.y - pr.y) <= pr.splash) {
            if (pr.kind === 'frost') e.slowTimer = Math.max(e.slowTimer, 2.6);
            this.damageEnemy(e, pr.damage, tower);
          }
        }
      }
    }
  }

  private damageEnemy(e: Enemy, dmg: number, tower?: Tower) {
    e.hp -= dmg;
    e.hitFlash = 0.1;
    if (e.hp <= 0) {
      const idx = this.enemies.indexOf(e);
      if (idx !== -1) {
        this.enemies.splice(idx, 1);
        this.kills += 1;
        this.gold += e.gold;
        this.goldEarned += e.gold;
        if (tower) tower.kills += 1;
        this.spawnFloatText(e.x, e.y - 24, `+${e.gold}G`, '#fde047');
        if (e.isBoss) {
          defenseSfx.explode();
          this.spawnPixelFx('explosion', e.x, e.y, 1.8, 1.1);
          this.shakeTimer = 0.3;
          this.shakeMag = 10;
        }
      }
    }
  }

  private updateFx(dt: number) {
    for (let i = this.arcs.length - 1; i >= 0; i--) {
      this.arcs[i].life -= dt;
      if (this.arcs[i].life <= 0) this.arcs.splice(i, 1);
    }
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

  private finishMatch(victory: boolean) {
    this.state = 'gameover';
    if (victory) defenseSfx.win();
    this.onGameOver({
      victory,
      endless: this.endless,
      waveReached: this.wave,
      kills: this.kills,
      goldEarned: this.goldEarned,
      livesLeft: this.lives,
    });
  }

  private emitHud() {
    const sel = this.towers.find((t) => t.id === this.selectedTowerId);
    let selectedTower: SelectedTowerInfo | null = null;
    if (sel) {
      const def = TOWER_BY_KIND[sel.kind];
      selectedTower = {
        id: sel.id,
        kind: sel.kind,
        name: def.name,
        charName: sel.char.name,
        level: sel.level,
        damage: def.damage[sel.level - 1],
        range: def.range[sel.level - 1],
        kills: sel.kills,
        upgradeCost: sel.level < 3 ? def.upgradeCosts[sel.level - 1] : null,
        sellValue: Math.round(sel.totalSpent * 0.7),
      };
    }

    this.onHud({
      gold: this.gold,
      lives: this.lives,
      maxLives: START_LIVES,
      wave: this.wave,
      totalWaves: STANDARD_WAVES,
      endless: this.endless,
      kills: this.kills,
      speedMult: this.speedMult,
      wavePrepTimer: Math.max(0, this.wavePrepTimer),
      nukeReady: Math.max(0, 1 - this.nukeCd / 24),
      selectedBuildKind: this.selectedBuildKind,
      selectedTower,
    });
  }

  private showBanner(text: string, duration: number) {
    this.bannerText = text;
    this.bannerTimer = duration;
  }

  private spawnPixelFx(key: string, x: number, y: number, scale = 1, speed = 1) {
    const def = this.assets.fxBank.get(key);
    if (!def) return;
    this.pixelFx.push({ def, x, y, frame: 0, scale, speed });
  }

  private spawnFloatText(x: number, y: number, text: string, color: string) {
    this.floatTexts.push({ x, y, text, color, life: 0.9 });
  }

  // ==================== Rendering ====================

  private render() {
    const ctx = this.ctx;
    const cw = this.canvas.width;
    const ch = this.canvas.height;
    if (!cw || !ch) return;

    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.fillStyle = '#2d5a27';
    ctx.fillRect(0, 0, cw, ch);

    const pad = 0;
    const scale = Math.min((cw - pad * 2) / BOARD_W, (ch - pad * 2) / BOARD_H);
    const sx = this.shakeTimer > 0 ? (Math.random() - 0.5) * this.shakeMag * 2 : 0;
    const sy = this.shakeTimer > 0 ? (Math.random() - 0.5) * this.shakeMag * 2 : 0;
    const ox = (cw - BOARD_W * scale) / 2 + sx * scale;
    const oy = (ch - BOARD_H * scale) / 2 + sy * scale;

    this.boardScale = scale;
    this.boardOx = ox;
    this.boardOy = oy;

    ctx.save();
    ctx.translate(ox, oy);
    ctx.scale(scale, scale);

    this.drawMap(ctx);
    this.drawHoverAndSelection(ctx);
    this.drawTowers(ctx);
    this.drawEnemies(ctx);
    this.drawProjectilesAndArcs(ctx);
    this.drawPixelFx(ctx);
    this.drawFloatTexts(ctx);

    ctx.restore();

    if (this.flashAlpha > 0) {
      ctx.fillStyle = '#fde047';
      ctx.globalAlpha = this.flashAlpha;
      ctx.fillRect(0, 0, cw, ch);
      ctx.globalAlpha = 1;
    }

    if (this.bannerTimer > 0 && this.bannerText) {
      ctx.save();
      ctx.globalAlpha = Math.min(1, this.bannerTimer * 2);
      const fs = Math.round(Math.min(cw, ch) * 0.052);
      ctx.font = `900 ${fs}px "PingFang SC", "Impact", sans-serif`;
      ctx.textAlign = 'center';
      ctx.lineWidth = Math.max(5, fs * 0.16);
      ctx.strokeStyle = '#090d1f';
      ctx.strokeText(this.bannerText, cw / 2, ch * 0.14);
      ctx.fillStyle = '#fde047';
      ctx.fillText(this.bannerText, cw / 2, ch * 0.14);
      ctx.restore();
    }
  }

  private drawMap(ctx: CanvasRenderingContext2D) {
    const tiles = this.assets.tiles;
    const props = this.assets.props;

    for (let r = 0; r < GRID_ROWS; r++) {
      for (let c = 0; c < GRID_COLS; c++) {
        const x = c * TILE_PX;
        const y = r * TILE_PX;
        const isRoad = this.roadGrid[r][c];
        if (tiles) {
          const idx = isRoad ? 5 : this.floorVariant[r][c];
          ctx.drawImage(tiles, idx * 128, 0, 128, 128, x, y, TILE_PX + 0.5, TILE_PX + 0.5);
        } else {
          ctx.fillStyle = isRoad ? '#a16207' : '#3f7d38';
          ctx.fillRect(x, y, TILE_PX, TILE_PX);
        }
        if (!isRoad) {
          ctx.strokeStyle = 'rgba(255,255,255,0.06)';
          ctx.lineWidth = 1;
          ctx.strokeRect(x, y, TILE_PX, TILE_PX);
        }
      }
    }

    // Spawn Portal (start) & Campus Gate (end)
    const start = this.waypointsPx[0];
    ctx.save();
    ctx.fillStyle = 'rgba(168, 85, 247, 0.35)';
    ctx.beginPath();
    ctx.arc(start.x, start.y, 26, 0, Math.PI * 2);
    ctx.fill();
    ctx.font = '26px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('🌀', start.x, start.y + 9);

    const end = this.waypointsPx[this.waypointsPx.length - 1];
    ctx.fillStyle = 'rgba(250, 204, 21, 0.32)';
    ctx.beginPath();
    ctx.arc(end.x, end.y, 28, 0, Math.PI * 2);
    ctx.fill();
    ctx.font = '30px sans-serif';
    ctx.fillText('🏫', end.x, end.y + 10);
    ctx.restore();

    // Decorative corner trees
    if (props) {
      for (const d of this.decors) {
        const col = d.iconIdx % 4;
        const row = Math.floor(d.iconIdx / 4);
        ctx.drawImage(props, col * 192, row * 192, 192, 192, d.c * TILE_PX - 6, d.r * TILE_PX - 12, 76, 76);
      }
    }
  }

  private drawHoverAndSelection(ctx: CanvasRenderingContext2D) {
    // Selected tower range circle
    const sel = this.towers.find((t) => t.id === this.selectedTowerId);
    if (sel) {
      const def = TOWER_BY_KIND[sel.kind];
      const range = def.range[sel.level - 1];
      ctx.save();
      ctx.fillStyle = 'rgba(250, 204, 21, 0.1)';
      ctx.strokeStyle = def.color;
      ctx.lineWidth = 2.5;
      ctx.setLineDash([8, 6]);
      ctx.beginPath();
      ctx.arc(sel.x, sel.y, range, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }

    // Hover build preview
    if (this.hoverCell && !this.towers.some((t) => t.c === this.hoverCell!.c && t.r === this.hoverCell!.r)) {
      const { c, r } = this.hoverCell;
      const can = this.canBuildAt(c, r);
      const def = TOWER_BY_KIND[this.selectedBuildKind];
      const afford = this.gold >= def.cost;
      const x = c * TILE_PX;
      const y = r * TILE_PX;

      ctx.save();
      if (can) {
        ctx.fillStyle = afford ? 'rgba(74, 222, 128, 0.28)' : 'rgba(251, 113, 133, 0.28)';
        ctx.strokeStyle = afford ? '#4ade80' : '#fb7185';
        ctx.lineWidth = 2.5;
        ctx.fillRect(x + 2, y + 2, TILE_PX - 4, TILE_PX - 4);
        ctx.strokeRect(x + 2, y + 2, TILE_PX - 4, TILE_PX - 4);

        ctx.strokeStyle = afford ? 'rgba(74, 222, 128, 0.5)' : 'rgba(251, 113, 133, 0.4)';
        ctx.lineWidth = 2;
        ctx.setLineDash([6, 6]);
        ctx.beginPath();
        ctx.arc(x + TILE_PX / 2, y + TILE_PX / 2, def.range[0], 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.restore();
    }
  }

  private drawTowers(ctx: CanvasRenderingContext2D) {
    for (const t of this.towers) {
      const def = TOWER_BY_KIND[t.kind];
      ctx.save();
      ctx.translate(t.x, t.y);

      // Base pedestal pad
      ctx.fillStyle = 'rgba(15, 23, 42, 0.85)';
      ctx.strokeStyle = t.id === this.selectedTowerId ? '#fde047' : def.color;
      ctx.lineWidth = t.id === this.selectedTowerId ? 3.5 : 2.5;
      ctx.beginPath();
      ctx.ellipse(0, 14, 24, 11, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Classmate body + big head
      ctx.save();
      ctx.scale(t.facing, 1);
      const row = t.attackAnim > 0 ? 2 : 0;
      const frame = Math.floor(performance.now() * 0.008) % 8;
      if (this.assets.heroBody) {
        ctx.drawImage(this.assets.heroBody, frame * 160, row * 160, 160, 160, -28, -42, 56, 56);
      }
      if (t.headImg && t.headImg.complete) {
        const expr = t.attackAnim > 0 ? EXPR.SHOUT : t.level === 3 ? EXPR.COOL : EXPR.SMILE;
        const col = expr % 5;
        const hRow = Math.floor(expr / 5);
        ctx.drawImage(t.headImg, col * 256, hRow * 256, 256, 256, -24, -68, 48, 48);
      }
      ctx.restore();

      // Weapon badge
      if (this.assets.weapons) {
        const wc = def.weaponIdx % 4;
        const wr = Math.floor(def.weaponIdx / 4);
        ctx.drawImage(this.assets.weapons, wc * 160, wr * 160, 160, 160, 8, -26, 28, 28);
      }

      // Level stars
      ctx.font = '11px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('⭐'.repeat(t.level), 0, 26);

      ctx.restore();
    }
  }

  private drawEnemies(ctx: CanvasRenderingContext2D) {
    const sorted = [...this.enemies].sort((a, b) => a.y - b.y);
    for (const e of sorted) {
      const arch = TD_ENEMIES[e.archId] || TD_ENEMIES.slime;
      ctx.save();
      ctx.translate(e.x, e.y);

      // Shadow
      ctx.fillStyle = 'rgba(0,0,0,0.35)';
      ctx.beginPath();
      ctx.ellipse(0, 10, e.drawSize * 0.34, 8, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.save();
      if (e.hitFlash > 0) ctx.filter = 'brightness(2)';
      else if (e.slowTimer > 0) ctx.filter = 'hue-rotate(150deg) saturate(1.4)';

      if (arch.sheet === 'slimeKing' && this.assets.slimeKing) {
        const f = Math.floor(e.animTime * 8) % 8;
        ctx.scale(e.facing, 1);
        ctx.drawImage(this.assets.slimeKing, f * 192, 0, 192, 192, -e.drawSize / 2, -e.drawSize * 0.8, e.drawSize, e.drawSize);
      } else if (arch.sheet === 'slime' && this.assets.slime) {
        const f = Math.floor(e.animTime * 8) % 8;
        ctx.scale(e.facing, 1);
        ctx.drawImage(this.assets.slime, f * 128, 0, 128, 128, -e.drawSize / 2, -e.drawSize * 0.78, e.drawSize, e.drawSize);
      } else if (this.assets.monsters) {
        const wobble = Math.sin(e.animTime * 9) * 0.1;
        ctx.rotate(wobble);
        ctx.scale(e.facing, 1);
        const col = arch.iconIdx % 4;
        const row = Math.floor(arch.iconIdx / 4);
        ctx.drawImage(this.assets.monsters, col * 160, row * 160, 160, 160, -e.drawSize / 2, -e.drawSize * 0.8, e.drawSize, e.drawSize);
      }
      ctx.restore();

      // HP bar
      const bw = e.isBoss ? 68 : 38;
      const by = -e.drawSize * 0.85;
      ctx.fillStyle = 'rgba(15,23,42,0.85)';
      ctx.fillRect(-bw / 2, by, bw, e.isBoss ? 8 : 5);
      ctx.fillStyle = e.isBoss ? '#f43f5e' : e.slowTimer > 0 ? '#38bdf8' : '#4ade80';
      ctx.fillRect(-bw / 2, by, bw * Math.max(0, e.hp / e.maxHp), e.isBoss ? 8 : 5);

      ctx.restore();
    }
  }

  private drawProjectilesAndArcs(ctx: CanvasRenderingContext2D) {
    for (const pr of this.projectiles) {
      ctx.save();
      ctx.fillStyle = pr.color;
      ctx.shadowColor = pr.color;
      ctx.shadowBlur = 12;
      ctx.beginPath();
      ctx.arc(pr.x, pr.y, pr.kind === 'rocket' ? 9 : 7, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#fff';
      ctx.beginPath();
      ctx.arc(pr.x, pr.y, 3.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    for (const arc of this.arcs) {
      ctx.save();
      ctx.globalAlpha = arc.life / arc.maxLife;
      ctx.strokeStyle = '#c084fc';
      ctx.lineWidth = 5;
      ctx.shadowColor = '#a855f7';
      ctx.shadowBlur = 12;
      ctx.beginPath();
      arc.points.forEach((p, idx) => {
        if (idx === 0) ctx.moveTo(p.x, p.y);
        else ctx.lineTo(p.x, p.y);
      });
      ctx.stroke();
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 2;
      ctx.stroke();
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
      ctx.font = '900 16px "PingFang SC", "Impact", sans-serif';
      ctx.textAlign = 'center';
      ctx.lineWidth = 3.5;
      ctx.strokeStyle = '#090d1f';
      ctx.strokeText(t.text, t.x, t.y);
      ctx.fillStyle = t.color;
      ctx.fillText(t.text, t.x, t.y);
      ctx.restore();
    }
  }
}
