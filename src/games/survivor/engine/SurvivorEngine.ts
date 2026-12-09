import {
  BOSS_SPAWN_TIME,
  ENEMY_TYPES,
  PASSIVE_BY_ID,
  PASSIVE_DEFS,
  SHEETS,
  TILE_SIZE,
  WEAPON_BY_ID,
  WEAPON_DEFS,
  WORLD_SIZE,
} from './config.ts';
import type { SurvivorAssets } from './assets.ts';
import { survivorSfx } from './audio.ts';
import type { CharacterConfig } from '../../../types.ts';

export interface UpgradeChoice {
  kind: 'weapon' | 'passive' | 'heal' | 'endless_might' | 'endless_haste';
  id: string;
  name: string;
  desc: string;
  iconSheet: 'weapons' | 'rpgIcons';
  iconIdx: number;
  color: string;
  nextLevel: number;
  isNew: boolean;
}

export interface HudSnapshot {
  hp: number;
  maxHp: number;
  shield: number;
  xp: number;
  xpNeed: number;
  level: number;
  elapsed: number;
  kills: number;
  dashReady: number; // 0..1
  autoAim: boolean;
  endless: boolean;
  bossesKilled: number;
  weapons: { id: string; level: number }[];
  passives: { id: string; level: number }[];
  boss: { name: string; hp: number; maxHp: number } | null;
}

export interface SurvivorResult {
  victory: boolean;
  endless: boolean;
  bossesKilled: number;
  elapsed: number;
  kills: number;
  level: number;
  char: CharacterConfig;
}

interface Enemy {
  id: number;
  type: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
  hp: number;
  maxHp: number;
  speed: number;
  damage: number;
  radius: number;
  drawSize: number;
  xp: number;
  facing: number;
  animTime: number;
  hitFlash: number;
  elite: boolean;
  isBoss: boolean;
  ranged?: boolean;
  shootCd: number;
  bossState?: 'walk' | 'jump' | 'slam' | 'summon';
  bossTimer?: number;
  bossTargetX?: number;
  bossTargetY?: number;
}

interface Projectile {
  kind: 'bball' | 'laser' | 'boomerang' | 'rocket' | 'drone_shot' | 'enemy_bullet' | 'flask';
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  damage: number;
  pierce: number;
  life: number;
  maxLife: number;
  rot: number;
  color: string;
  hitIds: Set<number>;
  returning?: boolean;
  targetId?: number;
  areaScale?: number;
}

interface HazardZone {
  kind: 'poison' | 'slash' | 'guitar' | 'lightning' | 'boss_ring';
  x: number;
  y: number;
  radius: number;
  damage: number;
  life: number;
  maxLife: number;
  tickTimer: number;
  angle?: number;
  hitIds?: Set<number>;
}

interface Pickup {
  kind: 'xp' | 'heart' | 'magnet' | 'nuke' | 'chest';
  x: number;
  y: number;
  value: number;
  iconIdx: number;
  magnetized: boolean;
  age: number;
}

interface Crate {
  x: number;
  y: number;
  hp: number;
  iconIdx: number; // 8 = crate, 9 = barrel in props.webp
  hitFlash: number;
}

interface Decor {
  x: number;
  y: number;
  iconIdx: number;
  size: number;
}

interface DamageNum {
  x: number;
  y: number;
  vy: number;
  text: string;
  color: string;
  crit: boolean;
  life: number;
}

interface PixelFxInst {
  def: any;
  x: number;
  y: number;
  scale: number;
  speed: number;
  frame: number;
}

const MAX_WEAPONS = 6;
const MAX_PASSIVES = 6;

export class SurvivorEngine {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private assets: SurvivorAssets;
  private onHud: (snap: HudSnapshot) => void;
  private onLevelUp: (choices: UpgradeChoice[]) => void;
  private onGameOver: (res: SurvivorResult) => void;

  private keys = new Set<string>();
  private mouseX = 0;
  private mouseY = 0;
  private rafId: number | null = null;
  private lastTime = 0;
  private hudTimer = 0;

  public state: 'idle' | 'playing' | 'paused' | 'levelup' | 'gameover' = 'idle';
  public autoAim = true;

  // Player state
  private char!: CharacterConfig;
  private headImg: HTMLImageElement | undefined;
  private px = WORLD_SIZE / 2;
  private py = WORLD_SIZE / 2;
  private pFacing = 1;
  private pAnim = 0;
  private pAttackAnim = 0;
  private hp = 100;
  private maxHp = 100;
  private shield = 0;
  private shieldRegenTimer = 0;
  private invulnTimer = 0;
  private dashTimer = 0;
  private dashCd = 0;
  private dashVx = 0;
  private dashVy = 0;
  private expr = 0;
  private exprTimer = 0;

  // Progression
  private level = 1;
  private xp = 0;
  private xpNeed = 24;
  private elapsed = 0;
  private kills = 0;
  private weapons = new Map<string, number>();
  private passives = new Map<string, number>();
  private weaponCds = new Map<string, number>();
  private orbitAngle = 0;
  private droneAngle = 0;
  private droneShootCd = 0;

  // World entities
  private nextEnemyId = 1;
  private enemies: Enemy[] = [];
  private projectiles: Projectile[] = [];
  private zones: HazardZone[] = [];
  private pickups: Pickup[] = [];
  private crates: Crate[] = [];
  private decors: Decor[] = [];
  private dmgNums: DamageNum[] = [];
  private pixelFx: PixelFxInst[] = [];
  private tileGrid: Uint8Array;
  private spawnTimer = 0;
  private eliteTimer = 55;
  private bossSpawned = false;
  private boss: Enemy | null = null;
  private endless = false;
  private nextBossTime = BOSS_SPAWN_TIME;
  private bossTier = 0;
  private bossesKilled = 0;
  private endlessMightBonus = 0;
  private endlessHasteBonus = 0;

  // Camera & feel
  private camX = WORLD_SIZE / 2;
  private camY = WORLD_SIZE / 2;
  private shakeTime = 0;
  private shakeMag = 0;
  private flashAlpha = 0;
  private flashColor = '#ffffff';
  private bannerText = '';
  private bannerTimer = 0;

  // Bound listeners for clean destroy()
  private onKeyDown: (e: KeyboardEvent) => void;
  private onKeyUp: (e: KeyboardEvent) => void;
  private onBlur: () => void;
  private onMouseMove: (e: MouseEvent) => void;

  constructor(
    canvas: HTMLCanvasElement,
    assets: SurvivorAssets,
    callbacks: {
      onHud: (snap: HudSnapshot) => void;
      onLevelUp: (choices: UpgradeChoice[]) => void;
      onGameOver: (res: SurvivorResult) => void;
    }
  ) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d')!;
    this.assets = assets;
    this.onHud = callbacks.onHud;
    this.onLevelUp = callbacks.onLevelUp;
    this.onGameOver = callbacks.onGameOver;

    // Pre-generate tile variation map
    const tilesPerSide = Math.ceil(WORLD_SIZE / TILE_SIZE);
    this.tileGrid = new Uint8Array(tilesPerSide * tilesPerSide);
    for (let i = 0; i < this.tileGrid.length; i++) {
      const r = Math.random();
      this.tileGrid[i] = r < 0.52 ? 0 : r < 0.72 ? 1 : r < 0.84 ? 2 : r < 0.94 ? 3 : 4;
    }

