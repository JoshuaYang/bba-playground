import type { CharacterConfig } from '../../../types.ts';
import { rushSfx } from './audio.ts';
import {
  CANVAS_H,
  CANVAS_W,
  EXPR,
  GROUND_Y,
  OBSTACLE_META,
  POWERUP_IDS,
  POWERUPS,
  TRACK_DISTANCES,
  type ObstacleKind,
  type PowerupId,
  type RushPlayersMode,
  type RushTrackLength,
} from './config.ts';

export interface RushAssets {
  roster: CharacterConfig[];
  heads: Map<string, HTMLImageElement>;
}

export interface RunnerHudInfo {
  id: string;
  name: string;
  isHuman: boolean;
  slotLabel: string; // '1P' | '2P' | 'AI'
  color: string;
  progress: number; // 0..1
  item: PowerupId | null;
  hasShield: boolean;
  sprintMeter: number; // 0..100
  rank: number;
  finished: boolean;
}

export interface RushHudSnapshot {
  elapsed: number;
  trackMeters: number;
  runners: RunnerHudInfo[];
  banner: string | null;
  winnerName: string | null;
}

export interface RushRankingEntry {
  rank: number;
  char: CharacterConfig;
  slotLabel: string;
  isHuman: boolean;
  finishTime: number | null;
  distanceMeters: number;
  itemsUsed: number;
  tripsHit: number;
}

export interface RushResult {
  rankings: RushRankingEntry[];
  winner: RushRankingEntry;
  trackLength: RushTrackLength;
  playersMode: RushPlayersMode;
  totalTime: number;
}

interface Runner {
  index: number;
  char: CharacterConfig;
  isHuman: boolean;
  humanSlot: 0 | 1 | -1;
  slotLabel: string;
  color: string;
  laneOffsetY: number;

  x: number;
  y: number; // height above GROUND_Y (0 = on ground, positive = up)
  vy: number;
  speed: number;
  baseSpeed: number;
  jumpsLeft: number;
  slideTimer: number;
  tripTimer: number;
  spicyTimer: number;
  freezeTimer: number;
  sprintTimer: number;
  sprintMeter: number;
  hasShield: boolean;
  item: PowerupId | null;

  expr: number;
  exprTimer: number;
  runPhase: number;
  spinAngle: number;
  aiThinkCd: number;

  finished: boolean;
  finishTime: number | null;
  knockingDoor: boolean;
  knockCd: number;
  itemsUsed: number;
  tripsHit: number;
}

interface WorldObstacle {
  id: number;
  kind: ObstacleKind;
  x: number;
  w: number;
  h: number;
  yOffset: number;
  ownerIndex: number; // -1 for map obstacle, runner index for thrown banana
  consumedBy: Set<number>;
  alive: boolean;
}

interface Projectile {
  id: number;
  ownerIndex: number;
  x: number;
  y: number; // above GROUND_Y
  vx: number;
  rot: number;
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

const GRAVITY = 2250;
const JUMP_VEL = 790;
const DOUBLE_JUMP_VEL = 720;
const BASE_RUN_SPEED = 395;
const RUNNER_STAND_H = 74;
const RUNNER_SLIDE_H = 38;
const RUNNER_W = 42;

export class RushEngine {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private assets: RushAssets;
  private onHud: (hud: RushHudSnapshot) => void;
  private onGameOver: (res: RushResult) => void;

  private playersMode: RushPlayersMode = '1p';
  private trackLength: RushTrackLength = 'short';
  private trackPixels = TRACK_DISTANCES.short.pixels;
  private trackMeters = TRACK_DISTANCES.short.meters;

  private runners: Runner[] = [];
  private obstacles: WorldObstacle[] = [];
  private projectiles: Projectile[] = [];
  private particles: Particle[] = [];
  private floaters: Floater[] = [];

  private keys = new Set<string>();
  private rafId = 0;
  private lastTs = 0;
  private running = false;
  private paused = false;

  private elapsed = 0;
  private countdown = 0; // brief "叮铃铃！" start burst
  private camX = 0;
  private viewW = CANVAS_W;
  private shakeTimer = 0;
  private hudTimer = 0;
  private nextEntityId = 1;

  private winnerRunner: Runner | null = null;
  private finishSceneTimer = 0;
  private banner: string | null = null;
  private bannerTimer = 0;

  private keyDownHandler: (e: KeyboardEvent) => void;
  private keyUpHandler: (e: KeyboardEvent) => void;

