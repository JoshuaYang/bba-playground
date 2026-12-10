import type { CharacterConfig } from '../../../types.ts';
import { tossSfx } from './audio.ts';
import {
  AMMOS,
  CANVAS_H,
  CANVAS_W,
  EXPR,
  GRAVITY,
  GROUND_Y,
  LEFT_PLAYER_X,
  MAX_HP,
  MAX_POWER_SPEED,
  MAX_WIND,
  MIN_POWER_SPEED,
  PLAYER_BASE_Y,
  RIGHT_PLAYER_X,
  SKILLS,
  WALL_H,
  WALL_W,
  WALL_X,
  type AmmoId,
  type SkillId,
  type TossDifficulty,
  type TossMode,
} from './config.ts';

export interface TossAssets {
  roster: CharacterConfig[];
  heads: Map<string, HTMLImageElement>;
}

export interface TossPlayerHud {
  slot: 0 | 1;
  char: CharacterConfig;
  isAI: boolean;
  hp: number;
  maxHp: number;
  angle: number;
  power: number;
  ammo: AmmoId;
  activeSkill: Exclude<SkillId, 'heal'> | null;
  skillUses: Record<SkillId, number>;
}

export interface TossHudSnapshot {
  turn: 0 | 1;
  turnNumber: number;
  phase: 'aim' | 'flying' | 'resolve' | 'gameover';
  wind: number; // -MAX_WIND..+MAX_WIND
  players: [TossPlayerHud, TossPlayerHud];
  isCharging: boolean;
  banner: string | null;
}

export interface TossResult {
  winnerSlot: 0 | 1;
  winner: CharacterConfig;
  loser: CharacterConfig;
  turns: number;
  hits: [number, number];
  crits: [number, number];
  selfHits: [number, number];
  mode: TossMode;
  difficulty: TossDifficulty;
}

interface PlayerState {
  slot: 0 | 1;
  char: CharacterConfig;
  isAI: boolean;
  x: number;
  hp: number;
  angle: number; // 15..82
  power: number; // 0..1
  ammo: AmmoId;
  activeSkill: Exclude<SkillId, 'heal'> | null;
  skillUses: Record<SkillId, number>;
  expr: number;
  exprTimer: number;
  hurtShake: number;
  hits: number;
  crits: number;
  selfHits: number;
}

interface Projectile {
  owner: 0 | 1;
  ammo: AmmoId;
  x: number;
  y: number;
  vx: number;
  vy: number;
  rot: number;
  mega: boolean;
  age: number;
  alive: boolean;
  trail: Array<{ x: number; y: number }>;
}

interface Balloon {
  x: number;
  y: number;
  vx: number;
  reward: 'heal' | 'skill';
  alive: boolean;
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

interface Floater {
  x: number;
  y: number;
  text: string;
  color: string;
  life: number;
  maxLife: number;
  size: number;
}

interface WindLeaf {
  x: number;
  y: number;
  size: number;
  phase: number;
}

export class TossEngine {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private assets: TossAssets;
  private onHud: (hud: TossHudSnapshot) => void;
  private onGameOver: (res: TossResult) => void;

  private mode: TossMode = '1p';
  private difficulty: TossDifficulty = 'normal';
  private players!: [PlayerState, PlayerState];
  private turn: 0 | 1 = 0;
  private turnNumber = 1;
  private phase: 'aim' | 'flying' | 'resolve' | 'gameover' = 'aim';
  private wind = 0;

  private projectiles: Projectile[] = [];
  private pendingSecondShot: { owner: 0 | 1; delay: number; angle: number; power: number; ammo: AmmoId; mega: boolean } | null = null;
  private balloon: Balloon | null = null;
  private particles: Particle[] = [];
  private floaters: Floater[] = [];
  private windLeaves: WindLeaf[] = [];

  private keys = new Set<string>();
  private isCharging = false;
  private chargeDir = 1;
  private chargeTickCd = 0;

  // Mouse drag slingshot
  private dragging = false;
  private dragStartX = 0;
  private dragStartY = 0;
  private dragCurrX = 0;
  private dragCurrY = 0;

  // AI turn animation state
  private aiTimer = 0;
  private aiTargetAngle = 50;
  private aiTargetPower = 0.65;
  private aiReady = false;

  private resolveTimer = 0;
  private shakeTimer = 0;
  private elapsed = 0;
  private hudTimer = 0;
  private banner: string | null = null;
  private bannerTimer = 0;

  private rafId = 0;
  private lastTs = 0;
  private running = false;
  private paused = false;
  private renderScale = 1;
  private renderOx = 0;
  private renderOy = 0;

  private keyDownHandler: (e: KeyboardEvent) => void;
  private keyUpHandler: (e: KeyboardEvent) => void;
  private pointerDownHandler: (e: PointerEvent) => void;
  private pointerMoveHandler: (e: PointerEvent) => void;
  private pointerUpHandler: (e: PointerEvent) => void;

  constructor(
    canvas: HTMLCanvasElement,
    assets: TossAssets,
    callbacks: {
      onHud: (hud: TossHudSnapshot) => void;
      onGameOver: (res: TossResult) => void;
    }
  ) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d')!;
    this.assets = assets;
    this.onHud = callbacks.onHud;
    this.onGameOver = callbacks.onGameOver;

    this.resize();

    for (let i = 0; i < 18; i++) {
      this.windLeaves.push({
        x: Math.random() * CANVAS_W,
        y: 50 + Math.random() * (GROUND_Y - 120),
        size: 3 + Math.random() * 4,
        phase: Math.random() * Math.PI * 2,
      });
    }

