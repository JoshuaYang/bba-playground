import type { CharacterConfig } from '../../../types.ts';
import type { FighterAssets } from './assets.ts';
import { fighterSfx } from './audio.ts';
import {
  EXPR,
  FIGHTER_ARCHETYPES,
  FLOOR_Y,
  MAX_HP,
  ROUND_TIME,
  STAGE_H,
  STAGE_W,
  WALL_PAD,
  type FighterArchetype,
  type FighterDiff,
  type FighterMode,
} from './config.ts';

export interface FighterHudPlayer {
  slot: 0 | 1;
  name: string;
  charId: string;
  styleName: string;
  color: string;
  hp: number;
  maxHp: number;
  rage: number;
  wins: number;
  combo: number;
  specialCd: number;
  isAI: boolean;
}

export interface FighterHudSnapshot {
  round: number;
  timeLeft: number;
  p1: FighterHudPlayer;
  p2: FighterHudPlayer;
}

export interface FighterResult {
  winnerSlot: 0 | 1;
  winnerName: string;
  winnerCharId: string;
  p1Wins: number;
  p2Wins: number;
  p1MaxCombo: number;
  p2MaxCombo: number;
  p1Damage: number;
  p2Damage: number;
}

interface FighterEntity {
  slot: 0 | 1;
  isAI: boolean;
  char: CharacterConfig;
  headImg?: HTMLImageElement;
  arch: FighterArchetype;

  x: number;
  y: number;
  vx: number;
  vy: number;
  facing: number; // 1 right, -1 left
  onGround: boolean;
  jumpsLeft: number;

  hp: number;
  rage: number;
  wins: number;

  // Combat states
  blocking: boolean;
  blockHoldTime: number;
  attackTimer: number;
  attackKind: 'none' | 'light' | 'special' | 'ult';
  attackHitDone: boolean;
  comboStep: number;
  comboResetTimer: number;
  specialCd: number;
  dashTimer: number;
  dashCd: number;
  hitstun: number;
  slowTimer: number;
  invulnTimer: number;

  // Stats
  comboCount: number;
  maxCombo: number;
  totalDamage: number;

  // Anim & Expr
  animTime: number;
  expr: number;
  exprTimer: number;
  hitFlash: number;

  // AI state
  aiTimer: number;
  aiAction: 'approach' | 'retreat' | 'idle' | 'block';
}

interface Projectile {
  ownerSlot: 0 | 1;
  kind: 'frost' | 'lightning' | 'rocket' | 'bomb';
  x: number;
  y: number;
  vx: number;
  vy: number;
  gravity: number;
  damage: number;
  radius: number;
  color: string;
  life: number;
  rot: number;
}

interface ArenaPickup {
  kind: 'potion' | 'heart' | 'bomb';
  x: number;
  y: number;
  age: number;
  life: number;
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
  big?: boolean;
}

interface CutIn {
  fighter: FighterEntity;
  text: string;
  color: string;
  timer: number;
  maxTimer: number;
}

interface Afterimage {
  x: number;
  y: number;
  facing: number;
  color: string;
  life: number;
}

interface FrameInput {
  left: boolean;
  right: boolean;
  jump: boolean;
  block: boolean;
  light: boolean;
  special: boolean;
  dash: boolean;
  ult: boolean;
}

const GRAVITY = 2100;

export class FighterEngine {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private assets: FighterAssets;
  private onHud: (snap: FighterHudSnapshot) => void;
  private onGameOver: (res: FighterResult) => void;

  private rafId = 0;
  private lastTime = 0;
  private state: 'idle' | 'playing' | 'paused' | 'gameover' = 'idle';
  private hudTimer = 0;

  private mode: FighterMode = '1p';
  private diff: FighterDiff = 'normal';
  private round = 1;
  private timeLeft = ROUND_TIME;
  private roundEndTimer = -1;
  private slowMoTimer = 0;

  private fighters: [FighterEntity, FighterEntity] | null = null;
  private projectiles: Projectile[] = [];
  private pickups: ArenaPickup[] = [];
  private pickupSpawnTimer = 9;
  private pixelFx: PixelFxInst[] = [];
  private floatTexts: FloatText[] = [];
  private afterimages: Afterimage[] = [];
  private cutin: CutIn | null = null;

  private hitStopTimer = 0;
  private shakeTimer = 0;
  private shakeMag = 0;
  private flashAlpha = 0;
  private flashColor = '#ffffff';
  private bannerText = '';
  private bannerTimer = 0;

  private keysDown = new Set<string>();
  private keysPressed = new Set<string>();
  private onKeyDown: (e: KeyboardEvent) => void;
  private onKeyUp: (e: KeyboardEvent) => void;
  private onBlur: () => void;