  constructor(
    canvas: HTMLCanvasElement,
    assets: RushAssets,
    callbacks: {
      onHud: (hud: RushHudSnapshot) => void;
      onGameOver: (res: RushResult) => void;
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
      if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Enter'].includes(code)) {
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
    playersMode: RushPlayersMode;
    trackLength: RushTrackLength;
    p1CharId: string;
    p2CharId: string;
  }) {
    this.playersMode = opts.playersMode;
    this.trackLength = opts.trackLength;
    this.trackPixels = TRACK_DISTANCES[opts.trackLength].pixels;
    this.trackMeters = TRACK_DISTANCES[opts.trackLength].meters;

    this.obstacles = [];
    this.projectiles = [];
    this.particles = [];
    this.floaters = [];
    this.elapsed = 0;
    this.countdown = 0.85;
    this.camX = 0;
    this.shakeTimer = 0;
    this.winnerRunner = null;
    this.finishSceneTimer = 0;
    this.banner = '🔔 下课铃响！全速冲向唯一的空隔间！';
    this.bannerTimer = 2.5;

    // Build 4 runners
    const roster = this.assets.roster;
    const p1 = roster.find((c) => c.id === opts.p1CharId) || roster[0];
    const p2 = roster.find((c) => c.id === opts.p2CharId) || roster[1] || roster[0];

    const pickedChars: CharacterConfig[] = [p1];
    if (opts.playersMode === '2p') pickedChars.push(p2);

    const remaining = roster.filter((c) => !pickedChars.some((p) => p.id === c.id));
    while (pickedChars.length < 4) {
      const next =
        remaining.shift() || roster[pickedChars.length % roster.length];
      pickedChars.push(next);
    }

    const slotColors = ['#38bdf8', '#fb7185', '#a78bfa', '#34d399'];
    const laneOffsets = [-8, -2, 4, 10];

    this.runners = pickedChars.map((char, idx) => {
      const isHuman = idx === 0 || (opts.playersMode === '2p' && idx === 1);
      const humanSlot: 0 | 1 | -1 = idx === 0 ? 0 : isHuman ? 1 : -1;
      return {
        index: idx,
        char,
        isHuman,
        humanSlot,
        slotLabel: humanSlot === 0 ? '1P' : humanSlot === 1 ? '2P' : 'AI',
        color: slotColors[idx],
        laneOffsetY: laneOffsets[idx],
        x: 190 - idx * 14,
        y: 0,
        vy: 0,
        speed: 0,
        baseSpeed: BASE_RUN_SPEED + (isHuman ? 4 : Math.random() * 8 - 3),
        jumpsLeft: 2,
        slideTimer: 0,
        tripTimer: 0,
        spicyTimer: 0,
        freezeTimer: 0,
        sprintTimer: 0,
        sprintMeter: 100,
        hasShield: false,
        item: null,
        expr: EXPR.NERVOUS,
        exprTimer: 0,
        runPhase: idx * 1.4,
        spinAngle: 0,
        aiThinkCd: 0.2 + Math.random() * 0.3,
        finished: false,
        finishTime: null,
        knockingDoor: false,
        knockCd: 0,
        itemsUsed: 0,
        tripsHit: 0,
      };
    });

    this.generateTrack();
    rushSfx.schoolBell();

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
    if (h > 0) {
      this.viewW = Math.max(CANVAS_W * 0.75, (w / h) * CANVAS_H);
    }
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
  }

  private generateTrack() {
    let cursorX = 820;
    const endBuffer = this.trackPixels - 650;

    while (cursorX < endBuffer) {
      const progress = cursorX / this.trackPixels;
      const roll = Math.random();

      if (roll < 0.16) {
        // Item box floating above a boost or open stretch
        this.spawnObstacle('box', cursorX);
        if (Math.random() < 0.45) {
          this.spawnObstacle('boost', cursorX + 120);
        }
      } else if (roll < 0.27) {
        this.spawnObstacle('boost', cursorX);
      } else if (roll < 0.48) {
        this.spawnObstacle('chalk', cursorX);
      } else if (roll < 0.67) {
        this.spawnObstacle('bucket', cursorX);
      } else if (roll < 0.84) {
        this.spawnObstacle('banana', cursorX);
      } else {
        this.spawnObstacle('desk', cursorX);
      }

      // Spacing tightens slightly as you near the toilet
      const minGap = 310 - progress * 55;
      const maxGap = 500 - progress * 75;
      cursorX += minGap + Math.random() * (maxGap - minGap);
    }
  }

  private spawnObstacle(kind: ObstacleKind, x: number, ownerIndex = -1) {
    const meta = OBSTACLE_META[kind];
    this.obstacles.push({
      id: this.nextEntityId++,
      kind,
      x,
      w: meta.w,
      h: meta.h,
      yOffset: meta.yOffset,
      ownerIndex,
      consumedBy: new Set(),
      alive: true,
    });
  }

  private handleKeyPress(code: string) {
    if (this.countdown > 0) return;

    const p1 = this.runners[0];
    const p2 = this.playersMode === '2p' ? this.runners[1] : null;

    // 1P Jump: W / Space (and ArrowUp in 1P mode)
    if (
      code === 'KeyW' ||
      code === 'Space' ||
      (this.playersMode === '1p' && code === 'ArrowUp')
    ) {
      if (p1) this.doJump(p1);
    }
    // 1P Slide / Fast-fall: S (and ArrowDown in 1P mode)
    if (code === 'KeyS' || (this.playersMode === '1p' && code === 'ArrowDown')) {
      if (p1) this.doSlide(p1);
    }
    // 1P Use Item / Sprint: D / F (and ArrowRight / Enter in 1P mode)
    if (
      code === 'KeyD' ||
      code === 'KeyF' ||
      (this.playersMode === '1p' && (code === 'ArrowRight' || code === 'Enter'))
    ) {
      if (p1) this.doAction(p1);
    }

    // 2P Controls
    if (p2) {
      if (code === 'ArrowUp') this.doJump(p2);
      if (code === 'ArrowDown') this.doSlide(p2);
      if (code === 'ArrowRight' || code === 'Enter' || code === 'KeyK') {
        this.doAction(p2);
      }
    }
  }

  private setExpr(r: Runner, expr: number, duration = 0.8) {
    r.expr = expr;
    r.exprTimer = duration;
  }

  private addFloater(x: number, y: number, text: string, color: string, size = 18) {
    this.floaters.push({ x, y, text, color, life: 1.0, maxLife: 1.0, size });
  }