    this.keyDownHandler = (e) => {
      if (['Space', 'ArrowUp', 'ArrowDown'].includes(e.code)) {
        if (this.running && !this.paused) e.preventDefault();
      }
      if (!this.keys.has(e.code)) {
        this.keys.add(e.code);
        if (this.running && !this.paused && e.code === 'Space') {
          this.startCharge();
        }
      }
    };

    this.keyUpHandler = (e) => {
      this.keys.delete(e.code);
      if (this.running && !this.paused && e.code === 'Space' && this.isCharging) {
        this.releaseCharge();
      }
    };

    this.pointerDownHandler = (e) => {
      if (!this.running || this.paused || this.phase !== 'aim') return;
      if (this.players[this.turn].isAI) return;
      const pt = this.getCanvasPoint(e);
      this.dragging = true;
      this.dragStartX = pt.x;
      this.dragStartY = pt.y;
      this.dragCurrX = pt.x;
      this.dragCurrY = pt.y;
      this.canvas.setPointerCapture(e.pointerId);
    };

    this.pointerMoveHandler = (e) => {
      if (!this.dragging) return;
      const pt = this.getCanvasPoint(e);
      this.dragCurrX = pt.x;
      this.dragCurrY = pt.y;
      this.applyDragToAim();
    };

    this.pointerUpHandler = () => {
      if (!this.dragging) return;
      this.dragging = false;
      const dist = Math.hypot(this.dragCurrX - this.dragStartX, this.dragCurrY - this.dragStartY);
      if (dist > 18 && this.phase === 'aim' && !this.players[this.turn].isAI) {
        this.fireCurrentPlayer();
      }
    };

    window.addEventListener('keydown', this.keyDownHandler);
    window.addEventListener('keyup', this.keyUpHandler);
    this.canvas.addEventListener('pointerdown', this.pointerDownHandler);
    this.canvas.addEventListener('pointermove', this.pointerMoveHandler);
    window.addEventListener('pointerup', this.pointerUpHandler);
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

  private getCanvasPoint(e: PointerEvent) {
    const rect = this.canvas.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const px = (e.clientX - rect.left) * dpr;
    const py = (e.clientY - rect.top) * dpr;
    return {
      x: (px - this.renderOx) / this.renderScale,
      y: (py - this.renderOy) / this.renderScale,
    };
  }

  private applyDragToAim() {
    const p = this.players[this.turn];
    const dir = p.slot === 0 ? 1 : -1;
    // Slingshot pull-back vector
    let vx = this.dragStartX - this.dragCurrX;
    let vy = this.dragStartY - this.dragCurrY;

    // If user drags forward instead of pulling back, still support intuitive forward aim!
    if (vx * dir < -10) {
      vx = -vx;
      vy = -vy;
    }

    const dist = Math.hypot(vx, vy);
    if (dist < 10) return;

    const horiz = Math.max(8, vx * dir);
    const vert = Math.max(4, -vy);
    const deg = Math.round((Math.atan2(vert, horiz) * 180) / Math.PI);
    p.angle = Math.max(15, Math.min(82, deg));
    p.power = Math.max(0.08, Math.min(1, dist / 190));
    p.expr = EXPR.NERVOUS;
    this.emitHud();
  }

  public start(opts: {
    mode: TossMode;
    difficulty: TossDifficulty;
    p1CharId: string;
    p2CharId: string;
  }) {
    this.mode = opts.mode;
    this.difficulty = opts.difficulty;

    const roster = this.assets.roster;
    const p1Char = roster.find((c) => c.id === opts.p1CharId) || roster[0];
    const p2Char = roster.find((c) => c.id === opts.p2CharId) || roster[1] || roster[0];

    this.players = [
      this.createPlayer(0, p1Char, false, LEFT_PLAYER_X),
      this.createPlayer(1, p2Char, opts.mode === '1p', RIGHT_PLAYER_X),
    ];

    this.turn = 0;
    this.turnNumber = 1;
    this.phase = 'aim';
    this.projectiles = [];
    this.pendingSecondShot = null;
    this.balloon = null;
    this.particles = [];
    this.floaters = [];
    this.isCharging = false;
    this.dragging = false;
    this.shakeTimer = 0;
    this.elapsed = 0;

    this.rollWind();
    this.banner = `🎯 回合 1：${p1Char.name} 先手！拖拽瞄准或按空格蓄力`;
    this.bannerTimer = 2.6;

    this.running = true;
    this.paused = false;
    this.lastTs = performance.now();
    this.emitHud();
    cancelAnimationFrame(this.rafId);
    this.rafId = requestAnimationFrame(this.loop);
  }

  public togglePause(): boolean {
    if (!this.running) return false;
    this.paused = !this.paused;
    if (!this.paused) this.lastTs = performance.now();
    return this.paused;
  }

  public destroy() {
    this.running = false;
    cancelAnimationFrame(this.rafId);
    window.removeEventListener('keydown', this.keyDownHandler);
    window.removeEventListener('keyup', this.keyUpHandler);
    this.canvas.removeEventListener('pointerdown', this.pointerDownHandler);
    this.canvas.removeEventListener('pointermove', this.pointerMoveHandler);
    window.removeEventListener('pointerup', this.pointerUpHandler);
  }

  // Public UI controls for buttons in TossGame.tsx
  public setAngle(deg: number) {
    if (this.phase !== 'aim' || this.players[this.turn].isAI) return;
    this.players[this.turn].angle = Math.max(15, Math.min(82, Math.round(deg)));
    this.emitHud();
  }