  constructor(
    canvas: HTMLCanvasElement,
    assets: FighterAssets,
    callbacks: {
      onHud: (snap: FighterHudSnapshot) => void;
      onGameOver: (res: FighterResult) => void;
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
      if (!e.repeat && !this.keysDown.has(e.code)) {
        this.keysPressed.add(e.code);
      }
      this.keysDown.add(e.code);
    };
    this.onKeyUp = (e) => this.keysDown.delete(e.code);
    this.onBlur = () => {
      this.keysDown.clear();
      this.keysPressed.clear();
    };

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

  start(opts: { mode: FighterMode; diff: FighterDiff; p1CharId: string; p2CharId: string }) {
    this.mode = opts.mode;
    this.diff = opts.diff;
    this.round = 1;
    this.keysDown.clear();
    this.keysPressed.clear();

    const roster = this.assets.roster;
    const p1Idx = Math.max(0, roster.findIndex((c) => c.id === opts.p1CharId));
    const p2Idx = Math.max(0, roster.findIndex((c) => c.id === opts.p2CharId));
    const p1Char = roster[p1Idx] || roster[0];
    const p2Char = roster[p2Idx] || roster[1] || roster[0];

    const f1 = this.createFighter(0, p1Char, FIGHTER_ARCHETYPES[p1Idx % FIGHTER_ARCHETYPES.length], false);
    const f2 = this.createFighter(1, p2Char, FIGHTER_ARCHETYPES[p2Idx % FIGHTER_ARCHETYPES.length], opts.mode === '1p');
    this.fighters = [f1, f2];

    this.resetRound(1);
    this.state = 'playing';
    this.emitHud();
    this.lastTime = performance.now();
    cancelAnimationFrame(this.rafId);
    this.rafId = requestAnimationFrame(this.loop);
  }

  private createFighter(
    slot: 0 | 1,
    char: CharacterConfig,
    arch: FighterArchetype,
    isAI: boolean
  ): FighterEntity {
    return {
      slot,
      isAI,
      char,
      headImg: this.assets.heads.get(char.id),
      arch,
      x: slot === 0 ? 300 : STAGE_W - 300,
      y: FLOOR_Y,
      vx: 0,
      vy: 0,
      facing: slot === 0 ? 1 : -1,
      onGround: true,
      jumpsLeft: 2,
      hp: MAX_HP,
      rage: 0,
      wins: 0,
      blocking: false,
      blockHoldTime: 0,
      attackTimer: 0,
      attackKind: 'none',
      attackHitDone: false,
      comboStep: 0,
      comboResetTimer: 0,
      specialCd: 0,
      dashTimer: 0,
      dashCd: 0,
      hitstun: 0,
      slowTimer: 0,
      invulnTimer: 0,
      comboCount: 0,
      maxCombo: 0,
      totalDamage: 0,
      animTime: 0,
      expr: EXPR.SMILE,
      exprTimer: 0,
      hitFlash: 0,
      aiTimer: 0,
      aiAction: 'approach',
    };
  }

  private resetRound(roundNum: number) {
    if (!this.fighters) return;
    this.round = roundNum;
    this.timeLeft = ROUND_TIME;
    this.roundEndTimer = -1;
    this.slowMoTimer = 0;
    this.projectiles = [];
    this.pickups = [];
    this.pickupSpawnTimer = 9;
    this.pixelFx = [];
    this.floatTexts = [];
    this.afterimages = [];
    this.cutin = null;
    this.hitStopTimer = 0;

    for (const f of this.fighters) {
      f.x = f.slot === 0 ? 300 : STAGE_W - 300;
      f.y = FLOOR_Y;
      f.vx = 0;
      f.vy = 0;
      f.facing = f.slot === 0 ? 1 : -1;
      f.onGround = true;
      f.jumpsLeft = 2;
      f.hp = MAX_HP;
      f.blocking = false;
      f.attackTimer = 0;
      f.attackKind = 'none';
      f.comboStep = 0;
      f.specialCd = 0;
      f.dashTimer = 0;
      f.dashCd = 0;
      f.hitstun = 0;
      f.slowTimer = 0;
      f.invulnTimer = 0.5;
      f.comboCount = 0;
      f.expr = EXPR.COOL;
      f.exprTimer = 0.8;
    }

    fighterSfx.gong();
    this.showBanner(`ROUND ${roundNum} — FIGHT!`, 1.4);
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

  private loop = (now: number) => {
    this.rafId = requestAnimationFrame(this.loop);
    const rawDt = Math.min(0.05, Math.max(0.001, (now - this.lastTime) / 1000));
    this.lastTime = now;

    if (this.state === 'playing') {
      if (this.cutin) {
        this.cutin.timer -= rawDt;
        if (this.cutin.timer <= 0) this.cutin = null;
      } else if (this.hitStopTimer > 0) {
        this.hitStopTimer -= rawDt;
      } else {
        const dt = this.slowMoTimer > 0 ? rawDt * 0.35 : rawDt;
        if (this.slowMoTimer > 0) this.slowMoTimer -= rawDt;
        this.update(dt);
      }
      this.keysPressed.clear();
    }

    this.render();
  };

  private update(dt: number) {
    if (!this.fighters) return;
    const [p1, p2] = this.fighters;

    if (this.shakeTimer > 0) this.shakeTimer -= dt;
    if (this.flashAlpha > 0) this.flashAlpha = Math.max(0, this.flashAlpha - dt * 2.5);
    if (this.bannerTimer > 0) this.bannerTimer -= dt;

    // Round end transition
    if (this.roundEndTimer >= 0) {
      this.roundEndTimer -= dt;
      this.updatePhysics(p1, dt);
      this.updatePhysics(p2, dt);
      this.updateFx(dt);
      if (this.roundEndTimer <= 0) {
        if (p1.wins >= 2 || p2.wins >= 2) {
          this.finishMatch();
        } else {
          this.resetRound(this.round + 1);
        }
      }
      return;
    }

    this.timeLeft = Math.max(0, this.timeLeft - dt);
    if (this.timeLeft <= 0) {
      const winner = p1.hp >= p2.hp ? p1 : p2;
      this.endRound(winner, 'TIME UP!');
      return;
    }

    // Inputs
    const in1 = this.readPlayerInput(0);
    const in2 = p2.isAI ? this.computeAI(p2, p1, dt) : this.readPlayerInput(1);

    this.updateFighter(p1, p2, in1, dt);
    this.updateFighter(p2, p1, in2, dt);

    // Prevent fighter overlap (soft push apart)
    const dist = Math.abs(p1.x - p2.x);
    if (dist < 56 && Math.abs(p1.y - p2.y) < 95) {
      const push = (56 - dist) * 0.5;
      const dir = p1.x <= p2.x ? -1 : 1;
      p1.x = Math.max(WALL_PAD, Math.min(STAGE_W - WALL_PAD, p1.x + dir * push));
      p2.x = Math.max(WALL_PAD, Math.min(STAGE_W - WALL_PAD, p2.x - dir * push));
    }

    this.updateProjectiles(dt);
    this.updatePickups(dt);
    this.updateFx(dt);

    // Check KO
    if (p1.hp <= 0) {
      this.endRound(p2, 'K.O.!!');
    } else if (p2.hp <= 0) {
      this.endRound(p1, 'K.O.!!');
    }

    this.hudTimer -= dt;
    if (this.hudTimer <= 0) {
      this.hudTimer = 0.06;
      this.emitHud();
    }
  }

  private readPlayerInput(slot: 0 | 1): FrameInput {
    const down = (codes: string[]) => codes.some((c) => this.keysDown.has(c));
    const pressed = (codes: string[]) => codes.some((c) => this.keysPressed.has(c));
    const single = this.mode === '1p';

    if (slot === 0) {
      return {
        left: down(single ? ['KeyA', 'ArrowLeft'] : ['KeyA']),
        right: down(single ? ['KeyD', 'ArrowRight'] : ['KeyD']),
        jump: pressed(single ? ['KeyW', 'ArrowUp'] : ['KeyW']),
        block: down(single ? ['KeyS', 'ArrowDown'] : ['KeyS']),
        light: pressed(['KeyJ']),
        special: pressed(['KeyK']),
        dash: pressed(['KeyL', 'ShiftLeft']),
        ult: pressed(['KeyU', 'Space']),
      };
    }
    return {
      left: down(['ArrowLeft']),
      right: down(['ArrowRight']),
      jump: pressed(['ArrowUp']),
      block: down(['ArrowDown']),
      light: pressed(['Numpad1', 'KeyN']),
      special: pressed(['Numpad2', 'KeyM']),
      dash: pressed(['Numpad3', 'ShiftRight', 'Comma']),
      ult: pressed(['Numpad0', 'Enter']),
    };
  }

  private updateFighter(f: FighterEntity, opp: FighterEntity, inp: FrameInput, dt: number) {
    f.animTime += dt * 10;
    if (f.specialCd > 0) f.specialCd = Math.max(0, f.specialCd - dt);
    if (f.dashCd > 0) f.dashCd = Math.max(0, f.dashCd - dt);
    if (f.slowTimer > 0) f.slowTimer = Math.max(0, f.slowTimer - dt);
    if (f.invulnTimer > 0) f.invulnTimer = Math.max(0, f.invulnTimer - dt);
    if (f.hitFlash > 0) f.hitFlash = Math.max(0, f.hitFlash - dt);
    if (f.comboResetTimer > 0) {
      f.comboResetTimer -= dt;
      if (f.comboResetTimer <= 0) f.comboStep = 0;
    }
    if (f.exprTimer > 0) {
      f.exprTimer -= dt;
      if (f.exprTimer <= 0) f.expr = EXPR.SMILE;
    }

    // Hitstun lock
    if (f.hitstun > 0) {
      f.hitstun -= dt;
      f.blocking = false;
      f.vx *= Math.pow(0.88, dt * 60);
      this.updatePhysics(f, dt);
      return;
    }

    // Reset opponent's combo counter once we recover from hitstun
    if (opp.comboCount > 0 && f.hitstun <= 0) {
      opp.comboCount = 0;
    }

    // Active Dash
    if (f.dashTimer > 0) {
      f.dashTimer -= dt;
      if (Math.random() < 0.7) {
        this.afterimages.push({ x: f.x, y: f.y, facing: f.facing, color: f.arch.color, life: 0.22 });
      }
      this.updatePhysics(f, dt);
      return;
    }

    // Active Attack
    if (f.attackTimer > 0) {
      f.attackTimer -= dt;
      f.vx *= Math.pow(0.86, dt * 60);
      if (!f.attackHitDone && f.attackTimer <= 0.14) {
        f.attackHitDone = true;
        this.resolveMeleeHit(f, opp);
      }
      if (f.attackTimer <= 0) f.attackKind = 'none';
      this.updatePhysics(f, dt);
      return;
    }

    // Auto-face opponent when idle/moving on ground
    if (f.onGround) {
      f.facing = opp.x >= f.x ? 1 : -1;
    }

    // Blocking
    if (inp.block && f.onGround) {
      if (!f.blocking) f.blockHoldTime = 0;
      f.blocking = true;
      f.blockHoldTime += dt;
      f.vx *= Math.pow(0.78, dt * 60);
      f.expr = EXPR.TENSE;
      this.updatePhysics(f, dt);
      return;
    }
    f.blocking = false;

    // Ultimate Super (100% Rage)
    if (inp.ult && f.rage >= 100) {
      this.triggerUltimate(f, opp);
      return;
    }

    // Dash / Dodge
    if (inp.dash && f.dashCd <= 0) {
      const moveDir = (inp.right ? 1 : 0) - (inp.left ? 1 : 0);
      const dir = moveDir !== 0 ? moveDir : f.facing;
      f.facing = dir;
      f.dashTimer = 0.18;
      f.dashCd = 0.85;
      f.invulnTimer = 0.2;
      f.vx = dir * 920;
      fighterSfx.whoosh();
      return;
    }

    // Special Move
    if (inp.special && f.specialCd <= 0) {
      this.triggerSpecial(f);
      return;
    }

    // Light 3-hit Combo Attack
    if (inp.light) {
      f.attackKind = 'light';
      f.attackTimer = 0.22;
      f.attackHitDone = false;
      f.comboStep = (f.comboStep % 3) + 1;
      f.comboResetTimer = 0.65;
      f.vx = f.facing * 180;
      this.setExpr(f, EXPR.SHOUT, 0.35);
      fighterSfx.whoosh();
      return;
    }

    // Horizontal Movement
    const moveDir = (inp.right ? 1 : 0) - (inp.left ? 1 : 0);
    const spd = f.arch.speed * (f.slowTimer > 0 ? 0.55 : 1);
    const targetVx = moveDir * spd;
    f.vx += (targetVx - f.vx) * Math.min(1, 18 * dt);
    if (moveDir !== 0 && !f.onGround) f.facing = moveDir;

    // Jump / Double Jump
    if (inp.jump && f.jumpsLeft > 0) {
      f.vy = f.onGround ? -790 : -690;
      f.onGround = false;
      f.jumpsLeft -= 1;
      fighterSfx.whoosh();
    }

    this.updatePhysics(f, dt);
  }

  private updatePhysics(f: FighterEntity, dt: number) {
    f.vy += GRAVITY * dt;
    f.x += f.vx * dt;
    f.y += f.vy * dt;

    if (f.y >= FLOOR_Y) {
      f.y = FLOOR_Y;
      f.vy = 0;
      f.onGround = true;
      f.jumpsLeft = 2;
    }
    if (f.x < WALL_PAD) {
      f.x = WALL_PAD;
      f.vx = 0;
    } else if (f.x > STAGE_W - WALL_PAD) {
      f.x = STAGE_W - WALL_PAD;
      f.vx = 0;
    }
  }

  private triggerSpecial(f: FighterEntity) {
    f.specialCd = 1.8;
    f.rage = Math.min(100, f.rage + 10);
    this.setExpr(f, EXPR.SHOUT, 0.6);
    fighterSfx.whoosh();

    if (f.arch.id === 'brawler') {
      // Rising flaming uppercut!
      f.attackKind = 'special';
      f.attackTimer = 0.32;
      f.attackHitDone = false;
      f.vx = f.facing * 320;
      f.vy = -660;
      f.onGround = false;
      this.spawnPixelFx('explosion', f.x + f.facing * 36, f.y - 60, 0.9, 1.4);
    } else if (f.arch.id === 'swordsman') {
      // High-speed dash-through iai slash!
      f.attackKind = 'special';
      f.attackTimer = 0.28;
      f.attackHitDone = false;
      f.vx = f.facing * 920;
      f.invulnTimer = 0.16;
      this.spawnPixelFx('crit', f.x + f.facing * 50, f.y - 64, 1.2, 1.4);
    } else if (f.arch.id === 'hammer') {
      // Frost shockwave projectile!
      f.attackKind = 'special';
      f.attackTimer = 0.24;
      f.attackHitDone = true;
      this.projectiles.push({
        ownerSlot: f.slot,
        kind: 'frost',
        x: f.x + f.facing * 50,
        y: f.y - 65,
        vx: f.facing * 580,
        vy: 0,
        gravity: 0,
        damage: f.arch.specialDmg,
        radius: 34,
        color: '#22d3ee',
        life: 1.8,
        rot: 0,
      });
    } else {
      // Fast lightning orb!
      f.attackKind = 'special';
      f.attackTimer = 0.22;
      f.attackHitDone = true;
      this.projectiles.push({
        ownerSlot: f.slot,
        kind: 'lightning',
        x: f.x + f.facing * 50,
        y: f.y - 68,
        vx: f.facing * 720,
        vy: 0,
        gravity: 0,
        damage: f.arch.specialDmg,
        radius: 30,
        color: '#a855f7',
        life: 1.6,
        rot: 0,
      });
    }
  }

  private triggerUltimate(f: FighterEntity, opp: FighterEntity) {
    f.rage = 0;
    f.facing = opp.x >= f.x ? 1 : -1;
    f.invulnTimer = 0.9;
    this.setExpr(f, EXPR.SHOUT, 1.4);
    fighterSfx.ult();

    this.cutin = {
      fighter: f,
      text: f.arch.ultName,
      color: f.arch.color,
      timer: 0.72,
      maxTimer: 0.72,
    };

    if (f.arch.id === 'gunner') {
      // 3 tracking-style rockets!
      for (let i = 0; i < 3; i++) {
        this.projectiles.push({
          ownerSlot: f.slot,
          kind: 'rocket',
          x: f.x + f.facing * (45 + i * 24),
          y: f.y - 95 + i * 22,
          vx: f.facing * (680 + i * 65),
          vy: (i - 1) * 70,
          gravity: 0,
          damage: 13,
          radius: 34,
          color: '#f43f5e',
          life: 1.8,
          rot: 0,
        });
      }
    } else {
      // Dash directly into opponent for a massive multi-impact finisher!
      f.attackKind = 'ult';
      f.attackTimer = 0.36;
      f.attackHitDone = false;
      f.vx = f.facing * 980;
    }
  }

  private resolveMeleeHit(attacker: FighterEntity, victim: FighterEntity) {
    if (victim.invulnTimer > 0) return;

    const isUlt = attacker.attackKind === 'ult';
    const isSpec = attacker.attackKind === 'special';
    const reach = isUlt ? 240 : isSpec ? 145 : attacker.arch.lightRange;
    const dx = (victim.x - attacker.x) * attacker.facing;
    const dy = Math.abs(victim.y - attacker.y);

    if (dx < -30 || dx > reach || dy > 115) return;

    const isFinisher = attacker.attackKind === 'light' && attacker.comboStep === 3;
    const dmg = isUlt
      ? 34
      : isSpec
      ? attacker.arch.specialDmg
      : attacker.arch.lightDmg + (isFinisher ? 4 : 0);

    const knockX = isUlt ? 760 : isSpec || isFinisher ? 520 : 190;
    const knockY = isUlt ? -540 : isSpec || isFinisher ? -420 : -110;
    const heavy = isUlt || isSpec || isFinisher;

    this.applyHit(attacker, victim, dmg, knockX * attacker.facing, knockY, heavy, false);
  }

  private applyHit(
    attacker: FighterEntity,
    victim: FighterEntity,
    rawDmg: number,
    kx: number,
    ky: number,
    heavy: boolean,
    isFrost: boolean
  ) {
    // Check Perfect Parry & Regular Block
    if (victim.blocking && victim.facing !== attacker.facing) {
      if (victim.blockHoldTime <= 0.18) {
        // PERFECT PARRY!
        fighterSfx.block();
        victim.rage = Math.min(100, victim.rage + 25);
        attacker.hitstun = 0.45;
        attacker.vx = -attacker.facing * 320;
        this.hitStopTimer = 0.08;
        this.spawnPixelFx('zap', victim.x, victim.y - 70, 1.3, 1.4);
        this.spawnFloatText(victim.x, victim.y - 135, '⚡ 完美弹反!!', '#38bdf8', true);
        this.setExpr(victim, EXPR.COOL, 1.0);
        return;
      }

      const chip = Math.max(1, Math.round(rawDmg * 0.25));
      victim.hp = Math.max(1, victim.hp - chip);
      victim.vx = Math.sign(kx) * 160;
      victim.rage = Math.min(100, victim.rage + 8);
      fighterSfx.block();
      this.spawnPixelFx('ice', victim.x, victim.y - 70, 0.7, 1.5);
      this.spawnFloatText(victim.x, victim.y - 125, `🛡️ 格挡 -${chip}`, '#93c5fd');
      return;
    }

    victim.hp = Math.max(0, victim.hp - rawDmg);
    victim.vx = kx;
    victim.vy = ky;
    if (ky < -80) victim.onGround = false;
    victim.hitstun = heavy ? 0.46 : 0.26;
    victim.hitFlash = 0.14;
    if (isFrost) victim.slowTimer = 2.6;

    attacker.comboCount += 1;
    if (attacker.comboCount > attacker.maxCombo) attacker.maxCombo = attacker.comboCount;
    attacker.totalDamage += rawDmg;
    attacker.rage = Math.min(100, attacker.rage + (heavy ? 18 : 11));
    victim.rage = Math.min(100, victim.rage + (heavy ? 15 : 9));

    this.setExpr(victim, heavy ? EXPR.SURPRISED : EXPR.ANGRY, 0.7);
    if (attacker.comboCount >= 3) this.setExpr(attacker, EXPR.LAUGH, 0.8);

    fighterSfx.hit(heavy);
    this.hitStopTimer = heavy ? 0.065 : 0.03;
    this.shakeTimer = heavy ? 0.24 : 0.1;
    this.shakeMag = heavy ? 11 : 4.5;

    const fxKey = isFrost ? 'ice' : heavy ? 'explosion' : 'pow';
    this.spawnPixelFx(fxKey, victim.x, victim.y - 72, heavy ? 1.4 : 0.95, 1.3);
    this.spawnFloatText(
      victim.x,
      victim.y - 130,
      attacker.comboCount >= 2 ? `-${rawDmg} (${attacker.comboCount}连击!)` : `-${rawDmg}`,
      heavy ? '#fde047' : '#fb7185',
      heavy
    );
  }

  private updateProjectiles(dt: number) {
    if (!this.fighters) return;
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const pr = this.projectiles[i];
      pr.life -= dt;
      pr.vy += pr.gravity * dt;
      pr.x += pr.vx * dt;
      pr.y += pr.vy * dt;
      pr.rot += dt * 8;

      if (pr.life <= 0 || pr.x < 0 || pr.x > STAGE_W || pr.y > FLOOR_Y + 10) {
        if (pr.kind === 'bomb') {
          this.spawnPixelFx('explosion', pr.x, Math.min(FLOOR_Y, pr.y), 1.4, 1.2);
          fighterSfx.hit(true);
        }
        this.projectiles.splice(i, 1);
        continue;
      }

      const attacker = this.fighters[pr.ownerSlot];
      const victim = this.fighters[1 - pr.ownerSlot];
      if (victim.invulnTimer <= 0 && Math.hypot(victim.x - pr.x, victim.y - 68 - pr.y) < pr.radius + 32) {
        this.projectiles.splice(i, 1);
        this.applyHit(
          attacker,
          victim,
          pr.damage,
          Math.sign(pr.vx || 1) * 440,
          -300,
          pr.kind === 'rocket' || pr.kind === 'bomb',
          pr.kind === 'frost'
        );
      }
    }
  }

  private updatePickups(dt: number) {
    if (!this.fighters) return;
    this.pickupSpawnTimer -= dt;
    if (this.pickupSpawnTimer <= 0 && this.pickups.length < 1) {
      const kinds: Array<'potion' | 'heart' | 'bomb'> = ['potion', 'heart', 'bomb'];
      this.pickups.push({
        kind: kinds[Math.floor(Math.random() * kinds.length)],
        x: 220 + Math.random() * (STAGE_W - 440),
        y: FLOOR_Y - 34,
        age: 0,
        life: 10,
      });
      this.pickupSpawnTimer = 11 + Math.random() * 4;
    }

    for (let i = this.pickups.length - 1; i >= 0; i--) {
      const pk = this.pickups[i];
      pk.age += dt;
      pk.life -= dt;
      if (pk.life <= 0) {
        this.pickups.splice(i, 1);
        continue;
      }
      for (const f of this.fighters) {
        if (Math.hypot(f.x - pk.x, f.y - 45 - pk.y) < 52) {
          this.pickups.splice(i, 1);
          this.spawnPixelFx('pickup', f.x, f.y - 60, 1.2, 1.3);
          if (pk.kind === 'potion') {
            f.rage = Math.min(100, f.rage + 45);
            this.spawnFloatText(f.x, f.y - 130, '🧪 怒气 +45%!', '#4ade80', true);
          } else if (pk.kind === 'heart') {
            f.hp = Math.min(MAX_HP, f.hp + 20);
            this.spawnFloatText(f.x, f.y - 130, '❤️ 回血 +20!', '#fb7185', true);
          } else {
            const opp = this.fighters[1 - f.slot];
            const dir = opp.x >= f.x ? 1 : -1;
            this.projectiles.push({
              ownerSlot: f.slot,
              kind: 'bomb',
              x: f.x + dir * 40,
              y: f.y - 90,
              vx: dir * 520,
              vy: -360,
              gravity: 1200,
              damage: 22,
              radius: 36,
              color: '#f97316',
              life: 1.4,
              rot: 0,
            });
            this.spawnFloatText(f.x, f.y - 130, '💣 扔出炸弹!', '#fb923c', true);
          }
          break;
        }
      }
    }
  }

  private computeAI(ai: FighterEntity, opp: FighterEntity, dt: number): FrameInput {
    const out: FrameInput = {
      left: false,
      right: false,
      jump: false,
      block: false,
      light: false,
      special: false,
      dash: false,
      ult: false,
    };

    const aggro = this.diff === 'hard' ? 0.85 : this.diff === 'normal' ? 0.58 : 0.34;
    const dist = Math.abs(opp.x - ai.x);
    const dir = opp.x >= ai.x ? 1 : -1;

    // Pop Ult if ready and in range!
    if (ai.rage >= 100 && dist < 340 && Math.random() < aggro * 0.25) {
      out.ult = true;
      return out;
    }

    // Block incoming projectile or close heavy attack
    const dangerProj = this.projectiles.some(
      (p) => p.ownerSlot !== ai.slot && Math.abs(p.x - ai.x) < 150
    );
    if ((dangerProj || (opp.attackTimer > 0 && dist < 140)) && Math.random() < aggro * 0.55) {
      out.block = true;
      return out;
    }

    ai.aiTimer -= dt;
    if (ai.aiTimer <= 0) {
      ai.aiTimer = this.diff === 'hard' ? 0.14 : this.diff === 'normal' ? 0.26 : 0.42;
      if (dist > 130) {
        ai.aiAction = Math.random() < 0.82 ? 'approach' : 'idle';
      } else {
        ai.aiAction = Math.random() < 0.2 ? 'retreat' : 'approach';
      }

      if (dist <= ai.arch.lightRange + 15 && Math.random() < aggro) {
        out.light = true;
      } else if (ai.specialCd <= 0 && dist < 320 && Math.random() < aggro * 0.65) {
        out.special = true;
      } else if (ai.dashCd <= 0 && dist > 260 && Math.random() < aggro * 0.35) {
        out.dash = true;
      } else if (ai.onGround && Math.random() < 0.14) {
        out.jump = true;
      }
    }

    if (ai.aiAction === 'approach' && dist > 85) {
      out.left = dir < 0;
      out.right = dir > 0;
    } else if (ai.aiAction === 'retreat') {
      out.left = dir > 0;
      out.right = dir < 0;
    }
    return out;
  }

  private endRound(winner: FighterEntity, label: string) {
    if (!this.fighters) return;
    winner.wins += 1;
    const loser = this.fighters[1 - winner.slot];
    this.setExpr(winner, EXPR.CELEBRATE, 3);
    this.setExpr(loser, EXPR.SAD, 3);
    this.slowMoTimer = 0.75;
    this.roundEndTimer = 1.6;
    this.flashColor = '#fde047';
    this.flashAlpha = 0.35;
    fighterSfx.ko();
    this.showBanner(`${label} ${winner.char.name} 获胜！`, 1.6);
    this.emitHud();
  }

  private finishMatch() {
    if (!this.fighters) return;
    this.state = 'gameover';
    const [p1, p2] = this.fighters;
    const winner = p1.wins >= p2.wins ? p1 : p2;
    this.onGameOver({
      winnerSlot: winner.slot,
      winnerName: winner.char.name,
      winnerCharId: winner.char.id,
      p1Wins: p1.wins,
      p2Wins: p2.wins,
      p1MaxCombo: p1.maxCombo,
      p2MaxCombo: p2.maxCombo,
      p1Damage: p1.totalDamage,
      p2Damage: p2.totalDamage,
    });
  }

  private emitHud() {
    if (!this.fighters) return;
    const [p1, p2] = this.fighters;
    const mapP = (f: FighterEntity): FighterHudPlayer => ({
      slot: f.slot,
      name: f.char.name,
      charId: f.char.id,
      styleName: f.arch.styleName,
      color: f.arch.color,
      hp: Math.ceil(f.hp),
      maxHp: MAX_HP,
      rage: Math.floor(f.rage),
      wins: f.wins,
      combo: f.comboCount,
      specialCd: f.specialCd,
      isAI: f.isAI,
    });
    this.onHud({
      round: this.round,
      timeLeft: Math.ceil(this.timeLeft),
      p1: mapP(p1),
      p2: mapP(p2),
    });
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
      t.y -= 48 * dt;
      if (t.life <= 0) this.floatTexts.splice(i, 1);
    }
    for (let i = this.afterimages.length - 1; i >= 0; i--) {
      this.afterimages[i].life -= dt;
      if (this.afterimages[i].life <= 0) this.afterimages.splice(i, 1);
    }
  }