  private burstParticles(x: number, y: number, color: string, count = 10, speed = 150) {
    for (let i = 0; i < count; i++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = speed * (0.35 + Math.random() * 0.85);
      this.particles.push({
        x,
        y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd - 45,
        color,
        size: 3 + Math.random() * 4.5,
        life: 0.4 + Math.random() * 0.35,
        maxLife: 0.75,
      });
    }
  }

  private doJump(r: Runner) {
    if (r.finished || r.knockingDoor || r.tripTimer > 0) return;
    if (r.jumpsLeft <= 0) return;

    const isDouble = r.jumpsLeft === 1;
    r.vy = isDouble ? DOUBLE_JUMP_VEL : JUMP_VEL;
    r.jumpsLeft -= 1;
    r.slideTimer = 0;
    if (r.isHuman) rushSfx.jump(isDouble);
    this.burstParticles(r.x, GROUND_Y - r.y, '#f8fafc', isDouble ? 9 : 5, 95);
    if (isDouble) this.setExpr(r, EXPR.COOL, 0.45);
  }

  private doSlide(r: Runner) {
    if (r.finished || r.knockingDoor || r.tripTimer > 0) return;
    if (r.y > 6) {
      // Fast-fall slam!
      r.vy = Math.min(r.vy, -950);
      r.slideTimer = 0.42;
    } else {
      r.slideTimer = 0.56;
      if (r.isHuman) rushSfx.slide();
      this.burstParticles(r.x - 16, GROUND_Y, '#cbd5e1', 5, 80);
    }
  }

  private doAction(r: Runner) {
    if (r.finished || r.knockingDoor || r.tripTimer > 0) return;

    // Use item if holding one
    if (r.item) {
      const item = r.item;
      r.item = null;
      r.itemsUsed += 1;

      if (item === 'banana') {
        this.spawnObstacle('banana', r.x - 52, r.index);
        this.spawnObstacle('banana', r.x - 110, r.index);
        rushSfx.throwItem();
        this.setExpr(r, EXPR.LAUGH, 0.8);
        this.addFloater(r.x, GROUND_Y - r.y - 82, '🍌 丢出香蕉皮!', '#facc15', 16);
      } else if (item === 'bag') {
        this.projectiles.push({
          id: this.nextEntityId++,
          ownerIndex: r.index,
          x: r.x + 28,
          y: Math.max(24, r.y + 34),
          vx: r.speed + 520,
          rot: 0,
          alive: true,
        });
        rushSfx.throwItem();
        this.setExpr(r, EXPR.SHOUT, 0.7);
        this.addFloater(r.x, GROUND_Y - r.y - 82, '🎒 吃我一记书包!', '#38bdf8', 16);
      } else if (item === 'spicy') {
        r.spicyTimer = 2.6;
        r.freezeTimer = 0;
        rushSfx.spicy();
        this.setExpr(r, EXPR.SHOUT, 1.5);
        this.addFloater(r.x, GROUND_Y - r.y - 86, '🌶️ 魔鬼辣条狂飙!', '#ef4444', 18);
        this.burstParticles(r.x, GROUND_Y - r.y - 30, '#f97316', 18, 170);
      } else if (item === 'ice') {
        rushSfx.freeze();
        this.setExpr(r, EXPR.COOL, 0.9);
        this.addFloater(r.x, GROUND_Y - r.y - 86, '🧊 冰镇全场!', '#67e8f9', 18);
        for (const other of this.runners) {
          if (other.index === r.index || other.finished) continue;
          if (other.hasShield) {
            other.hasShield = false;
            rushSfx.shieldBreak();
            this.addFloater(other.x, GROUND_Y - other.y - 80, '🧻 卷纸挡住了!', '#f8fafc', 15);
          } else if (other.spicyTimer <= 0) {
            other.freezeTimer = 1.45;
            this.setExpr(other, EXPR.SURPRISE, 1.2);
            this.burstParticles(other.x, GROUND_Y - other.y - 30, '#67e8f9', 12, 120);
          }
        }
      } else if (item === 'shield') {
        r.hasShield = true;
        rushSfx.pickup();
        this.setExpr(r, EXPR.WINK, 0.8);
        this.addFloater(r.x, GROUND_Y - r.y - 82, '🧻 卷纸护体!', '#f8fafc', 16);
      }
      return;
    }

    // No item -> Sprint burst if meter >= 50
    if (r.sprintMeter >= 50 && r.sprintTimer <= 0) {
      r.sprintMeter -= 50;
      r.sprintTimer = 0.7;
      if (r.isHuman) rushSfx.boost();
      this.setExpr(r, EXPR.SHOUT, 0.7);
      this.addFloater(r.x, GROUND_Y - r.y - 80, '💨 憋不住冲刺!', '#fbbf24', 16);
      this.burstParticles(r.x - 15, GROUND_Y - r.y - 20, '#fbbf24', 10, 130);
    }
  }