    this.onKeyDown = (e) => {
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) {
        e.preventDefault();
      }
      this.keys.add(e.code);
      if ((e.code === 'Space' || e.code === 'ShiftLeft') && this.state === 'playing') {
        this.tryDash();
      }
    };
    this.onKeyUp = (e) => this.keys.delete(e.code);
    this.onBlur = () => this.keys.clear();
    this.onMouseMove = (e) => {
      const rect = this.canvas.getBoundingClientRect();
      this.mouseX = e.clientX - rect.left;
      this.mouseY = e.clientY - rect.top;
    };

    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('blur', this.onBlur);
    canvas.addEventListener('mousemove', this.onMouseMove);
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

  toggleAutoAim(): boolean {
    this.autoAim = !this.autoAim;
    this.emitHud();
    return this.autoAim;
  }

  start(char: CharacterConfig, startWeaponId = 'fire_bball', endless = false) {
    this.char = char;
    this.headImg = this.assets.heads.get(char.id);
    this.endless = endless;
    this.nextBossTime = endless ? 120 : BOSS_SPAWN_TIME;
    this.bossTier = 0;
    this.bossesKilled = 0;
    this.endlessMightBonus = 0;
    this.endlessHasteBonus = 0;
    this.px = WORLD_SIZE / 2;
    this.py = WORLD_SIZE / 2;
    this.camX = this.px;
    this.camY = this.py;
    this.pFacing = 1;
    this.pAnim = 0;
    this.pAttackAnim = 0;

    this.maxHp = 110;
    this.hp = this.maxHp;
    this.shield = 0;
    this.invulnTimer = 0;
    this.dashTimer = 0;
    this.dashCd = 0;
    this.expr = 0;
    this.exprTimer = 0;

    this.level = 1;
    this.xp = 0;
    this.xpNeed = 24;
    this.elapsed = 0;
    this.kills = 0;
    this.weapons.clear();
    this.passives.clear();
    this.weaponCds.clear();
    this.weapons.set(startWeaponId, 1);

    this.enemies = [];
    this.projectiles = [];
    this.zones = [];
    this.pickups = [];
    this.dmgNums = [];
    this.pixelFx = [];
    this.spawnTimer = 0.4;
    this.eliteTimer = 50;
    this.bossSpawned = false;
    this.boss = null;
    this.shakeTime = 0;
    this.flashAlpha = 0;
    this.showBanner(
      endless ? '♾️ 无尽模式开启！每2分钟降临更强Boss！' : '⚔️ 生存开始！割草清屏！',
      2.0
    );

    this.populateForest();
    this.state = 'playing';
    this.emitHud();

    this.lastTime = performance.now();
    if (!this.rafId) {
      this.rafId = requestAnimationFrame((t) => this.loop(t));
    }
  }

  private populateForest() {
    this.decors = [];
    this.crates = [];
    const decorIcons = [0, 1, 2, 3, 4, 5, 6, 7, 12, 13, 14, 15];
    for (let i = 0; i < 95; i++) {
      const x = 140 + Math.random() * (WORLD_SIZE - 280);
      const y = 140 + Math.random() * (WORLD_SIZE - 280);
      if (Math.hypot(x - WORLD_SIZE / 2, y - WORLD_SIZE / 2) < 260) continue;
      const iconIdx = decorIcons[Math.floor(Math.random() * decorIcons.length)];
      const isTree = iconIdx <= 2;
      this.decors.push({ x, y, iconIdx, size: isTree ? 132 : iconIdx === 15 ? 120 : 76 });
    }
    for (let i = 0; i < 32; i++) {
      this.spawnCrate();
    }
  }

  private spawnCrate() {
    const x = 180 + Math.random() * (WORLD_SIZE - 360);
    const y = 180 + Math.random() * (WORLD_SIZE - 360);
    if (Math.hypot(x - this.px, y - this.py) < 240) return;
    this.crates.push({
      x,
      y,
      hp: 30,
      iconIdx: Math.random() < 0.55 ? 8 : 9,
      hitFlash: 0,
    });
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

  continueEndless() {
    if (this.state !== 'gameover') return;
    this.endless = true;
    this.bossesKilled = Math.max(1, this.bossesKilled);
    this.bossTier = Math.max(1, this.bossTier);
    this.nextBossTime = this.elapsed + 120;
    this.hp = Math.min(this.maxHp, this.hp + Math.round(this.maxHp * 0.5));
    this.invulnTimer = 2.0;
    this.showBanner('♾️ 进入无尽模式！波次与Boss持续进化！', 2.4);
    this.state = 'playing';
    this.emitHud();
    this.lastTime = performance.now();
  }

  applyUpgrade(choice: UpgradeChoice) {
    if (choice.kind === 'weapon') {
      this.weapons.set(choice.id, choice.nextLevel);
    } else if (choice.kind === 'passive') {
      this.passives.set(choice.id, choice.nextLevel);
      if (choice.id === 'maxhp') {
        this.maxHp += 25;
        this.hp = Math.min(this.maxHp, this.hp + Math.round(this.maxHp * 0.3));
      } else if (choice.id === 'shield') {
        this.shield = Math.min(40 + choice.nextLevel * 15, this.shield + 25);
      }
    } else if (choice.kind === 'heal') {
      this.maxHp += 15;
      this.hp = Math.min(this.maxHp, this.hp + Math.round(this.maxHp * 0.45));
    } else if (choice.kind === 'endless_might') {
      this.endlessMightBonus += 0.1;
    } else if (choice.kind === 'endless_haste') {
      this.endlessHasteBonus += 0.06;
    }

    this.setExpr(1, 1.5);
    this.spawnPixelFx('pickup', this.px, this.py - 30, 1.8, 1.3);
    this.state = 'playing';
    this.lastTime = performance.now();
    this.emitHud();
  }

  destroy() {
    if (this.rafId) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('blur', this.onBlur);
    this.canvas.removeEventListener('mousemove', this.onMouseMove);
    this.state = 'idle';
  }

  private setExpr(idx: number, duration: number) {
    this.expr = idx;
    this.exprTimer = duration;
  }

  private showBanner(text: string, duration = 1.6) {
    this.bannerText = text;
    this.bannerTimer = duration;
  }

  private shake(mag: number, time = 0.2) {
    this.shakeMag = Math.max(this.shakeMag, mag);
    this.shakeTime = Math.max(this.shakeTime, time);
  }

  private spawnPixelFx(key: string, x: number, y: number, scale = 1.3, speed = 1.2) {
    const def = this.assets.fxBank?.get(key);
    if (!def) return;
    this.pixelFx.push({ def, x, y, scale, speed, frame: 0 });
  }

  private getStat(id: string): number {
    return this.passives.get(id) || 0;
  }

  private getMightMult(): number {
    return 1 + this.getStat('might') * 0.18 + this.endlessMightBonus;
  }

  private getCdMult(): number {
    return Math.max(0.28, Math.pow(0.88, this.getStat('haste')) * Math.pow(0.94, this.endlessHasteBonus / 0.06));
  }

  private getAreaMult(): number {
    return 1 + this.getStat('area') * 0.16;
  }

  private getMoveSpeed(): number {
    return 265 * (1 + this.getStat('speed') * 0.14);
  }

  private getPickupRange(): number {
    return 125 * (1 + this.getStat('magnet') * 0.35);
  }

  private tryDash() {
    if (this.dashCd > 0 || this.dashTimer > 0) return;
    const { mx, my } = this.getMoveVector();
    const dx = mx !== 0 || my !== 0 ? mx : this.pFacing;
    const dy = mx !== 0 || my !== 0 ? my : 0;
    const len = Math.hypot(dx, dy) || 1;
    this.dashVx = (dx / len) * 760;
    this.dashVy = (dy / len) * 760;
    this.dashTimer = 0.18;
    this.dashCd = 1.8;
    this.invulnTimer = Math.max(this.invulnTimer, 0.28);
    survivorSfx.dash();
  }

  private getMoveVector() {
    const mx =
      (this.keys.has('KeyD') || this.keys.has('ArrowRight') ? 1 : 0) -
      (this.keys.has('KeyA') || this.keys.has('ArrowLeft') ? 1 : 0);
    const my =
      (this.keys.has('KeyS') || this.keys.has('ArrowDown') ? 1 : 0) -
      (this.keys.has('KeyW') || this.keys.has('ArrowUp') ? 1 : 0);
    return { mx, my };
  }

  private getAimAngle(): number {
    if (!this.autoAim) {
      const rect = this.canvas.getBoundingClientRect();
      const worldMouseX = this.camX - rect.width / 2 + this.mouseX;
      const worldMouseY = this.camY - rect.height / 2 + this.mouseY;
      return Math.atan2(worldMouseY - this.py, worldMouseX - this.px);
    }
    const target = this.findNearestEnemy(this.px, this.py, 720);
    if (target) {
      return Math.atan2(target.y - this.py, target.x - this.px);
    }
    return this.pFacing >= 0 ? 0 : Math.PI;
  }

  private findNearestEnemy(x: number, y: number, maxDist: number): Enemy | null {
    let best: Enemy | null = null;
    let bestD2 = maxDist * maxDist;
    for (const e of this.enemies) {
      const d2 = (e.x - x) ** 2 + (e.y - y) ** 2;
      if (d2 < bestD2) {
        bestD2 = d2;
        best = e;
      }
    }
    return best;
  }

  private loop(now: number) {
    this.rafId = requestAnimationFrame((t) => this.loop(t));
    const dt = Math.min(0.05, (now - this.lastTime) / 1000);
    this.lastTime = now;

    if (this.state === 'playing') {
      this.update(dt);
    }
    this.render();
  }

  private update(dt: number) {
    this.elapsed += dt;
    if (this.invulnTimer > 0) this.invulnTimer -= dt;
    if (this.dashCd > 0) this.dashCd = Math.max(0, this.dashCd - dt);
    if (this.pAttackAnim > 0) this.pAttackAnim = Math.max(0, this.pAttackAnim - dt);
    if (this.exprTimer > 0) {
      this.exprTimer -= dt;
      if (this.exprTimer <= 0) this.expr = this.kills > 80 ? 4 : 0;
    }
    if (this.shakeTime > 0) this.shakeTime = Math.max(0, this.shakeTime - dt);
    if (this.flashAlpha > 0) this.flashAlpha = Math.max(0, this.flashAlpha - dt * 2.2);
    if (this.bannerTimer > 0) this.bannerTimer = Math.max(0, this.bannerTimer - dt);

    // Shield periodic regeneration if passive owned
    const shieldLv = this.getStat('shield');
    if (shieldLv > 0) {
      this.shieldRegenTimer += dt;
      if (this.shieldRegenTimer >= 8) {
        this.shieldRegenTimer = 0;
        const maxShield = 25 + shieldLv * 15;
        this.shield = Math.min(maxShield, this.shield + 15);
      }
    }

    // Player movement
    if (this.dashTimer > 0) {
      this.dashTimer -= dt;
      this.px += this.dashVx * dt;
      this.py += this.dashVy * dt;
      this.pAnim += dt * 16;
    } else {
      const { mx, my } = this.getMoveVector();
      const len = Math.hypot(mx, my);
      if (len > 0) {
        const spd = this.getMoveSpeed();
        this.px += (mx / len) * spd * dt;
        this.py += (my / len) * spd * dt;
        if (mx !== 0) this.pFacing = mx > 0 ? 1 : -1;
        this.pAnim += dt * 11;
      } else {
        this.pAnim += dt * 4;
      }
    }

    this.px = Math.max(80, Math.min(WORLD_SIZE - 80, this.px));
    this.py = Math.max(80, Math.min(WORLD_SIZE - 80, this.py));

    // Smooth camera follow
    this.camX += (this.px - this.camX) * Math.min(1, 9 * dt);
    this.camY += (this.py - this.camY) * Math.min(1, 9 * dt);

    // Wave Director & Boss Spawning
    this.updateSpawner(dt);

    // Weapons firing & orbiting
    this.updateWeapons(dt);

    // Projectiles, Zones, Enemies, Pickups
    this.updateProjectiles(dt);
    this.updateZones(dt);
    this.updateEnemies(dt);
    this.updatePickups(dt);

    // Update Damage Numbers & Pixel FX
    for (let i = this.dmgNums.length - 1; i >= 0; i--) {
      const d = this.dmgNums[i];
      d.life -= dt;
      d.y += d.vy * dt;
      d.vy *= 0.93;
      if (d.life <= 0) this.dmgNums.splice(i, 1);
    }
    for (let i = this.pixelFx.length - 1; i >= 0; i--) {
      const fx = this.pixelFx[i];
      fx.frame += dt * fx.def.fps * fx.speed;
      if (fx.frame >= fx.def.count) this.pixelFx.splice(i, 1);
    }

    // Periodic HUD sync (10Hz)
    this.hudTimer += dt;
    if (this.hudTimer >= 0.1) {
      this.hudTimer = 0;
      this.emitHud();
    }
  }

  private updateSpawner(dt: number) {
    // Boss spawning: once at 4:00 in standard mode, or every 2:00 with escalating tier in endless mode
    if (this.endless) {
      if (!this.boss && this.elapsed >= this.nextBossTime) {
        this.nextBossTime = this.elapsed + 120;
        this.spawnBoss();
      }
    } else if (!this.bossSpawned && this.elapsed >= BOSS_SPAWN_TIME) {
      this.bossSpawned = true;
      this.spawnBoss();
    }

    // Elite monster every ~48s (faster in late endless)
    this.eliteTimer -= dt;
    if (this.eliteTimer <= 0) {
      this.eliteTimer = this.endless ? Math.max(24, 46 - Math.floor(this.elapsed / 90) * 4) : 48;
      this.spawnEnemy(this.pickWaveEnemyType(), true);
      this.showBanner('⚠️ 精英怪来袭！击杀掉宝箱！', 1.8);
    }

    // Regular swarm density scales smoothly with elapsed time
    this.spawnTimer -= dt;
    const maxCap = this.endless ? 210 : 160;
    const cap = Math.min(maxCap, 26 + Math.floor(this.elapsed * 0.55));
    if (this.spawnTimer <= 0 && this.enemies.length < cap) {
      const batch = Math.min(10, 1 + Math.floor(this.elapsed / 55));
      for (let i = 0; i < batch; i++) {
        this.spawnEnemy(this.pickWaveEnemyType(), false);
      }
      this.spawnTimer = Math.max(this.endless ? 0.18 : 0.26, 1.05 - this.elapsed * 0.0028);
    }

    // Replenish crates occasionally
    if (this.crates.length < 24 && Math.random() < dt * 0.25) {
      this.spawnCrate();
    }
  }

  private pickWaveEnemyType(): string {
    const t = this.elapsed;
    let pool: string[];
    if (t < 45) {
      pool = ['slime', 'slime', 'bat', 'mushroom'];
    } else if (t < 105) {
      pool = ['slime', 'exam', 'exam', 'book', 'book', 'bat'];
    } else if (t < 170) {
      pool = ['exam', 'book', 'virus', 'ghost', 'plant', 'mushroom'];
    } else {
      pool = ['exam', 'robot', 'skeleton', 'turret', 'virus', 'golem', 'ghost'];
    }
    return pool[Math.floor(Math.random() * pool.length)];
  }

  private spawnEnemy(typeId: string, elite: boolean) {
    const arch = ENEMY_TYPES[typeId] || ENEMY_TYPES.slime;
    const angle = Math.random() * Math.PI * 2;
    const dist = 540 + Math.random() * 220;
    const x = Math.max(60, Math.min(WORLD_SIZE - 60, this.px + Math.cos(angle) * dist));
    const y = Math.max(60, Math.min(WORLD_SIZE - 60, this.py + Math.sin(angle) * dist));

    const timeScale = 1 + this.elapsed / 140;
    const hp = Math.round(arch.hp * timeScale * (elite ? 5.5 : 1));
    this.enemies.push({
      id: this.nextEnemyId++,
      type: arch.id,
      x,
      y,
      vx: 0,
      vy: 0,
      hp,
      maxHp: hp,
      speed: arch.speed * (elite ? 1.08 : 1),
      damage: Math.round(arch.damage * (elite ? 1.45 : 1)),
      radius: arch.radius * (elite ? 1.35 : 1),
      drawSize: arch.drawSize * (elite ? 1.4 : 1),
      xp: arch.xp * (elite ? 5 : 1),
      facing: 1,
      animTime: Math.random() * 10,
      hitFlash: 0,
      elite,
      isBoss: false,
      ranged: arch.ranged,
      shootCd: 2 + Math.random() * 2,
    });
  }

  private spawnBoss() {
    this.bossTier += 1;
    const tier = this.bossTier;
    const angle = Math.random() * Math.PI * 2;
    const x = Math.max(200, Math.min(WORLD_SIZE - 200, this.px + Math.cos(angle) * 460));
    const y = Math.max(200, Math.min(WORLD_SIZE - 200, this.py + Math.sin(angle) * 460));
    const bossHp = this.endless ? Math.round(2800 * Math.pow(1.48, tier - 1)) : 3200;
    const boss: Enemy = {
      id: this.nextEnemyId++,
      type: 'slime_king',
      x,
      y,
      vx: 0,
      vy: 0,
      hp: bossHp,
      maxHp: bossHp,
      speed: Math.min(175, 102 + (tier - 1) * 8),
      damage: Math.round(28 * (1 + (tier - 1) * 0.2)),
      radius: 58,
      drawSize: 175,
      xp: 220 * tier,
      facing: 1,
      animTime: 0,
      hitFlash: 0,
      elite: true,
      isBoss: true,
      shootCd: 3,
      bossState: 'walk',
      bossTimer: 3.2,
    };
    this.enemies.push(boss);
    this.boss = boss;
    survivorSfx.bossSpawn();
    this.shake(14, 0.4);
    this.showBanner(
      this.endless
        ? `👑 史莱姆王 Mk.${tier} 降临！击杀掉超级宝箱！`
        : '👑 史莱姆王 Boss 降临！击败它通关！',
      2.8
    );
    this.emitHud();
  }

  private updateWeapons(dt: number) {
    const cdMult = this.getCdMult();
    const might = this.getMightMult();
    const area = this.getAreaMult();

    // Orbiting Magic Books (continuous collision)
    const bookLv = this.weapons.get('magic_book') || 0;
    if (bookLv > 0) {
      this.orbitAngle += dt * (2.8 + bookLv * 0.35);
      const count = 1 + bookLv;
      const orbitR = (92 + bookLv * 12) * area;
      const dmg = Math.round((16 + bookLv * 7) * might);
      for (let i = 0; i < count; i++) {
        const ang = this.orbitAngle + (i * Math.PI * 2) / count;
        const bx = this.px + Math.cos(ang) * orbitR;
        const by = this.py + Math.sin(ang) * orbitR;
        for (const e of this.enemies) {
          if (Math.hypot(e.x - bx, e.y - by) < e.radius + 24 && e.hitFlash <= 0.02) {
            this.damageEnemy(e, dmg, bx, by, 180);
          }
        }
      }
    }

    // Orbiting Auto-Drone
    const droneLv = this.weapons.get('drone') || 0;
    if (droneLv > 0) {
      this.droneAngle += dt * 1.9;
      this.droneShootCd -= dt;
      if (this.droneShootCd <= 0) {
        this.droneShootCd = Math.max(0.22, (0.68 - droneLv * 0.09) * cdMult);
        const drones = droneLv >= 4 ? 2 : 1;
        for (let d = 0; d < drones; d++) {
          const ang = this.droneAngle + d * Math.PI;
          const dx = this.px + Math.cos(ang) * 76;
          const dy = this.py - 32 + Math.sin(ang) * 52;
          const target = this.findNearestEnemy(dx, dy, 520);
          if (target) {
            const shotAng = Math.atan2(target.y - dy, target.x - dx);
            this.projectiles.push({
              kind: 'drone_shot',
              x: dx,
              y: dy,
              vx: Math.cos(shotAng) * 680,
              vy: Math.sin(shotAng) * 680,
              radius: 10,
              damage: Math.round((14 + droneLv * 6) * might),
              pierce: 1,
              life: 1.1,
              maxLife: 1.1,
              rot: shotAng,
              color: '#22d3ee',
              hitIds: new Set(),
            });
          }
        }
      }
    }

    // Cooldown-based weapons
    for (const [id, lv] of this.weapons.entries()) {
      if (id === 'magic_book' || id === 'drone') continue;
      const cd = (this.weaponCds.get(id) ?? 0) - dt;
      if (cd > 0) {
        this.weaponCds.set(id, cd);
        continue;
      }

      const aim = this.getAimAngle();
      this.pAttackAnim = 0.22;

      if (id === 'fire_bball') {
        this.weaponCds.set(id, Math.max(0.38, (1.05 - lv * 0.1) * cdMult));
        const count = lv >= 4 ? 3 : lv >= 2 ? 2 : 1;
        survivorSfx.shoot();
        for (let i = 0; i < count; i++) {
          const spread = (i - (count - 1) / 2) * 0.22;
          const a = aim + spread;
          this.projectiles.push({
            kind: 'bball',
            x: this.px,
            y: this.py - 16,
            vx: Math.cos(a) * 520,
            vy: Math.sin(a) * 520,
            radius: 20 * area,
            damage: Math.round((24 + lv * 10) * might),
            pierce: 1 + lv,
            life: 1.6,
            maxLife: 1.6,
            rot: 0,
            color: '#fb923c',
            hitIds: new Set(),
          });
        }
      } else if (id === 'laser_gun') {
        this.weaponCds.set(id, Math.max(0.18, (0.48 - lv * 0.06) * cdMult));
        const count = lv >= 5 ? 3 : lv >= 3 ? 2 : 1;
        survivorSfx.shoot();
        for (let i = 0; i < count; i++) {
          const a = aim + (i - (count - 1) / 2) * 0.12;
          this.projectiles.push({
            kind: 'laser',
            x: this.px + Math.cos(a) * 24,
            y: this.py - 14 + Math.sin(a) * 24,
            vx: Math.cos(a) * 860,
            vy: Math.sin(a) * 860,
            radius: 12,
            damage: Math.round((16 + lv * 7) * might),
            pierce: lv >= 4 ? 2 : 1,
            life: 0.9,
            maxLife: 0.9,
            rot: a,
            color: '#38bdf8',
            hitIds: new Set(),
          });
        }
      } else if (id === 'katana') {
        this.weaponCds.set(id, Math.max(0.45, (1.1 - lv * 0.1) * cdMult));
        const r = (108 + lv * 18) * area;
        const dmg = Math.round((34 + lv * 14) * might);
        const dirs = lv >= 3 ? [aim, aim + Math.PI] : [aim];
        survivorSfx.dash();
        for (const a of dirs) {
          const sx = this.px + Math.cos(a) * (r * 0.55);
          const sy = this.py - 12 + Math.sin(a) * (r * 0.55);
          this.zones.push({
            kind: 'slash',
            x: sx,
            y: sy,
            radius: r * 0.68,
            damage: dmg,
            life: 0.22,
            maxLife: 0.22,
            tickTimer: 0,
            angle: a,
            hitIds: new Set(),
          });
        }
      } else if (id === 'boomerang') {
        this.weaponCds.set(id, Math.max(0.6, (1.35 - lv * 0.12) * cdMult));
        const count = Math.min(4, 1 + Math.floor(lv / 2));
        for (let i = 0; i < count; i++) {
          const a = aim + (i - (count - 1) / 2) * 0.32;
          this.projectiles.push({
            kind: 'boomerang',
            x: this.px,
            y: this.py - 16,
            vx: Math.cos(a) * 560,
            vy: Math.sin(a) * 560,
            radius: 22 * area,
            damage: Math.round((22 + lv * 9) * might),
            pierce: 99,
            life: 1.8,
            maxLife: 1.8,
            rot: 0,
            color: '#60a5fa',
            hitIds: new Set(),
            returning: false,
          });
        }
      } else if (id === 'poison_flask') {
        this.weaponCds.set(id, Math.max(1.1, (2.4 - lv * 0.2) * cdMult));
        const target = this.findNearestEnemy(this.px, this.py, 440);
        const ang = target ? Math.atan2(target.y - this.py, target.x - this.px) : aim;
        const dist = target ? Math.min(340, Math.hypot(target.x - this.px, target.y - this.py)) : 220;
        const travel = 0.42;
        this.projectiles.push({
          kind: 'flask',
          x: this.px,
          y: this.py - 20,
          vx: (Math.cos(ang) * dist) / travel,
          vy: (Math.sin(ang) * dist) / travel,
          radius: 16,
          damage: Math.round((13 + lv * 6) * might),
          pierce: 1,
          life: travel,
          maxLife: travel,
          rot: 0,
          color: '#a3e635',
          hitIds: new Set(),
          areaScale: (78 + lv * 14) * area,
        });
      } else if (id === 'lightning_staff') {
        this.weaponCds.set(id, Math.max(0.75, (1.85 - lv * 0.16) * cdMult));
        const strikes = 1 + lv;
        const dmg = Math.round((42 + lv * 16) * might);
        const rad = (74 + lv * 8) * area;
        for (let i = 0; i < strikes; i++) {
          const cand =
            this.enemies.length > 0
              ? this.enemies[Math.floor(Math.random() * this.enemies.length)]
              : null;
          if (!cand || Math.hypot(cand.x - this.px, cand.y - this.py) > 620) continue;
          this.spawnPixelFx('zap', cand.x, cand.y - 24, 1.35 * area, 1.35);
          this.zones.push({
            kind: 'lightning',
            x: cand.x,
            y: cand.y,
            radius: rad,
            damage: dmg,
            life: 0.24,
            maxLife: 0.24,
            tickTimer: 0,
            hitIds: new Set(),
          });
        }
      } else if (id === 'rockets') {
        this.weaponCds.set(id, Math.max(0.75, (1.8 - lv * 0.15) * cdMult));
        const count = 1 + Math.floor(lv / 2);
        for (let i = 0; i < count; i++) {
          const target = this.findNearestEnemy(this.px, this.py, 680);
          const a = target
            ? Math.atan2(target.y - this.py, target.x - this.px) + (Math.random() - 0.5) * 0.4
            : aim;
          this.projectiles.push({
            kind: 'rocket',
            x: this.px,
            y: this.py - 16,
            vx: Math.cos(a) * 440,
            vy: Math.sin(a) * 440,
            radius: 18,
            damage: Math.round((38 + lv * 15) * might),
            pierce: 1,
            life: 2.2,
            maxLife: 2.2,
            rot: a,
            color: '#f43f5e',
            hitIds: new Set(),
            targetId: target?.id,
            areaScale: (86 + lv * 12) * area,
          });
        }
      } else if (id === 'guitar') {
        this.weaponCds.set(id, Math.max(1.0, (2.3 - lv * 0.2) * cdMult));
        const rad = (145 + lv * 22) * area;
        const dmg = Math.round((26 + lv * 11) * might);
        survivorSfx.hit(true);
        this.zones.push({
          kind: 'guitar',
          x: this.px,
          y: this.py,
          radius: rad,
          damage: dmg,
          life: 0.35,
          maxLife: 0.35,
          tickTimer: 0,
          hitIds: new Set(),
        });
      }
    }
  }

  private updateProjectiles(dt: number) {
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const pr = this.projectiles[i];
      pr.life -= dt;

      if (pr.kind === 'boomerang') {
        pr.rot += dt * 16;
        if (!pr.returning && pr.life < pr.maxLife * 0.58) {
          pr.returning = true;
          pr.hitIds.clear(); // can hit again on return!
        }
        if (pr.returning) {
          const dx = this.px - pr.x;
          const dy = this.py - pr.y;
          const d = Math.hypot(dx, dy) || 1;
          pr.vx += (dx / d) * 1450 * dt;
          pr.vy += (dy / d) * 1450 * dt;
          if (d < 36) pr.life = 0;
        }
      } else if (pr.kind === 'rocket') {
        const target =
          this.enemies.find((e) => e.id === pr.targetId) || this.findNearestEnemy(pr.x, pr.y, 420);
        if (target) {
          const desired = Math.atan2(target.y - pr.y, target.x - pr.x);
          const spd = 500;
          pr.vx += (Math.cos(desired) * spd - pr.vx) * Math.min(1, 6 * dt);
          pr.vy += (Math.sin(desired) * spd - pr.vy) * Math.min(1, 6 * dt);
          pr.rot = Math.atan2(pr.vy, pr.vx);
        }
      } else if (pr.kind === 'bball') {
        pr.rot += dt * 12;
      } else if (pr.kind === 'flask') {
        pr.rot += dt * 10;
      }

      pr.x += pr.vx * dt;
      pr.y += pr.vy * dt;

      if (pr.life <= 0) {
        if (pr.kind === 'flask') {
          this.zones.push({
            kind: 'poison',
            x: pr.x,
            y: pr.y,
            radius: pr.areaScale || 90,
            damage: pr.damage,
            life: 3.4,
            maxLife: 3.4,
            tickTimer: 0,
          });
        }
        this.projectiles.splice(i, 1);
        continue;
      }

      // Enemy bullet vs Player
      if (pr.kind === 'enemy_bullet') {
        if (Math.hypot(pr.x - this.px, pr.y - this.py) < pr.radius + 20) {
          this.damagePlayer(pr.damage);
          this.projectiles.splice(i, 1);
        }
        continue;
      }

      if (pr.kind === 'flask') continue;

      // Player projectile vs Crates
      for (let c = this.crates.length - 1; c >= 0; c--) {
        const cr = this.crates[c];
        if (Math.hypot(cr.x - pr.x, cr.y - pr.y) < 34 + pr.radius) {
          this.damageCrate(c, pr.damage);
          pr.pierce -= 1;
          break;
        }
      }

      // Player projectile vs Enemies
      for (const e of this.enemies) {
        if (pr.hitIds.has(e.id)) continue;
        if (Math.hypot(e.x - pr.x, e.y - pr.y) < e.radius + pr.radius) {
          pr.hitIds.add(e.id);
          if (pr.kind === 'rocket') {
            this.spawnPixelFx('explosion', pr.x, pr.y, 1.15, 1.5);
            const blastR = pr.areaScale || 96;
            for (const other of this.enemies) {
              if (Math.hypot(other.x - pr.x, other.y - pr.y) < blastR + other.radius) {
                this.damageEnemy(other, pr.damage, pr.x, pr.y, 260);
              }
            }
            this.shake(6, 0.14);
            pr.pierce = 0;
          } else {
            this.damageEnemy(e, pr.damage, pr.x, pr.y, pr.kind === 'bball' ? 200 : 90);
            if (pr.kind === 'bball') {
              this.spawnPixelFx('crit', pr.x, pr.y, 0.65, 1.5);
            }
            pr.pierce -= 1;
          }
          if (pr.pierce <= 0) {
            this.projectiles.splice(i, 1);
            break;
          }
        }
      }
    }
  }

  private updateZones(dt: number) {
    for (let i = this.zones.length - 1; i >= 0; i--) {
      const z = this.zones[i];
      z.life -= dt;
      if (z.life <= 0) {
        this.zones.splice(i, 1);
        continue;
      }

      if (z.kind === 'boss_ring') {
        if (Math.hypot(this.px - z.x, this.py - z.y) < z.radius && z.tickTimer <= 0) {
          z.tickTimer = 1;
          this.damagePlayer(z.damage);
        }
        continue;
      }

      if (z.kind === 'poison') {
        z.tickTimer -= dt;
        if (z.tickTimer <= 0) {
          z.tickTimer = 0.36;
          for (const e of this.enemies) {
            if (Math.hypot(e.x - z.x, e.y - z.y) < z.radius + e.radius) {
              this.damageEnemy(e, z.damage, z.x, z.y, 20);
            }
          }
        }
      } else {
        // One-shot area hit (slash / guitar / lightning)
        const hitSet = z.hitIds!;
        for (const e of this.enemies) {
          if (hitSet.has(e.id)) continue;
          if (Math.hypot(e.x - z.x, e.y - z.y) < z.radius + e.radius) {
            hitSet.add(e.id);
            this.damageEnemy(e, z.damage, z.x, z.y, z.kind === 'guitar' ? 360 : 180);
          }
        }
        for (let c = this.crates.length - 1; c >= 0; c--) {
          if (Math.hypot(this.crates[c].x - z.x, this.crates[c].y - z.y) < z.radius + 28) {
            this.damageCrate(c, z.damage);
          }
        }
      }
    }
  }

  private updateEnemies(dt: number) {
    // Simple spatial grid separation to keep 160+ enemies smooth & non-stacking
    const cellSize = 68;
    const grid = new Map<number, Enemy[]>();
    for (const e of this.enemies) {
      const key = ((e.x / cellSize) | 0) * 1000 + ((e.y / cellSize) | 0);
      let arr = grid.get(key);
      if (!arr) {
        arr = [];
        grid.set(key, arr);
      }
      arr.push(e);
    }

    for (let i = this.enemies.length - 1; i >= 0; i--) {
      const e = this.enemies[i];
      e.animTime += dt;
      if (e.hitFlash > 0) e.hitFlash = Math.max(0, e.hitFlash - dt);

      // Boss AI: walk -> jump slam shockwave -> summon slimes
      if (e.isBoss) {
        this.updateBossBehavior(e, dt);
      } else {
        const dx = this.px - e.x;
        const dy = this.py - e.y;
        const dist = Math.hypot(dx, dy) || 1;
        e.facing = dx >= 0 ? 1 : -1;

        // Ranged turret stops at medium range and fires
        if (e.ranged && dist < 340) {
          e.shootCd -= dt;
          if (e.shootCd <= 0) {
            e.shootCd = 2.4;
            this.projectiles.push({
              kind: 'enemy_bullet',
              x: e.x,
              y: e.y - 16,
              vx: (dx / dist) * 290,
              vy: (dy / dist) * 290,
              radius: 10,
              damage: e.damage,
              pierce: 1,
              life: 2.5,
              maxLife: 2.5,
              rot: 0,
              color: '#f43f5e',
              hitIds: new Set(),
            });
          }
        } else {
          e.vx += ((dx / dist) * e.speed - e.vx) * Math.min(1, 6 * dt);
          e.vy += ((dy / dist) * e.speed - e.vy) * Math.min(1, 6 * dt);
        }

        // Soft separation from neighbors in same grid cell
        const key = ((e.x / cellSize) | 0) * 1000 + ((e.y / cellSize) | 0);
        const neighbors = grid.get(key);
        if (neighbors && neighbors.length > 1) {
          for (let j = 0; j < Math.min(neighbors.length, 6); j++) {
            const o = neighbors[j];
            if (o === e) continue;
            const sx = e.x - o.x;
            const sy = e.y - o.y;
            const sd = Math.hypot(sx, sy);
            const minD = e.radius + o.radius;
            if (sd > 0.1 && sd < minD) {
              const push = ((minD - sd) / minD) * 120 * dt;
              e.x += (sx / sd) * push;
              e.y += (sy / sd) * push;
            }
          }
        }

        e.x += e.vx * dt;
        e.y += e.vy * dt;
      }

      // Contact damage with player
      if (Math.hypot(e.x - this.px, e.y - this.py) < e.radius + 18) {
        this.damagePlayer(e.damage);
      }
    }
  }

  private updateBossBehavior(b: Enemy, dt: number) {
    const dx = this.px - b.x;
    const dy = this.py - b.y;
    const dist = Math.hypot(dx, dy) || 1;
    b.facing = dx >= 0 ? 1 : -1;
    b.bossTimer = (b.bossTimer ?? 2.5) - dt;

    if (b.bossState === 'walk') {
      b.x += (dx / dist) * b.speed * dt;
      b.y += (dy / dist) * b.speed * dt;
      if (b.bossTimer <= 0) {
        b.bossState = Math.random() < 0.65 ? 'jump' : 'summon';
        b.bossTimer = b.bossState === 'jump' ? 0.95 : 1.1;
        b.bossTargetX = this.px;
        b.bossTargetY = this.py;
      }
    } else if (b.bossState === 'jump') {
      const tx = b.bossTargetX ?? this.px;
      const ty = b.bossTargetY ?? this.py;
      b.x += (tx - b.x) * Math.min(1, 3.8 * dt);
      b.y += (ty - b.y) * Math.min(1, 3.8 * dt);
      if (b.bossTimer <= 0) {
        b.bossState = 'slam';
        b.bossTimer = 0.55;
        this.shake(12, 0.25);
        survivorSfx.nuke();
        this.spawnPixelFx('explosion', b.x, b.y, 1.5, 1.3);
        this.zones.push({
          kind: 'boss_ring',
          x: b.x,
          y: b.y,
          radius: 145,
          damage: 24,
          life: 0.3,
          maxLife: 0.3,
          tickTimer: 0,
        });
      }
    } else if (b.bossState === 'slam') {
      if (b.bossTimer <= 0) {
        b.bossState = 'walk';
        b.bossTimer = 2.6;
      }
    } else if (b.bossState === 'summon') {
      if (b.bossTimer <= 0) {
        for (let k = 0; k < 5; k++) {
          this.spawnEnemy('slime', false);
        }
        b.bossState = 'walk';
        b.bossTimer = 3.0;
      }
    }
  }

  private damageEnemy(e: Enemy, baseDmg: number, fromX: number, fromY: number, knockback: number) {
    const critChance = 0.08 + this.getStat('crit') * 0.1;
    const isCrit = Math.random() < critChance;
    const critMult = 1.65 + this.getStat('crit') * 0.25;
    const dmg = Math.round(baseDmg * (isCrit ? critMult : 1));

    e.hp -= dmg;
    e.hitFlash = 0.12;
    if (!e.isBoss && knockback > 0) {
      const dx = e.x - fromX;
      const dy = e.y - fromY;
      const d = Math.hypot(dx, dy) || 1;
      e.vx = (dx / d) * knockback;
      e.vy = (dy / d) * knockback;
    }

    survivorSfx.hit(isCrit);
    this.dmgNums.push({
      x: e.x + (Math.random() - 0.5) * 20,
      y: e.y - e.radius - 10,
      vy: -75,
      text: isCrit ? `${dmg}!` : `${dmg}`,
      color: isCrit ? '#fde047' : '#ffffff',
      crit: isCrit,
      life: 0.55,
    });

    if (e.hp <= 0) {
      this.killEnemy(e);
    }
  }

  private killEnemy(e: Enemy) {
    const idx = this.enemies.indexOf(e);
    if (idx === -1) return;
    this.enemies.splice(idx, 1);
    this.kills += 1;

    if (e.isBoss) {
      this.boss = null;
      this.bossesKilled += 1;
      this.spawnPixelFx('explosion', e.x, e.y, 2.4, 1.0);
      survivorSfx.levelUp();
      this.shake(18, 0.5);

      if (this.endless) {
        // Endless mode: Boss drops massive heal + magnet + instant chest upgrade!
        this.hp = Math.min(this.maxHp, this.hp + Math.round(this.maxHp * 0.5));
        for (const other of this.pickups) {
          if (other.kind === 'xp') other.magnetized = true;
        }
        this.showBanner(`👑 击杀史莱姆王 Mk.${this.bossTier}！全屏磁吸 + 回复！`, 2.4);
        this.triggerLevelUp();
        return;
      }

      this.state = 'gameover';
      this.onGameOver({
        victory: true,
        endless: false,
        bossesKilled: this.bossesKilled,
        elapsed: this.elapsed,
        kills: this.kills,
        level: this.level,
        char: this.char,
      });
      return;
    }

    if (e.elite) {
      this.spawnPixelFx('pow', e.x, e.y, 1.4, 1.2);
      this.pickups.push({
        kind: 'chest',
        x: e.x,
        y: e.y,
        value: 1,
        iconIdx: 15, // glowing red-gold treasure chest in rpg_icons.webp
        magnetized: false,
        age: 0,
      });
    } else {
      const gemIcon = e.xp >= 22 ? 3 : e.xp >= 14 ? 2 : e.xp >= 10 ? 1 : 0;
      this.pickups.push({
        kind: 'xp',
        x: e.x,
        y: e.y,
        value: e.xp,
        iconIdx: gemIcon,
        magnetized: false,
        age: 0,
      });
    }
  }

  private damageCrate(index: number, dmg: number) {
    const cr = this.crates[index];
    if (!cr) return;
    cr.hp -= dmg;
    cr.hitFlash = 0.1;
    if (cr.hp <= 0) {
      this.crates.splice(index, 1);
      this.spawnPixelFx('pow', cr.x, cr.y, 0.9, 1.4);
      const r = Math.random();
      if (r < 0.45) {
        this.pickups.push({ kind: 'heart', x: cr.x, y: cr.y, value: 30, iconIdx: 16, magnetized: false, age: 0 });
      } else if (r < 0.75) {
        this.pickups.push({ kind: 'magnet', x: cr.x, y: cr.y, value: 1, iconIdx: 24, magnetized: false, age: 0 });
      } else if (r < 0.92) {
        this.pickups.push({ kind: 'nuke', x: cr.x, y: cr.y, value: 1, iconIdx: 30, magnetized: false, age: 0 });
      } else {
        this.pickups.push({ kind: 'chest', x: cr.x, y: cr.y, value: 1, iconIdx: 14, magnetized: false, age: 0 });
      }
    }
  }

  private damagePlayer(rawDmg: number) {
    if (this.invulnTimer > 0 || this.state !== 'playing') return;
    const shieldLv = this.getStat('shield');
    let dmg = Math.max(2, Math.round(rawDmg * Math.pow(0.85, shieldLv)));
    if (this.shield > 0) {
      const absorbed = Math.min(this.shield, dmg);
      this.shield -= absorbed;
      dmg -= absorbed;
    }
    this.hp = Math.max(0, this.hp - dmg);
    this.invulnTimer = 0.55;
    this.setExpr(7, 0.9);
    this.shake(8, 0.18);
    this.flashColor = '#ef4444';
    this.flashAlpha = 0.25;
    survivorSfx.hurt();
    this.emitHud();

    if (this.hp <= 0) {
      this.state = 'gameover';
      this.onGameOver({
        victory: false,
        endless: this.endless,
        bossesKilled: this.bossesKilled,
        elapsed: this.elapsed,
        kills: this.kills,
        level: this.level,
        char: this.char,
      });
    }
  }

  private updatePickups(dt: number) {
    const range = this.getPickupRange();
    for (let i = this.pickups.length - 1; i >= 0; i--) {
      const pk = this.pickups[i];
      pk.age += dt;
      const dx = this.px - pk.x;
      const dy = this.py - pk.y;
      const d = Math.hypot(dx, dy) || 1;

      if (pk.kind === 'xp' && d < range) {
        pk.magnetized = true;
      }
      if (pk.magnetized) {
        const pull = 640;
        pk.x += (dx / d) * pull * dt;
        pk.y += (dy / d) * pull * dt;
      }

      if (d < 34) {
        this.pickups.splice(i, 1);
        if (pk.kind === 'xp') {
          survivorSfx.xpPing();
          this.xp += pk.value;
          if (this.xp >= this.xpNeed) {
            this.xp -= this.xpNeed;
            this.level += 1;
            this.xpNeed = Math.round(this.xpNeed * 1.24 + 14);
            this.triggerLevelUp();
            return;
          }
        } else if (pk.kind === 'heart') {
          this.hp = Math.min(this.maxHp, this.hp + pk.value);
          this.setExpr(1, 1.0);
          survivorSfx.levelUp();
          this.showBanner('❤️ 生命恢复 +30!', 1.0);
        } else if (pk.kind === 'magnet') {
          survivorSfx.levelUp();
          for (const other of this.pickups) {
            if (other.kind === 'xp') other.magnetized = true;
          }
          this.showBanner('🧲 全屏经验磁吸！', 1.2);
        } else if (pk.kind === 'nuke') {
          survivorSfx.nuke();
          this.shake(16, 0.35);
          this.flashColor = '#fde047';
          this.flashAlpha = 0.45;
          this.showBanner('💣 全屏核弹清场！', 1.4);
          for (let eIdx = this.enemies.length - 1; eIdx >= 0; eIdx--) {
            const e = this.enemies[eIdx];
            if (Math.hypot(e.x - this.px, e.y - this.py) < 680) {
              this.damageEnemy(e, e.isBoss ? 380 : 9999, this.px, this.py, 0);
            }
          }
        } else if (pk.kind === 'chest') {
          survivorSfx.levelUp();
          this.triggerLevelUp();
          return;
        }
      }
    }
  }

  private triggerLevelUp() {
    survivorSfx.levelUp();
    this.state = 'levelup';
    const choices = this.rollUpgradeChoices();
    this.emitHud();
    this.onLevelUp(choices);
  }

  private rollUpgradeChoices(): UpgradeChoice[] {
    const pool: UpgradeChoice[] = [];

    for (const w of WEAPON_DEFS) {
      const cur = this.weapons.get(w.id) || 0;
      if (cur >= w.maxLevel) continue;
      if (cur === 0 && this.weapons.size >= MAX_WEAPONS) continue;
      pool.push({
        kind: 'weapon',
        id: w.id,
        name: w.name,
        desc: cur === 0 ? w.desc : w.levelDesc(cur + 1),
        iconSheet: 'weapons',
        iconIdx: w.iconIdx,
        color: w.color,
        nextLevel: cur + 1,
        isNew: cur === 0,
      });
    }

    for (const p of PASSIVE_DEFS) {
      const cur = this.passives.get(p.id) || 0;
      if (cur >= p.maxLevel) continue;
      if (cur === 0 && this.passives.size >= MAX_PASSIVES) continue;
      pool.push({
        kind: 'passive',
        id: p.id,
        name: p.name,
        desc: p.desc,
        iconSheet: 'rpgIcons',
        iconIdx: p.iconIdx,
        color: p.color,
        nextLevel: cur + 1,
        isNew: cur === 0,
      });
    }

    // Shuffle and take 3
    for (let i = pool.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [pool[i], pool[j]] = [pool[j], pool[i]];
    }

    const picked = pool.slice(0, 3);
    const endlessFillers: UpgradeChoice[] = [
      {
        kind: 'endless_might',
        id: 'endless_might',
        name: '无限狂暴',
        desc: '所有武器伤害永久 +10%（可无限叠加）',
        iconSheet: 'rpgIcons',
        iconIdx: 4,
        color: '#f97316',
        nextLevel: Math.round(this.endlessMightBonus * 10) + 1,
        isNew: false,
      },
      {
        kind: 'endless_haste',
        id: 'endless_haste',
        name: '极限超频',
        desc: '所有武器冷却永久加快 6%（可无限叠加）',
        iconSheet: 'rpgIcons',
        iconIdx: 12,
        color: '#38bdf8',
        nextLevel: Math.round(this.endlessHasteBonus / 0.06) + 1,
        isNew: false,
      },
      {
        kind: 'heal',
        id: 'heal',
        name: '超级急救包',
        desc: '生命上限 +15 并立即恢复 45% 生命值',
        iconSheet: 'rpgIcons',
        iconIdx: 17,
        color: '#ef4444',
        nextLevel: 1,
        isNew: false,
      },
    ];
    let fIdx = 0;
    while (picked.length < 3) {
      picked.push(endlessFillers[fIdx++ % endlessFillers.length]);
    }
    return picked;
  }

  private emitHud() {
    this.onHud({
      hp: this.hp,
      maxHp: this.maxHp,
      shield: this.shield,
      xp: this.xp,
      xpNeed: this.xpNeed,
      level: this.level,
      elapsed: this.elapsed,
      kills: this.kills,
      dashReady: Math.max(0, 1 - this.dashCd / 1.8),
      autoAim: this.autoAim,
      endless: this.endless,
      bossesKilled: this.bossesKilled,
      weapons: Array.from(this.weapons.entries()).map(([id, level]) => ({ id, level })),
      passives: Array.from(this.passives.entries()).map(([id, level]) => ({ id, level })),
      boss: this.boss
        ? {
            name: this.endless ? `👑 史莱姆王 Mk.${this.bossTier}` : '👑 史莱姆王',
            hp: Math.max(0, this.boss.hp),
            maxHp: this.boss.maxHp,
          }
        : null,
    });
  }

  private render() {
    const ctx = this.ctx;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const viewW = this.canvas.width / dpr;
    const viewH = this.canvas.height / dpr;

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';

    const sx = this.shakeTime > 0 ? (Math.random() * 2 - 1) * this.shakeMag : 0;
    const sy = this.shakeTime > 0 ? (Math.random() * 2 - 1) * this.shakeMag : 0;
    const camLeft = this.camX - viewW / 2 + sx;
    const camTop = this.camY - viewH / 2 + sy;

    ctx.fillStyle = '#1b3b24';
    ctx.fillRect(0, 0, viewW, viewH);

    ctx.save();
    ctx.translate(-camLeft, -camTop);

    // 1. Tiled grass floor
    this.drawFloor(ctx, camLeft, camTop, viewW, viewH);

    // 2. Ground Hazard Zones (poison, guitar wave, boss ring)
    this.drawZones(ctx);

    // 3. Static decors & breakable crates
    this.drawDecorsAndCrates(ctx, camLeft, camTop, viewW, viewH);

    // 4. Pickups
    this.drawPickups(ctx, camLeft, camTop, viewW, viewH);

    // 5. Enemies
    this.drawEnemies(ctx, camLeft, camTop, viewW, viewH);

    // 6. Hero (headless animation body + big student head!) + Orbiting Books & Drone
    this.drawPlayer(ctx);
    this.drawOrbitals(ctx);

    // 7. Projectiles
    this.drawProjectiles(ctx);

    // 8. PixelFX bursts
    if (this.pixelFx.length > 0) {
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

    // 9. Damage numbers
    for (const d of this.dmgNums) {
      ctx.save();
      ctx.globalAlpha = Math.min(1, d.life * 2.5);
      ctx.font = d.crit
        ? '900 24px "Impact", "Arial Black", sans-serif'
        : '800 17px "Impact", "Arial Black", sans-serif';
      ctx.textAlign = 'center';
      ctx.lineWidth = 4;
      ctx.strokeStyle = '#0f172a';
      ctx.strokeText(d.text, d.x, d.y);
      ctx.fillStyle = d.color;
      ctx.fillText(d.text, d.x, d.y);
      ctx.restore();
    }

    // World boundary border
    ctx.strokeStyle = 'rgba(250, 204, 21, 0.55)';
    ctx.lineWidth = 8;
    ctx.strokeRect(40, 40, WORLD_SIZE - 80, WORLD_SIZE - 80);

    ctx.restore();

    // Screen flash
    if (this.flashAlpha > 0) {
      ctx.fillStyle = this.flashColor;
      ctx.globalAlpha = this.flashAlpha;
      ctx.fillRect(0, 0, viewW, viewH);
      ctx.globalAlpha = 1;
    }

    // Center Banner
    if (this.bannerTimer > 0 && this.bannerText) {
      ctx.save();
      ctx.globalAlpha = Math.min(1, this.bannerTimer * 2);
      ctx.font = '900 38px "PingFang SC", "Impact", sans-serif';
      ctx.textAlign = 'center';
      ctx.lineWidth = 8;
      ctx.strokeStyle = '#090d1f';
      ctx.strokeText(this.bannerText, viewW / 2, viewH * 0.24);
      ctx.fillStyle = '#fde047';
      ctx.fillText(this.bannerText, viewW / 2, viewH * 0.24);
      ctx.restore();
    }
  }

  private drawFloor(ctx: CanvasRenderingContext2D, left: number, top: number, vw: number, vh: number) {
    const tilesImg = this.assets.tiles;
    const perSide = Math.ceil(WORLD_SIZE / TILE_SIZE);
    const c0 = Math.max(0, Math.floor(left / TILE_SIZE));
    const c1 = Math.min(perSide - 1, Math.ceil((left + vw) / TILE_SIZE));
    const r0 = Math.max(0, Math.floor(top / TILE_SIZE));
    const r1 = Math.min(perSide - 1, Math.ceil((top + vh) / TILE_SIZE));

    for (let r = r0; r <= r1; r++) {
      for (let c = c0; c <= c1; c++) {
        const idx = this.tileGrid[r * perSide + c] || 0;
        const x = c * TILE_SIZE;
        const y = r * TILE_SIZE;
        if (tilesImg) {
          ctx.drawImage(tilesImg, idx * 128, 0, 128, 128, x, y, TILE_SIZE + 1, TILE_SIZE + 1);
        } else {
          ctx.fillStyle = (r + c) % 2 === 0 ? '#3f7d38' : '#397333';
          ctx.fillRect(x, y, TILE_SIZE, TILE_SIZE);
        }
      }
    }
  }

  private drawDecorsAndCrates(
    ctx: CanvasRenderingContext2D,
    left: number,
    top: number,
    vw: number,
    vh: number
  ) {
    const propsImg = this.assets.props;
    if (!propsImg) return;

    for (const d of this.decors) {
      if (d.x < left - 140 || d.x > left + vw + 140 || d.y < top - 140 || d.y > top + vh + 140) continue;
      const col = d.iconIdx % 4;
      const row = Math.floor(d.iconIdx / 4);
      ctx.drawImage(propsImg, col * 192, row * 192, 192, 192, d.x - d.size / 2, d.y - d.size * 0.78, d.size, d.size);
    }

    for (const cr of this.crates) {
      if (cr.x < left - 90 || cr.x > left + vw + 90 || cr.y < top - 90 || cr.y > top + vh + 90) continue;
      const col = cr.iconIdx % 4;
      const row = Math.floor(cr.iconIdx / 4);
      ctx.save();
      if (cr.hitFlash > 0) ctx.filter = 'brightness(2)';
      ctx.drawImage(propsImg, col * 192, row * 192, 192, 192, cr.x - 36, cr.y - 54, 72, 72);
      ctx.restore();
    }
  }

  private drawPickups(ctx: CanvasRenderingContext2D, left: number, top: number, vw: number, vh: number) {
    const sheet = this.assets.rpgIcons;
    if (!sheet) return;
    for (const pk of this.pickups) {
      if (pk.x < left - 50 || pk.x > left + vw + 50 || pk.y < top - 50 || pk.y > top + vh + 50) continue;
      const bob = Math.sin(pk.age * 5) * 4;
      const size = pk.kind === 'xp' ? 30 : pk.kind === 'chest' ? 56 : 44;
      const col = pk.iconIdx % 8;
      const row = Math.floor(pk.iconIdx / 8);
      ctx.drawImage(sheet, col * 128, row * 128, 128, 128, pk.x - size / 2, pk.y - size / 2 + bob, size, size);
    }
  }

  private drawZones(ctx: CanvasRenderingContext2D) {
    const vfx = this.assets.vfx;
    for (const z of this.zones) {
      const alpha = Math.min(1, z.life / Math.min(0.4, z.maxLife));
      ctx.save();
      ctx.globalAlpha = alpha * 0.85;
      if (z.kind === 'poison' && vfx) {
        // Poison cloud = idx 11 (row 2, col 3)
        ctx.drawImage(vfx, 3 * 192, 2 * 192, 192, 192, z.x - z.radius, z.y - z.radius, z.radius * 2, z.radius * 2);
      } else if (z.kind === 'slash' && vfx) {
        // Blue crescent slash = idx 8 (row 2, col 0)
        ctx.translate(z.x, z.y);
        ctx.rotate(z.angle || 0);
        ctx.drawImage(vfx, 0, 2 * 192, 192, 192, -z.radius, -z.radius, z.radius * 2, z.radius * 2);
      } else if (z.kind === 'guitar' && vfx) {
        // Music notes wave = idx 10 (row 2, col 2)
        const grow = 1 - (z.life / z.maxLife) * 0.35;
        const r = z.radius * grow;
        ctx.drawImage(vfx, 2 * 192, 2 * 192, 192, 192, z.x - r, z.y - r, r * 2, r * 2);
      } else if (z.kind === 'boss_ring') {
        ctx.strokeStyle = '#38bdf8';
        ctx.lineWidth = 8;
        ctx.beginPath();
        ctx.arc(z.x, z.y, z.radius, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.restore();
    }
  }

  private drawEnemies(ctx: CanvasRenderingContext2D, left: number, top: number, vw: number, vh: number) {
    for (const e of this.enemies) {
      if (e.x < left - 120 || e.x > left + vw + 120 || e.y < top - 120 || e.y > top + vh + 120) continue;

      ctx.save();
      ctx.translate(e.x, e.y);

      // Elite golden ring under feet
      if (e.elite) {
        ctx.strokeStyle = e.isBoss ? '#f43f5e' : '#facc15';
        ctx.lineWidth = e.isBoss ? 5 : 3;
        ctx.beginPath();
        ctx.ellipse(0, 6, e.radius * 0.95, e.radius * 0.36, 0, 0, Math.PI * 2);
        ctx.stroke();
      }

      if (e.hitFlash > 0) {
        ctx.filter = 'brightness(2.4)';
      }

      if (e.isBoss && this.assets.slimeKing) {
        const row = e.bossState === 'jump' ? 1 : e.bossState === 'slam' ? 2 : e.bossState === 'summon' ? 3 : 0;
        const frame = Math.floor(e.animTime * 9) % 8;
        ctx.scale(e.facing, 1);
        ctx.drawImage(
          this.assets.slimeKing,
          frame * 192,
          row * 192,
          192,
          192,
          -e.drawSize / 2,
          -e.drawSize * 0.85,
          e.drawSize,
          e.drawSize
        );
      } else if (e.type === 'slime' && this.assets.slime) {
        const row = e.hitFlash > 0 ? 2 : 1;
        const frame = Math.floor(e.animTime * 10) % 8;
        ctx.scale(e.facing, 1);
        ctx.drawImage(
          this.assets.slime,
          frame * 128,
          row * 128,
          128,
          128,
          -e.drawSize / 2,
          -e.drawSize * 0.82,
          e.drawSize,
          e.drawSize
        );
      } else if (this.assets.monsters) {
        // Brotato-style lively procedural wobble & squash-stretch for single-frame monsters!
        const arch = ENEMY_TYPES[e.type];
        const wobble = Math.sin(e.animTime * 9) * 0.11;
        const squash = 1 + Math.sin(e.animTime * 12) * 0.08;
        ctx.rotate(wobble);
        ctx.scale(e.facing * squash, 2 - squash);
        const col = arch.iconIdx % 4;
        const row = Math.floor(arch.iconIdx / 4);
        ctx.drawImage(
          this.assets.monsters,
          col * 160,
          row * 160,
          160,
          160,
          -e.drawSize / 2,
          -e.drawSize * 0.85,
          e.drawSize,
          e.drawSize
        );
      }

      ctx.restore();

      // Mini HP bar for elites
      if (e.elite && !e.isBoss && e.hp < e.maxHp) {
        const bw = 54;
        ctx.fillStyle = 'rgba(15,23,42,0.8)';
        ctx.fillRect(e.x - bw / 2, e.y - e.drawSize * 0.9, bw, 7);
        ctx.fillStyle = '#facc15';
        ctx.fillRect(e.x - bw / 2, e.y - e.drawSize * 0.9, bw * Math.max(0, e.hp / e.maxHp), 7);
      }
    }
  }

  private drawPlayer(ctx: CanvasRenderingContext2D) {
    ctx.save();
    ctx.translate(this.px, this.py);

    // Shadow
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    ctx.beginPath();
    ctx.ellipse(0, 4, 30, 10, 0, 0, Math.PI * 2);
    ctx.fill();

    // Shield bubble
    if (this.shield > 0) {
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.85)';
      ctx.fillStyle = 'rgba(56, 189, 248, 0.14)';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(0, -34, 48, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }

    if (this.invulnTimer > 0 && Math.floor(this.invulnTimer * 20) % 2 === 0) {
      ctx.globalAlpha = 0.55;
    }

    ctx.scale(this.pFacing, 1);

    // Headless body frame (row 0 = idle, row 1 = run, row 2 = attack)
    const { mx, my } = this.getMoveVector();
    const moving = mx !== 0 || my !== 0 || this.dashTimer > 0;
    const row = this.pAttackAnim > 0 ? 2 : moving ? 1 : 0;
    const frame = Math.floor(this.pAnim) % 8;

    const bodySize = 96;
    if (this.assets.heroBody) {
      ctx.drawImage(
        this.assets.heroBody,
        frame * 160,
        row * 160,
        160,
        160,
        -bodySize / 2,
        -bodySize + 10,
        bodySize,
        bodySize
      );
    }

    // Student Big Head mounted cleanly on neck anchor!
    const headBob = moving ? Math.sin(this.pAnim * 1.6) * 3 : Math.sin(this.pAnim) * 1.5;
    const headSize = 72;
    if (this.headImg && this.headImg.complete) {
      const col = this.expr % 5;
      const hRow = Math.floor(this.expr / 5);
      ctx.drawImage(
        this.headImg,
        col * 256,
        hRow * 256,
        256,
        256,
        -headSize / 2 + (moving ? 5 : 0),
        -bodySize - headSize * 0.42 + headBob,
        headSize,
        headSize
      );
    }

    ctx.restore();

    // Compact HP bar right under hero feet
    const bw = 60;
    ctx.fillStyle = 'rgba(15, 23, 42, 0.85)';
    ctx.fillRect(this.px - bw / 2, this.py + 12, bw, 7);
    ctx.fillStyle = this.hp / this.maxHp < 0.3 ? '#ef4444' : '#4ade80';
    ctx.fillRect(this.px - bw / 2, this.py + 12, bw * Math.max(0, this.hp / this.maxHp), 7);
  }

  private drawOrbitals(ctx: CanvasRenderingContext2D) {
    const wSheet = this.assets.weapons;
    if (!wSheet) return;
    const area = this.getAreaMult();

    const bookLv = this.weapons.get('magic_book') || 0;
    if (bookLv > 0) {
      const count = 1 + bookLv;
      const r = (92 + bookLv * 12) * area;
      for (let i = 0; i < count; i++) {
        const ang = this.orbitAngle + (i * Math.PI * 2) / count;
        const bx = this.px + Math.cos(ang) * r;
        const by = this.py + Math.sin(ang) * r;
        ctx.drawImage(wSheet, 1 * 160, 0, 160, 160, bx - 24, by - 24, 48, 48);
      }
    }

    const droneLv = this.weapons.get('drone') || 0;
    if (droneLv > 0) {
      const drones = droneLv >= 4 ? 2 : 1;
      for (let d = 0; d < drones; d++) {
        const ang = this.droneAngle + d * Math.PI;
        const dx = this.px + Math.cos(ang) * 76;
        const dy = this.py - 32 + Math.sin(ang) * 52;
        ctx.drawImage(wSheet, 2 * 160, 1 * 160, 160, 160, dx - 26, dy - 26, 52, 52);
      }
    }
  }

  private drawProjectiles(ctx: CanvasRenderingContext2D) {
    const wSheet = this.assets.weapons;
    for (const pr of this.projectiles) {
      ctx.save();
      ctx.translate(pr.x, pr.y);
      ctx.rotate(pr.rot);

      if (pr.kind === 'bball' && wSheet) {
        ctx.drawImage(wSheet, 0, 0, 160, 160, -24, -24, 48, 48);
      } else if (pr.kind === 'boomerang' && wSheet) {
        ctx.drawImage(wSheet, 3 * 160, 1 * 160, 160, 160, -24, -24, 48, 48);
      } else if (pr.kind === 'flask' && wSheet) {
        ctx.drawImage(wSheet, 0, 2 * 160, 160, 160, -20, -20, 40, 40);
      } else if (pr.kind === 'rocket' && wSheet) {
        ctx.drawImage(wSheet, 3 * 160, 2 * 160, 160, 160, -24, -24, 48, 48);
      } else if (pr.kind === 'laser' || pr.kind === 'drone_shot') {
        ctx.fillStyle = pr.color;
        ctx.shadowColor = pr.color;
        ctx.shadowBlur = 10;
        ctx.fillRect(-16, -4, 32, 8);
      } else if (pr.kind === 'enemy_bullet') {
        ctx.fillStyle = '#fb7185';
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.arc(0, 0, pr.radius, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
      ctx.restore();
    }
  }
}

export { WEAPON_BY_ID, PASSIVE_BY_ID };