  private setExpr(f: FighterEntity, expr: number, duration: number) {
    f.expr = expr;
    f.exprTimer = Math.max(f.exprTimer, duration);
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

  private spawnFloatText(x: number, y: number, text: string, color: string, big = false) {
    this.floatTexts.push({ x, y, text, color, life: 0.95, big });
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

    const scale = Math.min(cw / STAGE_W, ch / STAGE_H);
    const sx = this.shakeTimer > 0 ? (Math.random() - 0.5) * this.shakeMag * 2 : 0;
    const sy = this.shakeTimer > 0 ? (Math.random() - 0.5) * this.shakeMag * 2 : 0;
    const ox = (cw - STAGE_W * scale) / 2 + sx * scale;
    const oy = (ch - STAGE_H * scale) / 2 + sy * scale;

    // Full-bleed rooftop sky & arena floor across entire canvas
    const fullFloorY = oy + FLOOR_Y * scale;
    const fullSky = ctx.createLinearGradient(0, 0, 0, Math.max(1, fullFloorY));
    fullSky.addColorStop(0, '#1e1b4b');
    fullSky.addColorStop(0.6, '#312e81');
    fullSky.addColorStop(1, '#4c1d95');
    ctx.fillStyle = fullSky;
    ctx.fillRect(0, 0, cw, Math.max(0, fullFloorY));
    const fullFloor = ctx.createLinearGradient(0, fullFloorY, 0, ch);
    fullFloor.addColorStop(0, '#1e293b');
    fullFloor.addColorStop(1, '#090d1f');
    ctx.fillStyle = fullFloor;
    ctx.fillRect(0, fullFloorY, cw, Math.max(0, ch - fullFloorY));

    ctx.save();
    ctx.translate(ox, oy);
    ctx.scale(scale, scale);

    // 1. Arcade Rooftop / Gym Stage Backdrop
    const sky = ctx.createLinearGradient(0, 0, 0, FLOOR_Y);
    sky.addColorStop(0, '#1e1b4b');
    sky.addColorStop(0.6, '#312e81');
    sky.addColorStop(1, '#4c1d95');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, STAGE_W, FLOOR_Y);

    // Distant city/school silhouette + neon spotlights
    ctx.fillStyle = 'rgba(15, 23, 42, 0.55)';
    for (let i = 0; i < 12; i++) {
      const bw = 60 + ((i * 37) % 55);
      const bh = 90 + ((i * 53) % 120);
      ctx.fillRect(i * 96, FLOOR_Y - bh, bw, bh);
    }

    // Glowing arena floor
    const floorGrad = ctx.createLinearGradient(0, FLOOR_Y, 0, STAGE_H);
    floorGrad.addColorStop(0, '#1e293b');
    floorGrad.addColorStop(1, '#090d1f');
    ctx.fillStyle = floorGrad;
    ctx.fillRect(0, FLOOR_Y, STAGE_W, STAGE_H - FLOOR_Y);

    ctx.strokeStyle = '#f59e0b';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(0, FLOOR_Y);
    ctx.lineTo(STAGE_W, FLOOR_Y);
    ctx.stroke();

    // 2. Pickups
    for (const pk of this.pickups) {
      const bob = Math.sin(pk.age * 5) * 6;
      ctx.save();
      ctx.fillStyle = 'rgba(15,23,42,0.8)';
      ctx.strokeStyle = pk.kind === 'potion' ? '#4ade80' : pk.kind === 'heart' ? '#fb7185' : '#fb923c';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(pk.x, pk.y + bob, 24, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.font = '24px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(pk.kind === 'potion' ? '🧪' : pk.kind === 'heart' ? '❤️' : '💣', pk.x, pk.y + 8 + bob);
      ctx.restore();
    }

    // 3. Afterimages
    for (const a of this.afterimages) {
      ctx.save();
      ctx.globalAlpha = a.life * 1.8;
      ctx.fillStyle = a.color;
      ctx.beginPath();
      ctx.ellipse(a.x, a.y - 60, 26, 52, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // 4. Fighters
    if (this.fighters) {
      for (const f of this.fighters) {
        this.drawFighter(ctx, f);
      }
    }

    // 5. Projectiles
    for (const pr of this.projectiles) {
      ctx.save();
      ctx.translate(pr.x, pr.y);
      ctx.rotate(pr.rot);
      ctx.shadowColor = pr.color;
      ctx.shadowBlur = 14;
      if (this.assets.items) {
        const idx = pr.kind === 'frost' ? 18 : pr.kind === 'lightning' ? 2 : pr.kind === 'bomb' ? 13 : 19;
        const col = idx % 7;
        const row = Math.floor(idx / 7);
        ctx.drawImage(this.assets.items, col * 160, row * 160, 160, 160, -28, -28, 56, 56);
      } else {
        ctx.fillStyle = pr.color;
        ctx.beginPath();
        ctx.arc(0, 0, 16, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    // 6. PixelFX
    if (this.pixelFx.length > 0) {
      ctx.save();
      ctx.imageSmoothingEnabled = false;
      for (const fx of this.pixelFx) {
        const idx = Math.min(fx.def.count - 1, Math.floor(fx.frame));
        const col = idx % fx.def.cols;
        const row = Math.floor(idx / fx.def.cols);
        const dw = fx.def.frameW * fx.scale;
        const dh = fx.def.frameH * fx.scale;
        ctx.drawImage(fx.def.img, col * fx.def.frameW, row * fx.def.frameH, fx.def.frameW, fx.def.frameH, fx.x - dw / 2, fx.y - dh / 2, dw, dh);
      }
      ctx.restore();
    }

    // 7. Floating texts
    for (const t of this.floatTexts) {
      ctx.save();
      ctx.globalAlpha = Math.min(1, t.life * 2);
      ctx.font = t.big ? '900 28px "PingFang SC", "Impact", sans-serif' : '900 20px "PingFang SC", "Impact", sans-serif';
      ctx.textAlign = 'center';
      ctx.lineWidth = 5;
      ctx.strokeStyle = '#090d1f';
      ctx.strokeText(t.text, t.x, t.y);
      ctx.fillStyle = t.color;
      ctx.fillText(t.text, t.x, t.y);
      ctx.restore();
    }

    // 8. Manga Cut-in Overlay (Full-Rage Ultimate!)
    if (this.cutin) {
      ctx.save();
      ctx.fillStyle = 'rgba(9, 13, 31, 0.72)';
      ctx.fillRect(0, 0, STAGE_W, STAGE_H);

      // Diagonal speed band
      ctx.fillStyle = this.cutin.color;
      ctx.beginPath();
      ctx.moveTo(0, 195);
      ctx.lineTo(STAGE_W, 140);
      ctx.lineTo(STAGE_W, 380);
      ctx.lineTo(0, 435);
      ctx.closePath();
      ctx.fill();

      const f = this.cutin.fighter;
      if (f.headImg && f.headImg.complete) {
        const col = EXPR.SHOUT % 5;
        const row = Math.floor(EXPR.SHOUT / 5);
        ctx.drawImage(f.headImg, col * 256, row * 256, 256, 256, 130, 145, 240, 240);
      }
      ctx.font = '900 54px "PingFang SC", "Impact", sans-serif';
      ctx.textAlign = 'left';
      ctx.lineWidth = 10;
      ctx.strokeStyle = '#090d1f';
      ctx.strokeText(this.cutin.text, 400, 305);
      ctx.fillStyle = '#fde047';
      ctx.fillText(this.cutin.text, 400, 305);
      ctx.restore();
    }

    // 9. Center Banner
    if (this.bannerTimer > 0 && this.bannerText && !this.cutin) {
      ctx.save();
      ctx.globalAlpha = Math.min(1, this.bannerTimer * 2);
      ctx.font = '900 50px "PingFang SC", "Impact", sans-serif';
      ctx.textAlign = 'center';
      ctx.lineWidth = 9;
      ctx.strokeStyle = '#090d1f';
      ctx.strokeText(this.bannerText, STAGE_W / 2, 180);
      ctx.fillStyle = '#fde047';
      ctx.fillText(this.bannerText, STAGE_W / 2, 180);
      ctx.restore();
    }

    ctx.restore();

    if (this.flashAlpha > 0) {
      ctx.fillStyle = this.flashColor;
      ctx.globalAlpha = this.flashAlpha;
      ctx.fillRect(0, 0, cw, ch);
      ctx.globalAlpha = 1;
    }
  }

  private drawFighter(ctx: CanvasRenderingContext2D, f: FighterEntity) {
    ctx.save();
    ctx.translate(f.x, f.y);

    // Ground shadow
    const h = Math.max(0, FLOOR_Y - f.y);
    const sc = Math.max(0.4, 1 - h / 420);
    ctx.fillStyle = 'rgba(0,0,0,0.45)';
    ctx.beginPath();
    ctx.ellipse(0, 4, 38 * sc, 10 * sc, 0, 0, Math.PI * 2);
    ctx.fill();

    // Full rage aura
    if (f.rage >= 100) {
      ctx.strokeStyle = '#fde047';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(0, -68, 66 + Math.sin(f.animTime * 2) * 5, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Blocking shield arc
    if (f.blocking) {
      ctx.strokeStyle = '#38bdf8';
      ctx.fillStyle = 'rgba(56, 189, 248, 0.22)';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(0, -68, 58, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }

    ctx.save();
    if (f.hitFlash > 0) ctx.filter = 'brightness(2.2)';
    else if (f.slowTimer > 0) ctx.filter = 'hue-rotate(150deg) saturate(1.4)';
    ctx.scale(f.facing, 1);

    const moving = Math.abs(f.vx) > 35 && f.onGround;
    const row = f.attackTimer > 0 ? 2 : moving ? 1 : 0;
    const frame = Math.floor(f.animTime) % 8;
    const bodySz = 112;

    if (this.assets.heroBody) {
      ctx.drawImage(this.assets.heroBody, frame * 160, row * 160, 160, 160, -bodySz / 2, -bodySz + 10, bodySz, bodySz);
    }

    // Weapon swing visual
    const wSheet = f.arch.weaponSheet === 'weapons' ? this.assets.weapons : this.assets.items;
    const wCols = f.arch.weaponSheet === 'weapons' ? 4 : 7;
    if (wSheet) {
      const wc = f.arch.weaponIdx % wCols;
      const wr = Math.floor(f.arch.weaponIdx / wCols);
      ctx.save();
      const swingRot = f.attackTimer > 0 ? 1.1 - (f.attackTimer / 0.25) * 1.4 : -0.25;
      ctx.translate(28, -56);
      ctx.rotate(swingRot);
      const wsz = f.attackTimer > 0 ? 64 : 44;
      ctx.drawImage(wSheet, wc * 160, wr * 160, 160, 160, -wsz * 0.2, -wsz * 0.65, wsz, wsz);
      ctx.restore();
    }

    // Classmate Head
    const headSz = 84;
    if (f.headImg && f.headImg.complete) {
      const col = f.expr % 5;
      const hRow = Math.floor(f.expr / 5);
      ctx.drawImage(f.headImg, col * 256, hRow * 256, 256, 256, -headSz / 2 + 4, -bodySz - 24, headSz, headSz);
    }
    ctx.restore();

    // P1 / P2 indicator badge above head
    ctx.font = '900 14px "Impact", sans-serif';
    ctx.textAlign = 'center';
    ctx.lineWidth = 4;
    ctx.strokeStyle = '#090d1f';
    const tag = f.slot === 0 ? '1P' : f.isAI ? 'AI' : '2P';
    ctx.strokeText(tag, 0, -144);
    ctx.fillStyle = f.arch.color;
    ctx.fillText(tag, 0, -144);

    ctx.restore();
  }
}