  public selectAmmo(ammo: AmmoId) {
    if (this.phase !== 'aim' || this.players[this.turn].isAI) return;
    this.players[this.turn].ammo = ammo;
    tossSfx.skillSelect();
    this.emitHud();
  }

  public activateSkill(skill: SkillId) {
    if (this.phase !== 'aim' || this.players[this.turn].isAI) return;
    const p = this.players[this.turn];
    if (p.skillUses[skill] <= 0) return;

    if (skill === 'heal') {
      p.skillUses.heal -= 1;
      const before = p.hp;
      p.hp = Math.min(MAX_HP, p.hp + 28);
      const gained = p.hp - before;
      tossSfx.heal();
      this.setExpr(p, EXPR.CELEBRATE, 1.1);
      this.addFloater(p.x, GROUND_Y - 108, `🩹 偷吃辣条 +${gained} HP`, '#4ade80', 18);
      this.burstParticles(p.x, GROUND_Y - 60, '#4ade80', 16, 130);
      this.phase = 'resolve';
      this.resolveTimer = 0.9;
      this.emitHud();
      return;
    }

    if (p.activeSkill === skill) {
      p.activeSkill = null;
    } else {
      p.activeSkill = skill;
      tossSfx.skillSelect();
      this.setExpr(p, EXPR.COOL, 0.7);
    }
    this.emitHud();
  }

  public startCharge() {
    if (this.phase !== 'aim' || this.players[this.turn].isAI) return;
    if (this.isCharging) return;
    this.isCharging = true;
    this.players[this.turn].power = 0.08;
    this.chargeDir = 1;
    this.players[this.turn].expr = EXPR.NERVOUS;
    this.emitHud();
  }

  public releaseCharge() {
    if (!this.isCharging) return;
    this.isCharging = false;
    if (this.phase === 'aim' && !this.players[this.turn].isAI) {
      this.fireCurrentPlayer();
    }
  }

  private createPlayer(
    slot: 0 | 1,
    char: CharacterConfig,
    isAI: boolean,
    x: number
  ): PlayerState {
    return {
      slot,
      char,
      isAI,
      x,
      hp: MAX_HP,
      angle: 50,
      power: 0.62,
      ammo: 'eraser',
      activeSkill: null,
      skillUses: {
        double: SKILLS.double.usesPerMatch,
        mega: SKILLS.mega.usesPerMatch,
        triple: SKILLS.triple.usesPerMatch,
        heal: SKILLS.heal.usesPerMatch,
      },
      expr: EXPR.SMILE,
      exprTimer: 0,
      hurtShake: 0,
      hits: 0,
      crits: 0,
      selfHits: 0,
    };
  }

  private rollWind() {
    // Wind in [-MAX_WIND, +MAX_WIND]
    this.wind = Math.round((Math.random() * 2 - 1) * MAX_WIND);
  }

  private setExpr(p: PlayerState, expr: number, duration = 1.0) {
    p.expr = expr;
    p.exprTimer = duration;
  }

  private addFloater(x: number, y: number, text: string, color: string, size = 18) {
    this.floaters.push({ x, y, text, color, life: 1.25, maxLife: 1.25, size });
  }

  private burstParticles(x: number, y: number, color: string, count = 12, speed = 150) {
    for (let i = 0; i < count; i++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = speed * (0.3 + Math.random() * 0.9);
      this.particles.push({
        x,
        y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd - 45,
        color,
        size: 3.5 + Math.random() * 4.5,
        life: 0.45 + Math.random() * 0.35,
        maxLife: 0.8,
      });
    }
  }

  private fireCurrentPlayer() {
    const p = this.players[this.turn];
    const skill = p.activeSkill;
    if (skill) {
      p.skillUses[skill] = Math.max(0, p.skillUses[skill] - 1);
      p.activeSkill = null;
    }

    const mega = skill === 'mega';
    this.phase = 'flying';
    this.setExpr(p, EXPR.SHOUT, 0.85);
    tossSfx.throw(mega);

    if (skill === 'triple') {
      this.spawnProjectile(p.slot, p.angle - 6, p.power * 0.96, p.ammo, false);
      this.spawnProjectile(p.slot, p.angle, p.power, p.ammo, false);
      this.spawnProjectile(p.slot, p.angle + 6, p.power * 1.04, p.ammo, false);
      this.addFloater(p.x, GROUND_Y - 108, '🔱 三连散射!', '#c084fc', 18);
    } else {
      this.spawnProjectile(p.slot, p.angle, p.power, p.ammo, mega);
      if (mega) {
        this.addFloater(p.x, GROUND_Y - 108, '💥 巨无霸重击!', '#ef4444', 18);
      }
      if (skill === 'double') {
        this.pendingSecondShot = {
          owner: p.slot,
          delay: 0.36,
          angle: p.angle,
          power: p.power,
          ammo: p.ammo,
          mega: false,
        };
        this.addFloater(p.x, GROUND_Y - 108, '✌️ 二连砸!', '#38bdf8', 18);
      }
    }

    this.emitHud();
  }

  private spawnProjectile(
    owner: 0 | 1,
    angleDeg: number,
    power: number,
    ammo: AmmoId,
    mega: boolean
  ) {
    const p = this.players[owner];
    const dir = owner === 0 ? 1 : -1;
    const rad = (Math.max(10, Math.min(85, angleDeg)) * Math.PI) / 180;
    const speed = MIN_POWER_SPEED + Math.max(0.05, Math.min(1.08, power)) * (MAX_POWER_SPEED - MIN_POWER_SPEED);

    this.projectiles.push({
      owner,
      ammo,
      x: p.x + dir * 24,
      y: PLAYER_BASE_Y - 76,
      vx: dir * speed * Math.cos(rad),
      vy: -speed * Math.sin(rad),
      rot: 0,
      mega,
      age: 0,
      alive: true,
      trail: [],
    });
  }