  private tripRunner(r: Runner, msg: string, expr: number = EXPR.SURPRISE) {
    if (r.spicyTimer > 0) {
      // Smash through obstacle!
      this.burstParticles(r.x + 20, GROUND_Y - r.y - 25, '#f97316', 12, 160);
      return;
    }
    if (r.hasShield) {
      r.hasShield = false;
      rushSfx.shieldBreak();
      this.addFloater(r.x, GROUND_Y - r.y - 82, '🧻 卷纸护盾抵消!', '#f8fafc', 16);
      this.burstParticles(r.x, GROUND_Y - r.y - 30, '#f8fafc', 12, 130);
      return;
    }
    if (r.tripTimer > 0) return;

    r.tripTimer = 0.95;
    r.tripsHit += 1;
    r.speed *= 0.32;
    r.vy = Math.max(r.vy, 280);
    r.spinAngle = 0;
    this.setExpr(r, expr, 1.0);
    if (r.isHuman) {
      rushSfx.trip();
      this.shakeTimer = 0.22;
    }
    this.addFloater(r.x, GROUND_Y - r.y - 82, msg, '#fb7185', 17);
    this.burstParticles(r.x, GROUND_Y - r.y - 20, '#fbbf24', 10, 130);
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
    if (this.bannerTimer > 0) {
      this.bannerTimer -= dt;
      if (this.bannerTimer <= 0) this.banner = null;
    }
    if (this.shakeTimer > 0) this.shakeTimer -= dt;

    if (this.countdown > 0) {
      this.countdown -= dt;
      return;
    }

    this.elapsed += dt;

    // Leader X for rubber-banding & camera
    const leaderX = Math.max(...this.runners.map((r) => r.x));

    for (const r of this.runners) {
      this.updateRunner(r, dt, leaderX);
    }

    this.updateProjectiles(dt);
    this.updateParticles(dt);
    this.updateCamera(dt);

    // Finish scene countdown after winner locks the toilet door
    if (this.winnerRunner) {
      this.finishSceneTimer -= dt;
      if (this.finishSceneTimer <= 0) {
        this.finishGame();
        return;
      }
    }

    this.hudTimer += dt;
    if (this.hudTimer >= 0.08) {
      this.hudTimer = 0;
      this.emitHud();
    }
  }

  private updateRunner(r: Runner, dt: number, leaderX: number) {
    if (r.exprTimer > 0) {
      r.exprTimer -= dt;
      if (r.exprTimer <= 0 && !r.finished && !r.knockingDoor) {
        r.expr = r.x / this.trackPixels > 0.72 ? EXPR.NERVOUS : EXPR.SMILE;
      }
    }

    // Winner inside toilet stall
    if (r.finished && this.winnerRunner === r) {
      r.expr = EXPR.CELEBRATE;
      return;
    }

    // Losers slamming & knocking on locked toilet door
    if (r.knockingDoor) {
      r.expr = r.index % 2 === 0 ? EXPR.ANGRY : EXPR.SAD;
      r.knockCd -= dt;
      if (r.knockCd <= 0) {
        r.knockCd = 0.45 + Math.random() * 0.35;
        rushSfx.doorKnock();
        const shouts = ['开门啊!!', '让我先上!!', '要憋炸了!!', '谁在里面?!'];
        this.addFloater(
          r.x,
          GROUND_Y - 88,
          shouts[Math.floor(Math.random() * shouts.length)],
          '#fb7185',
          16
        );
      }
      return;
    }

    if (r.slideTimer > 0) r.slideTimer -= dt;
    if (r.tripTimer > 0) {
      r.tripTimer -= dt;
      r.spinAngle += dt * 14;
    } else {
      r.spinAngle = 0;
    }
    if (r.spicyTimer > 0) {
      r.spicyTimer -= dt;
      if (Math.random() < 0.55) {
        this.particles.push({
          x: r.x - 18,
          y: GROUND_Y - r.y - 26 + (Math.random() - 0.5) * 20,
          vx: -120 - Math.random() * 80,
          vy: (Math.random() - 0.5) * 40,
          color: Math.random() < 0.5 ? '#ef4444' : '#facc15',
          size: 5 + Math.random() * 4,
          life: 0.25,
          maxLife: 0.25,
        });
      }
    }
    if (r.freezeTimer > 0) r.freezeTimer -= dt;
    if (r.sprintTimer > 0) r.sprintTimer -= dt;

    r.sprintMeter = Math.min(100, r.sprintMeter + dt * 22);

    // AI decision making
    if (!r.isHuman) {
      this.updateAI(r, dt);
    }

    // Target speed calculation
    let targetSpeed = r.baseSpeed;
    if (!r.isHuman) {
      const diff = leaderX - r.x;
      if (diff > 280) targetSpeed *= 1.1;
      else if (diff < -220) targetSpeed *= 0.94;
    }
    if (r.spicyTimer > 0) targetSpeed += 210;
    if (r.sprintTimer > 0) targetSpeed += 175;
    if (r.freezeTimer > 0) targetSpeed *= 0.52;
    if (r.tripTimer > 0) targetSpeed *= 0.35;

    // Smooth acceleration
    const accel = r.tripTimer > 0 ? 4.5 : 6.2;
    r.speed += (targetSpeed - r.speed) * Math.min(1, dt * accel);
    r.x += r.speed * dt;
    r.runPhase += dt * (r.speed / 28);

    // Vertical physics
    r.vy -= GRAVITY * dt;
    r.y += r.vy * dt;
    if (r.y <= 0) {
      r.y = 0;
      r.vy = 0;
      r.jumpsLeft = 2;
    }

    // 2P catch-up rubber band so trailing human never falls off-screen
    if (this.playersMode === '2p' && r.isHuman && r.x < this.camX - 45 && !this.winnerRunner) {
      r.x = this.camX + 75;
      r.y = 40;
      r.vy = 180;
      r.sprintTimer = 0.55;
      this.setExpr(r, EXPR.SHOUT, 0.7);
      this.addFloater(r.x, GROUND_Y - 90, '⚡ 急得瞬移追赶!', '#fde047', 16);
    }

    // Check obstacles
    this.checkRunnerObstacles(r);

    // Check finish line (Toilet door!)
    if (r.x >= this.trackPixels) {
      r.x = this.trackPixels;
      if (!this.winnerRunner) {
        this.winnerRunner = r;
        r.finished = true;
        r.finishTime = this.elapsed;
        this.finishSceneTimer = 2.6;
        rushSfx.doorSlam();
        rushSfx.victory();
        this.shakeTimer = 0.3;
        this.banner = `🚽 ${r.char.name} (${r.slotLabel}) 抢到唯一隔间！砰！锁门！`;
        this.bannerTimer = 3.0;
        this.burstParticles(this.trackPixels + 25, GROUND_Y - 80, '#fde047', 30, 240);
        this.burstParticles(this.trackPixels + 25, GROUND_Y - 80, '#38bdf8', 22, 210);
      } else {
        r.x = this.trackPixels - 36 - r.index * 16;
        r.y = 0;
        r.knockingDoor = true;
        r.finishTime = this.elapsed;
        rushSfx.doorKnock();
      }
    }
  }