  private prepareAITurn() {
    const ai = this.players[1];
    const target = this.players[0];
    this.aiTimer = 0.95;
    this.aiReady = false;

    // Heal if HP is low and has heal left
    if (ai.hp <= 42 && ai.skillUses.heal > 0 && Math.random() < 0.72) {
      ai.skillUses.heal -= 1;
      const before = ai.hp;
      ai.hp = Math.min(MAX_HP, ai.hp + 28);
      tossSfx.heal();
      this.setExpr(ai, EXPR.CELEBRATE, 1.0);
      this.addFloater(ai.x, GROUND_Y - 108, `🩹 偷吃辣条 +${ai.hp - before} HP`, '#4ade80', 18);
      this.burstParticles(ai.x, GROUND_Y - 60, '#4ade80', 14, 120);
      this.phase = 'resolve';
      this.resolveTimer = 0.95;
      this.emitHud();
      return;
    }

    // Pick ammo smartly
    const ammos: AmmoId[] = ['eraser', 'basketball', 'stinky_sock'];
    ai.ammo = ammos[Math.floor(Math.random() * ammos.length)];

    // Maybe activate offensive skill
    if (Math.random() < 0.35) {
      const avail = (['mega', 'double', 'triple'] as const).filter((s) => ai.skillUses[s] > 0);
      if (avail.length > 0) {
        ai.activeSkill = avail[Math.floor(Math.random() * avail.length)];
      }
    }

    // Simulate candidate trajectories to find best (angle, power) that clears wall and hits target
    const ammoDef = AMMOS[ai.ammo];
    let bestAngle = 52;
    let bestPower = 0.65;
    let bestDist = Infinity;

    for (let deg = 36; deg <= 72; deg += 4) {
      for (let pwr = 0.25; pwr <= 0.98; pwr += 0.04) {
        const dist = this.simulateTrajectoryError(1, deg, pwr, ammoDef, target.x, GROUND_Y - 56);
        if (dist < bestDist) {
          bestDist = dist;
          bestAngle = deg;
          bestPower = pwr;
        }
      }
    }

    // Add human-like inaccuracy based on difficulty
    const jitterAngle =
      this.difficulty === 'easy' ? 7 : this.difficulty === 'normal' ? 3.5 : 1.3;
    const jitterPower =
      this.difficulty === 'easy' ? 0.12 : this.difficulty === 'normal' ? 0.055 : 0.022;

    this.aiTargetAngle = Math.max(
      20,
      Math.min(80, Math.round(bestAngle + (Math.random() * 2 - 1) * jitterAngle))
    );
    this.aiTargetPower = Math.max(
      0.15,
      Math.min(0.98, bestPower + (Math.random() * 2 - 1) * jitterPower)
    );
    this.aiReady = true;
    ai.expr = EXPR.NERVOUS;
  }

  private simulateTrajectoryError(
    owner: 0 | 1,
    angleDeg: number,
    power: number,
    ammoDef: (typeof AMMOS)[AmmoId],
    tx: number,
    ty: number
  ): number {
    const dir = owner === 0 ? 1 : -1;
    const rad = (angleDeg * Math.PI) / 180;
    const speed = MIN_POWER_SPEED + power * (MAX_POWER_SPEED - MIN_POWER_SPEED);
    let x = this.players[owner].x + dir * 24;
    let y = PLAYER_BASE_Y - 76;
    let vx = dir * speed * Math.cos(rad);
    let vy = -speed * Math.sin(rad);

    const step = 0.03;
    let minD = Infinity;
    for (let t = 0; t < 4.0; t += step) {
      vx += this.wind * ammoDef.windScale * step;
      vy += GRAVITY * ammoDef.gravityScale * step;
      x += vx * step;
      y += vy * step;

      // Hit center wall -> disqualify
      if (
        x > WALL_X - WALL_W / 2 - 12 &&
        x < WALL_X + WALL_W / 2 + 12 &&
        y > GROUND_Y - WALL_H - 12
      ) {
        return 9999;
      }

      const d = Math.hypot(x - tx, y - ty);
      if (d < minD) minD = d;
      if (y >= GROUND_Y) break;
    }
    return minD;
  }

  private loop = (ts: number) => {
    if (!this.running) return;
    const dt = Math.min(0.04, (ts - this.lastTs) / 1000);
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
    if (this.shakeTimer > 0) this.shakeTimer -= dt;

    for (const p of this.players) {
      if (p.hurtShake > 0) p.hurtShake -= dt;
      if (p.exprTimer > 0) {
        p.exprTimer -= dt;
        if (p.exprTimer <= 0) p.expr = EXPR.SMILE;
      }
    }

    // Wind leaves
    for (const leaf of this.windLeaves) {
      leaf.x += (this.wind * 0.9 + (this.wind >= 0 ? 15 : -15)) * dt;
      leaf.y += Math.sin(this.elapsed * 2.5 + leaf.phase) * 18 * dt;
      if (leaf.x > CANVAS_W + 20) leaf.x = -20;
      if (leaf.x < -20) leaf.x = CANVAS_W + 20;
    }

    // Balloon movement
    if (this.balloon?.alive) {
      this.balloon.x += this.balloon.vx * dt;
      this.balloon.y += Math.sin(this.elapsed * 3) * 14 * dt;
      if (this.balloon.x < -60 || this.balloon.x > CANVAS_W + 60) {
        this.balloon = null;
      }
    }

    // Aim phase
    if (this.phase === 'aim') {
      const curr = this.players[this.turn];
      if (curr.isAI) {
        if (!this.aiReady) {
          this.prepareAITurn();
        } else {
          curr.angle += (this.aiTargetAngle - curr.angle) * Math.min(1, dt * 6);
          curr.power += (this.aiTargetPower - curr.power) * Math.min(1, dt * 6);
          this.aiTimer -= dt;
          if (this.aiTimer <= 0) {
            curr.angle = this.aiTargetAngle;
            curr.power = this.aiTargetPower;
            this.fireCurrentPlayer();
          }
        }
      } else {
        // Keyboard angle adjust
        if (this.keys.has('ArrowUp') || this.keys.has('KeyW')) {
          curr.angle = Math.min(82, curr.angle + 48 * dt);
        }
        if (this.keys.has('ArrowDown') || this.keys.has('KeyS')) {
          curr.angle = Math.max(15, curr.angle - 48 * dt);
        }
        // Power charge oscillation
        if (this.isCharging) {
          curr.power += this.chargeDir * dt * 1.15;
          if (curr.power >= 1) {
            curr.power = 1;
            this.chargeDir = -1;
          } else if (curr.power <= 0.08) {
            curr.power = 0.08;
            this.chargeDir = 1;
          }
          this.chargeTickCd -= dt;
          if (this.chargeTickCd <= 0) {
            this.chargeTickCd = 0.09;
            tossSfx.chargeTick(curr.power);
          }
        }
      }
    }

    // Flying phase
    if (this.phase === 'flying') {
      if (this.pendingSecondShot) {
        this.pendingSecondShot.delay -= dt;
        if (this.pendingSecondShot.delay <= 0) {
          const s = this.pendingSecondShot;
          this.pendingSecondShot = null;
          tossSfx.throw(s.mega);
          this.spawnProjectile(s.owner, s.angle, s.power, s.ammo, s.mega);
        }
      }

      this.updateProjectiles(dt);

      if (this.projectiles.length === 0 && !this.pendingSecondShot) {
        // Check KO
        if (this.players[0].hp <= 0 || this.players[1].hp <= 0) {
          this.finishGame();
          return;
        }
        this.phase = 'resolve';
        this.resolveTimer = 0.75;
      }
    }

    // Resolve phase -> next turn
    if (this.phase === 'resolve') {
      this.resolveTimer -= dt;
      if (this.resolveTimer <= 0) {
        this.nextTurn();
      }
    }

    this.updateParticles(dt);

    this.hudTimer += dt;
    if (this.hudTimer >= 0.08) {
      this.hudTimer = 0;
      this.emitHud();
    }
  }

  private updateProjectiles(dt: number) {
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const pr = this.projectiles[i];
      const ammoDef = AMMOS[pr.ammo];
      const rad = ammoDef.radius * (pr.mega ? 1.85 : 1);

      pr.age += dt;
      pr.vx += this.wind * ammoDef.windScale * dt;
      pr.vy += GRAVITY * ammoDef.gravityScale * dt;
      pr.x += pr.vx * dt;
      pr.y += pr.vy * dt;
      pr.rot += (pr.vx >= 0 ? 1 : -1) * dt * 11;

      pr.trail.push({ x: pr.x, y: pr.y });
      if (pr.trail.length > 26) pr.trail.shift();

      // Check balloon hit
      if (this.balloon?.alive && Math.hypot(pr.x - this.balloon.x, pr.y - this.balloon.y) < rad + 26) {
        this.balloon.alive = false;
        tossSfx.balloonPop();
        const ownerP = this.players[pr.owner];
        if (this.balloon.reward === 'heal') {
          ownerP.hp = Math.min(MAX_HP, ownerP.hp + 20);
          this.addFloater(this.balloon.x, this.balloon.y, '🎈 补给气球! +20 HP', '#4ade80', 18);
        } else {
          ownerP.skillUses.mega += 1;
          this.addFloater(this.balloon.x, this.balloon.y, '🎈 补给气球! 巨无霸+1', '#fde047', 18);
        }
        this.burstParticles(this.balloon.x, this.balloon.y, '#fde047', 16, 160);
      }

      // Check player hits
      let hit = false;
      for (const target of this.players) {
        if (target.slot === pr.owner && pr.age < 0.32) continue;

        const headDist = Math.hypot(pr.x - target.x, pr.y - (PLAYER_BASE_Y - 74));
        const bodyDist = Math.hypot(pr.x - target.x, pr.y - (PLAYER_BASE_Y - 34));

        if (headDist < rad + 26 || bodyDist < rad + 25) {
          hit = true;
          const isHeadshot = headDist < rad + 26;
          const isSelf = target.slot === pr.owner;
          const dmg = Math.round(
            ammoDef.damage * (pr.mega ? 1.65 : 1) * (isHeadshot ? 1.35 : 1)
          );

          target.hp = Math.max(0, target.hp - dmg);
          target.hurtShake = 0.45;
          this.shakeTimer = pr.mega || isHeadshot ? 0.35 : 0.18;

          const attacker = this.players[pr.owner];
          const other = this.players[target.slot === 0 ? 1 : 0];

          if (isSelf) {
            attacker.selfHits += 1;
            tossSfx.selfHit();
            this.setExpr(target, EXPR.SAD, 1.4);
            this.setExpr(other, EXPR.LAUGH, 1.4);
            this.addFloater(target.x, GROUND_Y - 122, `😂 砸自己脸上了! -${dmg}`, '#fb7185', 20);
          } else {
            attacker.hits += 1;
            if (isHeadshot) attacker.crits += 1;
            tossSfx.hit(isHeadshot || pr.mega);
            this.setExpr(target, isHeadshot ? EXPR.SURPRISE : EXPR.ANGRY, 1.3);
            this.setExpr(attacker, isHeadshot ? EXPR.CELEBRATE : EXPR.LAUGH, 1.3);
            this.addFloater(
              target.x,
              GROUND_Y - 120,
              `${isHeadshot ? '💥 爆头暴击! ' : ''}-${dmg}`,
              isHeadshot ? '#fde047' : '#ef4444',
              isHeadshot ? 22 : 19
            );
          }

          this.burstParticles(pr.x, pr.y, ammoDef.color, pr.mega ? 26 : 16, pr.mega ? 210 : 150);
          break;
        }
      }

      if (hit) {
        pr.alive = false;
      } else if (
        // Center wall collision
        pr.x + rad > WALL_X - WALL_W / 2 &&
        pr.x - rad < WALL_X + WALL_W / 2 &&
        pr.y + rad > GROUND_Y - WALL_H
      ) {
        pr.alive = false;
        tossSfx.wallThud();
        this.burstParticles(pr.x, pr.y, '#cbd5e1', 10, 110);
        this.addFloater(pr.x, pr.y - 16, '砰！撞墙了', '#cbd5e1', 15);
      } else if (pr.y + rad >= GROUND_Y) {
        pr.alive = false;
        tossSfx.wallThud();
        this.burstParticles(pr.x, GROUND_Y - 4, ammoDef.color, 10, 110);
      } else if (pr.x < -160 || pr.x > CANVAS_W + 160 || pr.y > CANVAS_H + 80) {
        pr.alive = false;
      }

      if (!pr.alive) {
        this.projectiles.splice(i, 1);
      }
    }
  }