  private updateAI(r: Runner, dt: number) {
    r.aiThinkCd -= dt;
    if (r.aiThinkCd > 0) return;

    // Look ahead for nearest obstacle in [30..210]px
    const ahead = this.obstacles.find(
      (o) =>
        o.alive &&
        !o.consumedBy.has(r.index) &&
        o.ownerIndex !== r.index &&
        o.x > r.x + 15 &&
        o.x < r.x + 195
    );

    if (ahead) {
      if (ahead.kind === 'chalk') {
        if (Math.random() < 0.82) this.doSlide(r);
        r.aiThinkCd = 0.25;
        return;
      }
      if (ahead.kind === 'box') {
        if (r.y === 0 && Math.random() < 0.75) this.doJump(r);
        r.aiThinkCd = 0.25;
        return;
      }
      if (ahead.kind === 'banana' || ahead.kind === 'bucket' || ahead.kind === 'desk') {
        if (Math.random() < 0.8) {
          this.doJump(r);
          if (ahead.kind === 'desk' && r.y > 20) this.doJump(r);
        }
        r.aiThinkCd = 0.28;
        return;
      }
    }

    // Use item tactically
    if (r.item && Math.random() < 0.22) {
      this.doAction(r);
      r.aiThinkCd = 0.6;
      return;
    }

    r.aiThinkCd = 0.1;
  }

  private checkRunnerObstacles(r: Runner) {
    const rh = r.slideTimer > 0 ? RUNNER_SLIDE_H : RUNNER_STAND_H;
    const rx1 = r.x - RUNNER_W / 2;
    const rx2 = r.x + RUNNER_W / 2;
    const ry1 = r.y; // bottom
    const ry2 = r.y + rh; // top

    for (const o of this.obstacles) {
      if (!o.alive || o.consumedBy.has(r.index)) continue;
      if (o.ownerIndex === r.index) continue;

      const ox1 = o.x - o.w / 2;
      const ox2 = o.x + o.w / 2;
      const oy1 = o.yOffset;
      const oy2 = o.yOffset + o.h;

      if (rx2 > ox1 && rx1 < ox2 && ry2 > oy1 && ry1 < oy2) {
        o.consumedBy.add(r.index);

        if (o.kind === 'boost') {
          r.sprintTimer = Math.max(r.sprintTimer, 0.85);
          if (r.isHuman) rushSfx.boost();
          this.setExpr(r, EXPR.COOL, 0.7);
          this.addFloater(r.x, GROUND_Y - r.y - 80, '⚡ 加速狂飙!', '#4ade80', 16);
          this.burstParticles(r.x, GROUND_Y - 8, '#4ade80', 10, 140);
        } else if (o.kind === 'box') {
          o.alive = false;
          const picked = POWERUP_IDS[Math.floor(Math.random() * POWERUP_IDS.length)];
          r.item = picked;
          if (r.isHuman) rushSfx.pickup();
          this.setExpr(r, EXPR.LAUGH, 0.6);
          this.addFloater(
            o.x,
            GROUND_Y - o.yOffset - 36,
            `${POWERUPS[picked].emoji} ${POWERUPS[picked].name}`,
            POWERUPS[picked].color,
            16
          );
          this.burstParticles(o.x, GROUND_Y - o.yOffset - 20, '#fde047', 12, 130);
        } else if (o.kind === 'banana') {
          if (o.ownerIndex >= 0) o.alive = false;
          this.tripRunner(r, '🍌 踩到香蕉皮滑倒!', EXPR.SURPRISE);
        } else if (o.kind === 'bucket') {
          this.tripRunner(r, '🪣 一脚踩进拖把桶!', EXPR.SAD);
        } else if (o.kind === 'desk') {
          this.tripRunner(r, '🪑 撞翻课桌!', EXPR.ANGRY);
        } else if (o.kind === 'chalk') {
          this.tripRunner(r, '📐 没低头被尺子敲头!', EXPR.NERVOUS);
        }
      }
    }
  }