  private nextTurn() {
    this.turn = this.turn === 0 ? 1 : 0;
    if (this.turn === 0) this.turnNumber += 1;
    this.phase = 'aim';
    this.aiReady = false;
    this.isCharging = false;
    this.dragging = false;
    this.rollWind();

    // Maybe spawn a supply balloon in the sky
    if (!this.balloon && Math.random() < 0.45) {
      const fromLeft = Math.random() < 0.5;
      this.balloon = {
        x: fromLeft ? -30 : CANVAS_W + 30,
        y: 115 + Math.random() * 75,
        vx: (fromLeft ? 1 : -1) * (48 + Math.random() * 25),
        reward: Math.random() < 0.55 ? 'heal' : 'skill',
        alive: true,
      };
    }

    const curr = this.players[this.turn];
    this.banner = `🎯 轮到 ${curr.char.name}（${curr.slot === 0 ? '1P' : curr.isAI ? 'AI' : '2P'}）出招！`;
    this.bannerTimer = 1.8;
    this.emitHud();
  }

  private updateParticles(dt: number) {
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vy += 320 * dt;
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
    this.phase = 'gameover';
    this.running = false;
    cancelAnimationFrame(this.rafId);
    tossSfx.victory();

    const winnerSlot: 0 | 1 = this.players[0].hp > this.players[1].hp ? 0 : 1;
    const loserSlot: 0 | 1 = winnerSlot === 0 ? 1 : 0;

    this.onGameOver({
      winnerSlot,
      winner: this.players[winnerSlot].char,
      loser: this.players[loserSlot].char,
      turns: this.turnNumber,
      hits: [this.players[0].hits, this.players[1].hits],
      crits: [this.players[0].crits, this.players[1].crits],
      selfHits: [this.players[0].selfHits, this.players[1].selfHits],
      mode: this.mode,
      difficulty: this.difficulty,
    });
  }

  private emitHud() {
    this.onHud({
      turn: this.turn,
      turnNumber: this.turnNumber,
      phase: this.phase,
      wind: this.wind,
      isCharging: this.isCharging || this.dragging,
      banner: this.banner,
      players: [this.toPlayerHud(this.players[0]), this.toPlayerHud(this.players[1])],
    });
  }

  private toPlayerHud(p: PlayerState): TossPlayerHud {
    return {
      slot: p.slot,
      char: p.char,
      isAI: p.isAI,
      hp: p.hp,
      maxHp: MAX_HP,
      angle: Math.round(p.angle),
      power: Math.round(p.power * 100),
      ammo: p.ammo,
      activeSkill: p.activeSkill,
      skillUses: { ...p.skillUses },
    };
  }

  // ==================== RENDERING ====================

  private render() {
    const ctx = this.ctx;
    const cw = this.canvas.width;
    const ch = this.canvas.height;
    if (!cw || !ch) return;

    const scale = Math.min(cw / CANVAS_W, ch / CANVAS_H);
    const ox = (cw - CANVAS_W * scale) / 2;
    const oy = (ch - CANVAS_H * scale) / 2;
    this.renderScale = scale;
    this.renderOx = ox;
    this.renderOy = oy;

    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';

    // Full-bleed sky & ground fill across entire canvas so no black bars ever show
    const fullGroundY = oy + GROUND_Y * scale;
    const fullSky = ctx.createLinearGradient(0, 0, 0, Math.max(1, fullGroundY));
    fullSky.addColorStop(0, '#0ea5e9');
    fullSky.addColorStop(0.55, '#7dd3fc');
    fullSky.addColorStop(1, '#fef3c7');
    ctx.fillStyle = fullSky;
    ctx.fillRect(0, 0, cw, Math.max(0, fullGroundY));
    ctx.fillStyle = '#4ade80';
    ctx.fillRect(0, fullGroundY, cw, 14 * scale);
    ctx.fillStyle = '#d97706';
    ctx.fillRect(0, fullGroundY + 14 * scale, cw, Math.max(0, ch - fullGroundY - 14 * scale));

    ctx.save();
    ctx.translate(ox, oy);
    ctx.scale(scale, scale);

    if (this.shakeTimer > 0) {
      const m = 8 * (this.shakeTimer / 0.35);
      ctx.translate((Math.random() - 0.5) * m, (Math.random() - 0.5) * m);
    }

    // Campus courtyard sky background
    const sky = ctx.createLinearGradient(0, 0, 0, GROUND_Y);
    sky.addColorStop(0, '#0ea5e9');
    sky.addColorStop(0.55, '#7dd3fc');
    sky.addColorStop(1, '#fef3c7');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, CANVAS_W, GROUND_Y);

    // Clouds
    ctx.fillStyle = 'rgba(255, 255, 255, 0.72)';
    const cloudDrift = (this.elapsed * this.wind * 0.08) % (CANVAS_W + 200);
    [140, 480, 820].forEach((cx, idx) => {
      const x = ((cx + cloudDrift + CANVAS_W + 200) % (CANVAS_W + 200)) - 100;
      const y = 78 + (idx % 2) * 34;
      ctx.beginPath();
      ctx.arc(x, y, 26, 0, Math.PI * 2);
      ctx.arc(x + 24, y - 8, 32, 0, Math.PI * 2);
      ctx.arc(x + 52, y, 24, 0, Math.PI * 2);
      ctx.fill();
    });

    // Wind leaves / chalk dust
    ctx.fillStyle = 'rgba(255, 255, 255, 0.65)';
    for (const leaf of this.windLeaves) {
      ctx.beginPath();
      ctx.ellipse(leaf.x, leaf.y, leaf.size * 1.4, leaf.size * 0.65, 0.3, 0, Math.PI * 2);
      ctx.fill();
    }

    // Ground courtyard
    ctx.fillStyle = '#4ade80';
    ctx.fillRect(0, GROUND_Y, CANVAS_W, 14);
    ctx.fillStyle = '#d97706';
    ctx.fillRect(0, GROUND_Y + 14, CANVAS_W, CANVAS_H - GROUND_Y - 14);
    ctx.fillStyle = '#15803d';
    ctx.fillRect(0, GROUND_Y - 2, CANVAS_W, 4);

    // Center school divider wall (stacked desks + books!)
    this.drawCenterWall(ctx);

    // Floating supply balloon
    if (this.balloon?.alive) {
      this.drawBalloon(ctx, this.balloon);
    }

    // Draw aim trajectory preview for active human player
    if (this.phase === 'aim' && !this.players[this.turn].isAI) {
      this.drawAimPreview(ctx, this.players[this.turn]);
    }

    // Draw both players
    this.drawPlayer(ctx, this.players[0]);
    this.drawPlayer(ctx, this.players[1]);

    // Draw projectiles & trails
    for (const pr of this.projectiles) {
      this.drawProjectile(ctx, pr);
    }

    // Particles
    for (const p of this.particles) {
      ctx.save();
      ctx.globalAlpha = Math.max(0, p.life / p.maxLife);
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // Floaters
    for (const f of this.floaters) {
      ctx.save();
      ctx.globalAlpha = Math.min(1, (f.life / f.maxLife) * 1.3);
      ctx.font = `900 ${f.size}px system-ui, sans-serif`;
      ctx.textAlign = 'center';
      ctx.lineWidth = 4;
      ctx.strokeStyle = 'rgba(15, 23, 42, 0.9)';
      ctx.strokeText(f.text, f.x, f.y);
      ctx.fillStyle = f.color;
      ctx.fillText(f.text, f.x, f.y);
      ctx.restore();
    }

    ctx.restore();
  }

  private drawCenterWall(ctx: CanvasRenderingContext2D) {
    const x = WALL_X - WALL_W / 2;
    const y = GROUND_Y - WALL_H;

    // Stacked brick/desk fortress wall
    ctx.fillStyle = '#92400e';
    ctx.strokeStyle = '#451a03';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.roundRect(x, y, WALL_W, WALL_H, [10, 10, 0, 0]);
    ctx.fill();
    ctx.stroke();

    // Horizontal desk tiers
    ctx.strokeStyle = 'rgba(254, 243, 199, 0.35)';
    ctx.lineWidth = 2;
    for (let ty = y + 36; ty < GROUND_Y; ty += 36) {
      ctx.beginPath();
      ctx.moveTo(x + 4, ty);
      ctx.lineTo(x + WALL_W - 4, ty);
      ctx.stroke();
    }

    // Cute chalkboard plaque on wall
    ctx.fillStyle = '#065f46';
    ctx.fillRect(x + 8, y + 14, WALL_W - 16, 48);
    ctx.strokeStyle = '#fbbf24';
    ctx.lineWidth = 2;
    ctx.strokeRect(x + 8, y + 14, WALL_W - 16, 48);
    ctx.font = '900 13px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffffff';
    ctx.fillText('三八', WALL_X, y + 35);
    ctx.fillText('高墙', WALL_X, y + 53);
  }