  private updateProjectiles(dt: number) {
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const p = this.projectiles[i];
      p.x += p.vx * dt;
      p.rot += dt * 15;

      for (const r of this.runners) {
        if (r.index === p.ownerIndex || r.finished || r.knockingDoor) continue;
        const rh = r.slideTimer > 0 ? RUNNER_SLIDE_H : RUNNER_STAND_H;
        if (
          Math.abs(p.x - r.x) < 34 &&
          p.y >= r.y - 10 &&
          p.y <= r.y + rh + 14
        ) {
          p.alive = false;
          this.tripRunner(r, '🎒 被飞天书包砸中!', EXPR.ANGRY);
          break;
        }
      }

      if (!p.alive || p.x > this.trackPixels + 200) {
        this.projectiles.splice(i, 1);
      }
    }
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
      f.y -= 42 * dt;
      f.life -= dt;
      if (f.life <= 0) this.floaters.splice(i, 1);
    }
  }

  private updateCamera(dt: number) {
    let targetCamX: number;
    if (this.winnerRunner) {
      targetCamX = this.trackPixels - this.viewW + 240;
    } else if (this.playersMode === '2p') {
      const p1x = this.runners[0]?.x ?? 0;
      const p2x = this.runners[1]?.x ?? 0;
      const lead = Math.max(p1x, p2x);
      targetCamX = lead - this.viewW * 0.34;
    } else {
      targetCamX = (this.runners[0]?.x ?? 0) - this.viewW * 0.25;
    }

    targetCamX = Math.max(0, Math.min(this.trackPixels - this.viewW + 250, targetCamX));
    this.camX += (targetCamX - this.camX) * Math.min(1, dt * 8);
  }

  private finishGame() {
    this.running = false;
    cancelAnimationFrame(this.rafId);

    const sorted = [...this.runners].sort((a, b) => {
      if (a === this.winnerRunner) return -1;
      if (b === this.winnerRunner) return 1;
      return b.x - a.x;
    });

    const rankings: RushRankingEntry[] = sorted.map((r, i) => ({
      rank: i + 1,
      char: r.char,
      slotLabel: r.slotLabel,
      isHuman: r.isHuman,
      finishTime: r.finishTime,
      distanceMeters: Math.min(
        this.trackMeters,
        Math.round((r.x / this.trackPixels) * this.trackMeters)
      ),
      itemsUsed: r.itemsUsed,
      tripsHit: r.tripsHit,
    }));

    this.onGameOver({
      rankings,
      winner: rankings[0],
      trackLength: this.trackLength,
      playersMode: this.playersMode,
      totalTime: this.elapsed,
    });
  }

  private emitHud() {
    const sorted = [...this.runners].sort((a, b) => {
      if (a === this.winnerRunner) return -1;
      if (b === this.winnerRunner) return 1;
      return b.x - a.x;
    });
    const rankMap = new Map<number, number>();
    sorted.forEach((r, idx) => rankMap.set(r.index, idx + 1));

    this.onHud({
      elapsed: this.elapsed,
      trackMeters: this.trackMeters,
      banner: this.banner,
      winnerName: this.winnerRunner ? this.winnerRunner.char.name : null,
      runners: this.runners.map((r) => ({
        id: r.char.id,
        name: r.char.name,
        isHuman: r.isHuman,
        slotLabel: r.slotLabel,
        color: r.color,
        progress: Math.max(0, Math.min(1, r.x / this.trackPixels)),
        item: r.item,
        hasShield: r.hasShield,
        sprintMeter: Math.round(r.sprintMeter),
        rank: rankMap.get(r.index) || 1,
        finished: r.finished,
      })),
    });
  }

  // ==================== RENDERING ====================

  private render() {
    const ctx = this.ctx;
    const cw = this.canvas.width;
    const ch = this.canvas.height;
    if (!cw || !ch) return;

    const scale = ch / CANVAS_H;
    this.viewW = cw / scale;

    ctx.setTransform(scale, 0, 0, scale, 0, 0);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.save();

    if (this.shakeTimer > 0) {
      const m = 6 * (this.shakeTimer / 0.3);
      ctx.translate((Math.random() - 0.5) * m, (Math.random() - 0.5) * m);
    }

    this.drawHallwayBackground(ctx);

    ctx.save();
    ctx.translate(-this.camX, 0);

    // Draw finish toilet stall at trackPixels
    this.drawToiletFinish(ctx);

    // Draw obstacles
    for (const o of this.obstacles) {
      if (!o.alive) continue;
      if (o.x + o.w < this.camX - 80 || o.x - o.w > this.camX + this.viewW + 80) continue;
      this.drawObstacle(ctx, o);
    }

    // Draw projectiles (flying schoolbags)
    for (const p of this.projectiles) {
      ctx.save();
      ctx.translate(p.x, GROUND_Y - p.y);
      ctx.rotate(p.rot);
      ctx.font = '34px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('🎒', 0, 0);
      ctx.restore();
    }

    // Draw runners (AI behind humans)
    const drawOrder = [...this.runners].sort((a, b) => a.laneOffsetY - b.laneOffsetY);
    for (const r of drawOrder) {
      this.drawRunner(ctx, r);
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

    // Floating texts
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
    ctx.restore();
  }

  private drawHallwayBackground(ctx: CanvasRenderingContext2D) {
    const vw = this.viewW;
    // Upper corridor wall
    const wallGrad = ctx.createLinearGradient(0, 0, 0, GROUND_Y);
    wallGrad.addColorStop(0, '#fef9c3');
    wallGrad.addColorStop(0.65, '#fef3c7');
    wallGrad.addColorStop(0.66, '#93c5fd'); // classic school lower dado paint
    wallGrad.addColorStop(1, '#60a5fa');
    ctx.fillStyle = wallGrad;
    ctx.fillRect(0, 0, vw, GROUND_Y);

    // Repeating classroom windows, doors & distance markers
    const blockW = 360;
    const startIdx = Math.floor(this.camX / blockW) - 1;
    const endIdx = startIdx + Math.ceil(vw / blockW) + 3;

    for (let i = startIdx; i <= endIdx; i++) {
      const wx = i * blockW - this.camX;
      // Classroom window
      ctx.fillStyle = '#bae6fd';
      ctx.fillRect(wx + 40, 72, 140, 120);
      ctx.strokeStyle = '#92400e';
      ctx.lineWidth = 5;
      ctx.strokeRect(wx + 40, 72, 140, 120);
      ctx.beginPath();
      ctx.moveTo(wx + 110, 72);
      ctx.lineTo(wx + 110, 192);
      ctx.moveTo(wx + 40, 132);
      ctx.lineTo(wx + 180, 132);
      ctx.stroke();

      // Classroom door
      ctx.fillStyle = '#d97706';
      ctx.fillRect(wx + 230, 210, 82, GROUND_Y - 210);
      ctx.strokeStyle = '#78350f';
      ctx.lineWidth = 4;
      ctx.strokeRect(wx + 230, 210, 82, GROUND_Y - 210);

      // Door sign
      const roomNum = 101 + Math.max(0, i);
      ctx.fillStyle = '#1e293b';
      ctx.fillRect(wx + 244, 180, 54, 22);
      ctx.font = '800 12px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = '#fde047';
      ctx.fillText(`${roomNum}班`, wx + 271, 195);

      // Red "厕所 →" arrow sign on wall every 2 blocks
      if (i % 2 === 0 && i >= 0) {
        const remainM = Math.max(
          0,
          Math.round(((this.trackPixels - i * blockW) / this.trackPixels) * this.trackMeters)
        );
        ctx.fillStyle = '#ef4444';
        ctx.beginPath();
        ctx.roundRect(wx + 52, 224, 118, 30, 8);
        ctx.fill();
        ctx.font = '900 13px system-ui, sans-serif';
        ctx.fillStyle = '#ffffff';
        ctx.fillText(`🚽 厕所 ${remainM}m →`, wx + 111, 243);
      }
    }

    // Floor tiles
    ctx.fillStyle = '#e2e8f0';
    ctx.fillRect(0, GROUND_Y, vw, CANVAS_H - GROUND_Y);

    ctx.strokeStyle = '#cbd5e1';
    ctx.lineWidth = 2;
    const tileW = 80;
    const tileStart = -(this.camX % tileW);
    for (let x = tileStart; x < vw + tileW; x += tileW) {
      ctx.beginPath();
      ctx.moveTo(x, GROUND_Y);
      ctx.lineTo(x - 30, CANVAS_H);
      ctx.stroke();
    }

    // Baseboard line
    ctx.fillStyle = '#334155';
    ctx.fillRect(0, GROUND_Y - 4, vw, 8);
  }

  private drawToiletFinish(ctx: CanvasRenderingContext2D) {
    const fx = this.trackPixels;

    // Checkered finish line on floor
    for (let i = 0; i < 6; i++) {
      ctx.fillStyle = i % 2 === 0 ? '#0f172a' : '#ffffff';
      ctx.fillRect(fx - 12, GROUND_Y + i * 14, 14, 14);
      ctx.fillStyle = i % 2 === 0 ? '#ffffff' : '#0f172a';
      ctx.fillRect(fx + 2, GROUND_Y + i * 14, 14, 14);
    }

    // Golden Toilet Stall Structure
    const stallX = fx + 18;
    const stallW = 148;
    const stallH = 220;
    const stallY = GROUND_Y - stallH;

    // Glow behind stall
    const glow = ctx.createRadialGradient(
      stallX + stallW / 2,
      stallY + stallH / 2,
      10,
      stallX + stallW / 2,
      stallY + stallH / 2,
      150
    );
    glow.addColorStop(0, 'rgba(250, 204, 21, 0.55)');
    glow.addColorStop(1, 'rgba(250, 204, 21, 0)');
    ctx.fillStyle = glow;
    ctx.fillRect(stallX - 60, stallY - 60, stallW + 120, stallH + 80);

    // Stall body
    ctx.fillStyle = '#f8fafc';
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.roundRect(stallX, stallY, stallW, stallH, [16, 16, 0, 0]);
    ctx.fill();
    ctx.stroke();

    // Door
    ctx.fillStyle = this.winnerRunner ? '#ef4444' : '#22c55e';
    ctx.fillRect(stallX + 18, stallY + 46, stallW - 36, stallH - 50);
    ctx.strokeStyle = '#1e293b';
    ctx.lineWidth = 3;
    ctx.strokeRect(stallX + 18, stallY + 46, stallW - 36, stallH - 50);

    // Top sign
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(stallX + 12, stallY - 34, stallW - 24, 30);
    ctx.font = '900 16px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = '#fde047';
    ctx.fillText('🚽 唯一空隔间', stallX + stallW / 2, stallY - 13);

    // Status plaque on door
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.roundRect(stallX + 34, stallY + 78, stallW - 68, 38, 8);
    ctx.fill();
    ctx.font = '900 18px system-ui, sans-serif';
    ctx.fillStyle = this.winnerRunner ? '#dc2626' : '#16a34a';
    ctx.fillText(this.winnerRunner ? '🔴 有人！' : '🟢 空闲', stallX + stallW / 2, stallY + 103);

    // Winner head popping happily over top of stall!
    if (this.winnerRunner) {
      const bounce = Math.abs(Math.sin(this.elapsed * 14)) * 10;
      this.drawHead(
        ctx,
        this.winnerRunner.char.id,
        EXPR.CELEBRATE,
        stallX + stallW / 2,
        stallY - 56 - bounce,
        32
      );
    }
  }

  private drawObstacle(ctx: CanvasRenderingContext2D, o: WorldObstacle) {
    const cx = o.x;
    const bottomY = GROUND_Y - o.yOffset;

    ctx.save();
    if (o.kind === 'boost') {
      ctx.fillStyle = '#22c55e';
      ctx.beginPath();
      ctx.roundRect(cx - o.w / 2, GROUND_Y - 10, o.w, 12, 6);
      ctx.fill();
      ctx.font = '900 16px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = '#fef08a';
      ctx.fillText('⚡>>>', cx, GROUND_Y - 14);
      ctx.restore();
      return;
    }

    if (o.kind === 'box') {
      const bob = Math.sin(this.elapsed * 6 + o.id) * 6;
      const by = bottomY - o.h / 2 + bob;
      ctx.fillStyle = '#f59e0b';
      ctx.strokeStyle = '#fef08a';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.roundRect(cx - o.w / 2, by - o.h / 2, o.w, o.h, 10);
      ctx.fill();
      ctx.stroke();
      ctx.font = '28px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('🎁', cx, by + 1);
      ctx.restore();
      return;
    }

    if (o.kind === 'chalk') {
      // High overhead obstacle -> clear red danger bar + "↓ 滑铲"
      const cy = bottomY - o.h / 2;
      ctx.fillStyle = 'rgba(239, 68, 68, 0.9)';
      ctx.strokeStyle = '#fef08a';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.roundRect(cx - o.w / 2, cy - o.h / 2, o.w, o.h, 12);
      ctx.fill();
      ctx.stroke();
      ctx.font = '900 15px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#ffffff';
      ctx.fillText('📐 滑铲 ↓', cx, cy);
      ctx.restore();
      return;
    }

    // Ground obstacles (banana / bucket / desk)
    const meta = OBSTACLE_META[o.kind];
    // Shadow
    ctx.fillStyle = 'rgba(15, 23, 42, 0.2)';
    ctx.beginPath();
    ctx.ellipse(cx, GROUND_Y + 2, o.w * 0.45, 7, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.font = `${o.kind === 'desk' ? 54 : o.kind === 'bucket' ? 42 : 34}px system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'bottom';
    ctx.fillText(meta.emoji, cx, GROUND_Y + 4);
    ctx.restore();
  }

  private drawRunner(ctx: CanvasRenderingContext2D, r: Runner) {
    if (r.finished && this.winnerRunner === r) return; // drawn popping out of toilet stall!

    const x = r.x;
    const baseY = GROUND_Y + r.laneOffsetY;
    const y = baseY - r.y;
    const sliding = r.slideTimer > 0 && r.y < 10;

    ctx.save();
    // Ground shadow
    const shadowScale = Math.max(0.4, 1 - r.y / 280);
    ctx.fillStyle = 'rgba(15, 23, 42, 0.25)';
    ctx.beginPath();
    ctx.ellipse(x, baseY + 3, 22 * shadowScale, 8 * shadowScale, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.translate(x, y);
    if (r.tripTimer > 0) {
      ctx.translate(0, -34);
      ctx.rotate(r.spinAngle);
      ctx.translate(0, 34);
    }

    // Legs & body
    if (sliding) {
      // Sliding pose
      ctx.fillStyle = r.char.jerseyColor;
      ctx.beginPath();
      ctx.roundRect(-24, -22, 44, 18, 8);
      ctx.fill();
      this.drawHead(ctx, r.char.id, r.expr, 10, -24, 21);
    } else {
      const legSwing = Math.sin(r.runPhase) * 14;
      ctx.strokeStyle = '#1e293b';
      ctx.lineWidth = 6;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(-4, -22);
      ctx.lineTo(-4 + legSwing, -2);
      ctx.moveTo(4, -22);
      ctx.lineTo(4 - legSwing, -2);
      ctx.stroke();

      // Jersey torso
      ctx.fillStyle = r.char.jerseyColor;
      ctx.beginPath();
      ctx.roundRect(-14, -46, 28, 28, 8);
      ctx.fill();

      // Big expressive head
      const bob = Math.abs(Math.sin(r.runPhase)) * 4;
      this.drawHead(ctx, r.char.id, r.expr, 0, -64 - bob, 25);
    }

    // Ice freeze overlay
    if (r.freezeTimer > 0) {
      ctx.fillStyle = 'rgba(103, 232, 249, 0.45)';
      ctx.strokeStyle = '#e0f2fe';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.roundRect(-26, -86, 52, 86, 10);
      ctx.fill();
      ctx.stroke();
    }

    // Toilet paper shield bubble
    if (r.hasShield) {
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 3.5;
      ctx.setLineDash([7, 5]);
      ctx.beginPath();
      ctx.arc(0, -42, 44, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    // Overhead badge (1P / 2P / AI + held item)
    const badgeY = sliding ? -56 : -102;
    ctx.fillStyle = r.color;
    ctx.beginPath();
    ctx.roundRect(-20, badgeY - 10, 40, 18, 7);
    ctx.fill();
    ctx.font = '900 11px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#0f172a';
    ctx.fillText(r.slotLabel, 0, badgeY - 1);

    if (r.item) {
      ctx.font = '22px system-ui, sans-serif';
      ctx.fillText(POWERUPS[r.item].emoji, 30, badgeY - 2);
    }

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
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, Math.PI * 2);
    ctx.stroke();
  }
}