  private drawBalloon(ctx: CanvasRenderingContext2D, b: Balloon) {
    ctx.save();
    // String
    ctx.strokeStyle = '#f8fafc';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(b.x, b.y + 24);
    ctx.lineTo(b.x, b.y + 52);
    ctx.stroke();

    // Balloon body
    ctx.fillStyle = b.reward === 'heal' ? '#ef4444' : '#f59e0b';
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.ellipse(b.x, b.y, 24, 28, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.font = '22px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(b.reward === 'heal' ? '❤️' : '💥', b.x, b.y);
    ctx.restore();
  }

  private drawAimPreview(ctx: CanvasRenderingContext2D, p: PlayerState) {
    const dir = p.slot === 0 ? 1 : -1;
    const rad = (p.angle * Math.PI) / 180;
    const speed = MIN_POWER_SPEED + p.power * (MAX_POWER_SPEED - MIN_POWER_SPEED);
    const ammoDef = AMMOS[p.ammo];

    let x = p.x + dir * 24;
    let y = PLAYER_BASE_Y - 76;
    let vx = dir * speed * Math.cos(rad);
    let vy = -speed * Math.sin(rad);

    // Draw short dotted arc preview (first ~0.55s so players still need skill & wind judgment!)
    ctx.save();
    const step = 0.045;
    for (let i = 0; i < 12; i++) {
      vx += this.wind * ammoDef.windScale * step;
      vy += GRAVITY * ammoDef.gravityScale * step;
      x += vx * step;
      y += vy * step;
      ctx.fillStyle = p.slot === 0 ? 'rgba(56, 189, 248, 0.9)' : 'rgba(251, 113, 133, 0.9)';
      ctx.globalAlpha = 1 - i / 13;
      ctx.beginPath();
      ctx.arc(x, y, 5.5 - i * 0.25, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();

    // Angle & power tag near thrower
    ctx.save();
    ctx.fillStyle = 'rgba(15, 23, 42, 0.82)';
    ctx.beginPath();
    ctx.roundRect(p.x - 52, GROUND_Y - 144, 104, 26, 8);
    ctx.fill();
    ctx.font = '900 13px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = '#fde047';
    ctx.fillText(`${Math.round(p.angle)}° · ${Math.round(p.power * 100)}%`, p.x, GROUND_Y - 127);
    ctx.restore();
  }

  private drawPlayer(ctx: CanvasRenderingContext2D, p: PlayerState) {
    const shakeX = p.hurtShake > 0 ? Math.sin(this.elapsed * 55) * 6 : 0;
    const x = p.x + shakeX;
    const y = PLAYER_BASE_Y;
    const isActiveTurn = this.phase === 'aim' && this.turn === p.slot;

    ctx.save();
    // Active turn spotlight ring
    if (isActiveTurn) {
      const pulse = 1 + Math.sin(this.elapsed * 6) * 0.08;
      ctx.strokeStyle = p.slot === 0 ? '#38bdf8' : '#fb7185';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.ellipse(x, y + 2, 36 * pulse, 12 * pulse, 0, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Small desk platform under player
    ctx.fillStyle = '#b45309';
    ctx.fillRect(x - 32, y - 10, 64, 12);

    // Body
    ctx.fillStyle = p.char.jerseyColor;
    ctx.beginPath();
    ctx.roundRect(x - 18, y - 52, 36, 42, 10);
    ctx.fill();
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 2.5;
    ctx.stroke();

    // Big Head Portrait
    this.drawHead(ctx, p.char.id, p.expr, x, y - 74, 29);

    // Held ammo preview in hand when aiming
    if (isActiveTurn) {
      const dir = p.slot === 0 ? 1 : -1;
      ctx.font = p.activeSkill === 'mega' ? '34px system-ui, sans-serif' : '24px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(AMMOS[p.ammo].emoji, x + dir * 28, y - 58);
    }

    // Nameplate under feet
    ctx.fillStyle = 'rgba(15, 23, 42, 0.82)';
    ctx.beginPath();
    ctx.roundRect(x - 42, y + 10, 84, 22, 8);
    ctx.fill();
    ctx.font = '900 12px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = p.slot === 0 ? '#38bdf8' : '#fb7185';
    ctx.fillText(`${p.slot === 0 ? '1P' : p.isAI ? 'AI' : '2P'} ${p.char.name}`, x, y + 25);

    ctx.restore();
  }

  private drawProjectile(ctx: CanvasRenderingContext2D, pr: Projectile) {
    const ammoDef = AMMOS[pr.ammo];

    // Trail
    for (let i = 0; i < pr.trail.length; i++) {
      const pt = pr.trail[i];
      ctx.save();
      ctx.globalAlpha = (i / pr.trail.length) * 0.55;
      ctx.fillStyle = ammoDef.color;
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, (pr.mega ? 10 : 5) * (i / pr.trail.length), 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    ctx.save();
    ctx.translate(pr.x, pr.y);
    ctx.rotate(pr.rot);
    ctx.font = `${pr.mega ? 54 : 32}px system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(ammoDef.emoji, 0, 0);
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
      ctx.drawImage(
        img,
        (idx % cols) * sw,
        Math.floor(idx / cols) * sh,
        sw,
        sh,
        x - radius,
        y - radius,
        radius * 2,
        radius * 2
      );
    } else {
      ctx.fillStyle = '#fde68a';
      ctx.fill();
    }
    ctx.restore();

    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, Math.PI * 2);
    ctx.stroke();
  }
}
