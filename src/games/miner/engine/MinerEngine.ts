import type { CharacterConfig } from '../../../types.ts';
import type { MinerAssets } from './assets.ts';
import { minerSfx } from './audio.ts';
import {
  EXPR,
  getStageTarget,
  STAGE_DURATION,
  STAGE_H,
  STAGE_W,
  SURFACE_Y,
  WINCH_X,
  WINCH_Y,
  type ShopItemId,
} from './config.ts';

export type UndergroundKind =
  | 'gold_small'
  | 'gold_big'
  | 'diamond'
  | 'chest'
  | 'student'
  | 'rock'
  | 'tnt'
  | 'slime';

export interface MinerHudSnapshot {
  stage: number;
  cash: number;
  target: number;
  timeLeft: number;
  dynamites: number;
  hasStrength: boolean;
  hasClover: boolean;
  hasPolish: boolean;
  canDynamite: boolean;
}

export interface MinerStageSummary {
  stage: number;
  cash: number;
  target: number;
  cleared: boolean;
  dynamites: number;
}

interface UndergroundItem {
  id: number;
  kind: UndergroundKind;
  x: number;
  y: number;
  r: number;
  value: number;
  weight: number; // higher = slower pull
  vx: number; // for patrolling slime
  minX: number;
  maxX: number;
  char?: CharacterConfig;
  headImg?: HTMLImageElement;
  animTime: number;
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

export class MinerEngine {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private assets: MinerAssets;
  private onHud: (snap: MinerHudSnapshot) => void;
  private onStageEnd: (summary: MinerStageSummary) => void;

  private rafId = 0;
  private lastTime = 0;
  private state: 'idle' | 'playing' | 'paused' | 'ended' = 'idle';
  private hudTimer = 0;

  private minerChar!: CharacterConfig;
  private minerHead?: HTMLImageElement;
  private minerExpr = EXPR.SMILE;
  private minerExprTimer = 0;

  private stage = 1;
  private cash = 0;
  private target = getStageTarget(1);
  private timeLeft = STAGE_DURATION;
  private dynamites = 1;
  private hasStrength = false;
  private hasClover = false;
  private hasPolish = false;

  // Claw physics
  private swingTime = 0;
  private clawAngle = 0; // 0 = straight down, positive = right, negative = left
  private clawLen = 46;
  private clawState: 'swing' | 'extend' | 'retract' = 'swing';
  private grabbed: UndergroundItem | null = null;

  private items: UndergroundItem[] = [];
  private pixelFx: PixelFxInst[] = [];
  private floatTexts: FloatText[] = [];
  private nextId = 1;
  private shakeTimer = 0;
  private shakeMag = 0;

  private onPointerDown: () => void;
  private onKeyDown: (e: KeyboardEvent) => void;

  constructor(
    canvas: HTMLCanvasElement,
    assets: MinerAssets,
    callbacks: {
      onHud: (snap: MinerHudSnapshot) => void;
      onStageEnd: (summary: MinerStageSummary) => void;
    }
  ) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d')!;
    this.assets = assets;
    this.onHud = callbacks.onHud;
    this.onStageEnd = callbacks.onStageEnd;

    this.onPointerDown = () => {
      if (this.state === 'playing') this.launchClaw();
    };
    this.onKeyDown = (e) => {
      if (this.state !== 'playing' || e.repeat) return;
      if (e.code === 'Space' || e.code === 'ArrowDown' || e.code === 'KeyS') {
        e.preventDefault();
        this.launchClaw();
      } else if (e.code === 'ArrowUp' || e.code === 'KeyE' || e.code === 'KeyW') {
        e.preventDefault();
        this.useDynamite();
      }
    };

    canvas.addEventListener('pointerdown', this.onPointerDown);
    window.addEventListener('keydown', this.onKeyDown);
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

  startNewRun(char: CharacterConfig) {
    this.minerChar = char;
    this.minerHead = this.assets.heads.get(char.id);
    this.stage = 1;
    this.cash = 0;
    this.dynamites = 1;
    this.hasStrength = false;
    this.hasClover = false;
    this.hasPolish = false;
    this.beginStage(1);
  }

  startNextStage(buffs: Set<ShopItemId>, remainingCash: number, dynamites: number) {
    this.cash = remainingCash;
    this.dynamites = dynamites;
    this.hasStrength = buffs.has('strength');
    this.hasClover = buffs.has('clover');
    this.hasPolish = buffs.has('polish');
    this.beginStage(this.stage + 1);
  }

  private beginStage(stageNum: number) {
    this.stage = stageNum;
    this.target = getStageTarget(stageNum);
    this.timeLeft = STAGE_DURATION;
    this.swingTime = 0;
    this.clawAngle = 0;
    this.clawLen = 46;
    this.clawState = 'swing';
    this.grabbed = null;
    this.minerExpr = EXPR.SMILE;
    this.minerExprTimer = 0;
    this.pixelFx = [];
    this.floatTexts = [];
    this.shakeTimer = 0;

    this.generateMine(stageNum);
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

  launchClaw() {
    if (this.clawState !== 'swing') return;
    this.clawState = 'extend';
    this.setMinerExpr(EXPR.TENSE, 0.8);
    minerSfx.shoot();
  }

  useDynamite() {
    if (this.state !== 'playing' || this.clawState !== 'retract' || !this.grabbed || this.dynamites <= 0) {
      return;
    }
    this.dynamites -= 1;
    const tip = this.getClawTip();
    this.spawnPixelFx('explosion', tip.x, tip.y, 1.4, 1.3);
    this.spawnFloatText(tip.x, tip.y - 20, '🧨 炸掉重物!', '#fb7185', true);
    minerSfx.explode();
    this.shakeTimer = 0.25;
    this.shakeMag = 10;
    this.grabbed = null;
    this.setMinerExpr(EXPR.COOL, 0.9);
    this.emitHud();
  }

  destroy() {
    cancelAnimationFrame(this.rafId);
    this.canvas.removeEventListener('pointerdown', this.onPointerDown);
    window.removeEventListener('keydown', this.onKeyDown);
  }

  private generateMine(stage: number) {
    this.items = [];
    const roster = this.assets.roster;
    const otherChars = roster.filter((c) => c.id !== this.minerChar?.id);
    const studentPool = otherChars.length > 0 ? otherChars : roster;

    const specs: Array<{ kind: UndergroundKind; count: number }> = [
      { kind: 'gold_big', count: 2 + Math.min(3, Math.floor(stage / 2)) },
      { kind: 'gold_small', count: 4 + Math.min(3, stage) },
      { kind: 'diamond', count: 1 + Math.min(3, Math.floor((stage + 1) / 2)) },
      { kind: 'student', count: 2 },
      { kind: 'chest', count: 1 + (this.hasClover ? 1 : 0) },
      { kind: 'rock', count: 3 + Math.min(4, stage) },
      { kind: 'slime', count: 1 + Math.min(2, Math.floor(stage / 2)) },
      { kind: 'tnt', count: stage >= 2 ? Math.min(3, stage - 1) : 0 },
    ];

    for (const sp of specs) {
      for (let i = 0; i < sp.count; i++) {
        this.placeItem(sp.kind, studentPool);
      }
    }
  }

  private placeItem(kind: UndergroundKind, studentPool: CharacterConfig[]) {
    const r =
      kind === 'gold_big'
        ? 36
        : kind === 'rock'
        ? 32
        : kind === 'student'
        ? 30
        : kind === 'chest'
        ? 26
        : kind === 'tnt'
        ? 24
        : kind === 'slime'
        ? 25
        : kind === 'diamond'
        ? 18
        : 22;

    const minY = kind === 'gold_big' || kind === 'diamond' ? SURFACE_Y + 190 : SURFACE_Y + 90;
    const maxY = STAGE_H - r - 18;

    for (let attempt = 0; attempt < 50; attempt++) {
      const x = r + 32 + Math.random() * (STAGE_W - (r + 32) * 2);
      const y = minY + Math.random() * (maxY - minY);
      if (this.items.some((o) => Math.hypot(o.x - x, o.y - y) < o.r + r + 14)) continue;

      const cloverMult = this.hasClover ? 1.2 : 1;
      const value =
        kind === 'gold_big'
          ? Math.round(480 * cloverMult)
          : kind === 'gold_small'
          ? Math.round(135 * cloverMult)
          : kind === 'diamond'
          ? Math.round((this.hasPolish ? 1050 : 620) * cloverMult)
          : kind === 'student'
          ? Math.round(420 * cloverMult)
          : kind === 'slime'
          ? Math.round(300 * cloverMult)
          : kind === 'chest'
          ? Math.round((this.hasClover ? 550 : 280 + Math.random() * 340))
          : kind === 'rock'
          ? 25
          : 10;

      const weight =
        kind === 'gold_big'
          ? 3.8
          : kind === 'rock'
          ? 4.6
          : kind === 'chest'
          ? 2.0
          : kind === 'student'
          ? 1.7
          : kind === 'slime'
          ? 1.5
          : kind === 'gold_small'
          ? 1.3
          : 0.9;

      const ch = kind === 'student' ? studentPool[Math.floor(Math.random() * studentPool.length)] : undefined;
      this.items.push({
        id: this.nextId++,
        kind,
        x,
        y,
        r,
        value,
        weight,
        vx: kind === 'slime' ? (Math.random() < 0.5 ? 85 : -85) : 0,
        minX: Math.max(60, x - 140),
        maxX: Math.min(STAGE_W - 60, x + 140),
        char: ch,
        headImg: ch ? this.assets.heads.get(ch.id) : undefined,
        animTime: Math.random() * 6,
      });
      return;
    }
  }

  private getClawTip(): { x: number; y: number } {
    return {
      x: WINCH_X + Math.sin(this.clawAngle) * this.clawLen,
      y: WINCH_Y + Math.cos(this.clawAngle) * this.clawLen,
    };
  }

  private loop = (now: number) => {
    this.rafId = requestAnimationFrame(this.loop);
    const dt = Math.min(0.05, Math.max(0.001, (now - this.lastTime) / 1000));
    this.lastTime = now;

    if (this.state === 'playing') {
      this.update(dt);
    }
    this.render();
  };

  private update(dt: number) {
    this.timeLeft = Math.max(0, this.timeLeft - dt);
    if (this.shakeTimer > 0) this.shakeTimer -= dt;
    if (this.minerExprTimer > 0) {
      this.minerExprTimer -= dt;
      if (this.minerExprTimer <= 0) this.minerExpr = EXPR.SMILE;
    }

    // Move patrolling slimes
    for (const it of this.items) {
      it.animTime += dt;
      if (it.kind === 'slime') {
        it.x += it.vx * dt;
        if (it.x < it.minX) {
          it.x = it.minX;
          it.vx = Math.abs(it.vx);
        } else if (it.x > it.maxX) {
          it.x = it.maxX;
          it.vx = -Math.abs(it.vx);
        }
      }
    }

    // Claw state machine
    if (this.clawState === 'swing') {
      this.swingTime += dt * 1.9;
      this.clawAngle = Math.sin(this.swingTime) * 1.32; // ±75°
    } else if (this.clawState === 'extend') {
      this.clawLen += 560 * dt;
      const tip = this.getClawTip();

      // Out of bounds?
      if (tip.x < 14 || tip.x > STAGE_W - 14 || tip.y > STAGE_H - 12) {
        this.clawState = 'retract';
      } else {
        // Check collision with underground items
        for (let i = 0; i < this.items.length; i++) {
          const it = this.items[i];
          if (Math.hypot(tip.x - it.x, tip.y - it.y) <= it.r + 12) {
            this.items.splice(i, 1);
            if (it.kind === 'tnt') {
              this.triggerTnt(it.x, it.y);
              this.clawState = 'retract';
            } else {
              this.grabbed = it;
              this.clawState = 'retract';
              minerSfx.grab(it.weight >= 3);
              this.setMinerExpr(it.weight >= 3 ? EXPR.ANGRY : EXPR.LAUGH, 1.2);
            }
            break;
          }
        }
      }
    } else if (this.clawState === 'retract') {
      const strengthMult = this.hasStrength ? 1.85 : 1;
      const speed = this.grabbed
        ? Math.max(95, (460 / this.grabbed.weight) * strengthMult)
        : 650;
      this.clawLen -= speed * dt;

      if (this.clawLen <= 46) {
        this.clawLen = 46;
        this.clawState = 'swing';
        if (this.grabbed) {
          this.cashInItem(this.grabbed);
          this.grabbed = null;
        }
      }
    }

    // FX
    for (let i = this.pixelFx.length - 1; i >= 0; i--) {
      const fx = this.pixelFx[i];
      fx.frame += dt * fx.def.fps * fx.speed;
      if (fx.frame >= fx.def.count) this.pixelFx.splice(i, 1);
    }
    for (let i = this.floatTexts.length - 1; i >= 0; i--) {
      const t = this.floatTexts[i];
      t.life -= dt;
      t.y -= 42 * dt;
      if (t.life <= 0) this.floatTexts.splice(i, 1);
    }

    // Check stage end: time up OR all non-rock/non-tnt treasures cleared!
    const valuablesLeft = this.items.some((it) => it.kind !== 'rock' && it.kind !== 'tnt');
    if (this.timeLeft <= 0 || (!valuablesLeft && !this.grabbed && this.clawState === 'swing')) {
      this.finishStage();
      return;
    }

    this.hudTimer -= dt;
    if (this.hudTimer <= 0) {
      this.hudTimer = 0.08;
      this.emitHud();
    }
  }

  private triggerTnt(x: number, y: number) {
    minerSfx.explode();
    this.shakeTimer = 0.35;
    this.shakeMag = 14;
    this.spawnPixelFx('explosion', x, y, 2.0, 1.1);
    this.spawnFloatText(x, y - 24, '💥 TNT 连环爆!', '#fb7185', true);
    this.setMinerExpr(EXPR.SURPRISED, 1.3);

    // Wipe nearby items within 145px
    for (let i = this.items.length - 1; i >= 0; i--) {
      const it = this.items[i];
      if (Math.hypot(it.x - x, it.y - y) < 145) {
        this.spawnPixelFx('pow', it.x, it.y, 0.9, 1.3);
        this.items.splice(i, 1);
      }
    }
  }

  private cashInItem(it: UndergroundItem) {
    if (it.kind === 'chest') {
      const roll = Math.random();
      if (roll < 0.25 && !this.hasStrength) {
        this.hasStrength = true;
        minerSfx.cash(true);
        this.spawnFloatText(WINCH_X, WINCH_Y - 30, '🧪 盲盒开出大力药水!', '#4ade80', true);
      } else if (roll < 0.48) {
        this.dynamites += 1;
        minerSfx.cash(true);
        this.spawnFloatText(WINCH_X, WINCH_Y - 30, '🧨 盲盒开出 +1 炸药!', '#fb7185', true);
      } else {
        this.cash += it.value;
        minerSfx.cash(true);
        this.spawnFloatText(WINCH_X, WINCH_Y - 30, `🎁 盲盒大奖 +$${it.value}!`, '#fde047', true);
      }
      this.setMinerExpr(EXPR.CELEBRATE, 1.2);
      this.spawnPixelFx('pickup', WINCH_X, WINCH_Y, 1.4, 1.3);
      return;
    }

    this.cash += it.value;
    const isBig = it.value >= 350;
    minerSfx.cash(isBig);
    this.setMinerExpr(isBig ? EXPR.CELEBRATE : EXPR.LAUGH, 1.0);
    this.spawnPixelFx('pickup', WINCH_X, WINCH_Y, isBig ? 1.5 : 1.0, 1.3);

    const label =
      it.kind === 'student' && it.char
        ? `😜 抓到摸鱼的${it.char.name}! +$${it.value}`
        : it.kind === 'diamond'
        ? `💎 极品蓝钻 +$${it.value}!`
        : `+$${it.value}`;
    this.spawnFloatText(WINCH_X, WINCH_Y - 30, label, isBig ? '#fde047' : '#4ade80', isBig);
  }

  private finishStage() {
    this.state = 'ended';
    const cleared = this.cash >= this.target;
    if (cleared) minerSfx.stageClear();
    this.onStageEnd({
      stage: this.stage,
      cash: this.cash,
      target: this.target,
      cleared,
      dynamites: this.dynamites,
    });
  }

  private emitHud() {
    this.onHud({
      stage: this.stage,
      cash: this.cash,
      target: this.target,
      timeLeft: Math.ceil(this.timeLeft),
      dynamites: this.dynamites,
      hasStrength: this.hasStrength,
      hasClover: this.hasClover,
      hasPolish: this.hasPolish,
      canDynamite: this.clawState === 'retract' && Boolean(this.grabbed) && this.dynamites > 0,
    });
  }

  private setMinerExpr(expr: number, duration: number) {
    this.minerExpr = expr;
    this.minerExprTimer = Math.max(this.minerExprTimer, duration);
  }

  private spawnPixelFx(key: string, x: number, y: number, scale = 1, speed = 1) {
    const def = this.assets.fxBank.get(key);
    if (!def) return;
    this.pixelFx.push({ def, x, y, frame: 0, scale, speed });
  }

  private spawnFloatText(x: number, y: number, text: string, color: string, big = false) {
    this.floatTexts.push({ x, y, text, color, life: 1.15, big });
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

    // Full-bleed sky, grass, and underground soil across entire canvas
    const fullSurfaceY = oy + SURFACE_Y * scale;
    const fullSky = ctx.createLinearGradient(0, 0, 0, Math.max(1, fullSurfaceY));
    fullSky.addColorStop(0, '#1e3a8a');
    fullSky.addColorStop(1, '#38bdf8');
    ctx.fillStyle = fullSky;
    ctx.fillRect(0, 0, cw, Math.max(0, fullSurfaceY));
    ctx.fillStyle = '#22c55e';
    ctx.fillRect(0, fullSurfaceY - 12 * scale, cw, 14 * scale);
    const fullSoil = ctx.createLinearGradient(0, fullSurfaceY, 0, ch);
    fullSoil.addColorStop(0, '#78350f');
    fullSoil.addColorStop(0.55, '#451a03');
    fullSoil.addColorStop(1, '#1c1008');
    ctx.fillStyle = fullSoil;
    ctx.fillRect(0, fullSurfaceY, cw, Math.max(0, ch - fullSurfaceY));

    ctx.save();
    ctx.translate(ox, oy);
    ctx.scale(scale, scale);

    // 1. Sky + Grass Surface + Layered Underground Soil
    const skyGrad = ctx.createLinearGradient(0, 0, 0, SURFACE_Y);
    skyGrad.addColorStop(0, '#1e3a8a');
    skyGrad.addColorStop(1, '#38bdf8');
    ctx.fillStyle = skyGrad;
    ctx.fillRect(0, 0, STAGE_W, SURFACE_Y);

    ctx.fillStyle = '#22c55e';
    ctx.fillRect(0, SURFACE_Y - 12, STAGE_W, 14);

    const soilGrad = ctx.createLinearGradient(0, SURFACE_Y, 0, STAGE_H);
    soilGrad.addColorStop(0, '#78350f');
    soilGrad.addColorStop(0.55, '#451a03');
    soilGrad.addColorStop(1, '#1c1008');
    ctx.fillStyle = soilGrad;
    ctx.fillRect(0, SURFACE_Y, STAGE_W, STAGE_H - SURFACE_Y);

    // Subtle rock texture speckles
    ctx.fillStyle = 'rgba(255,255,255,0.04)';
    for (let i = 0; i < 36; i++) {
      const rx = ((i * 197) % (STAGE_W - 40)) + 20;
      const ry = SURFACE_Y + 25 + ((i * 131) % (STAGE_H - SURFACE_Y - 40));
      ctx.beginPath();
      ctx.ellipse(rx, ry, 18 + (i % 14), 7, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    // 2. Classmate Miner & Winch at Top Center
    ctx.fillStyle = '#334155';
    ctx.strokeStyle = '#94a3b8';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.roundRect(WINCH_X - 44, SURFACE_Y - 26, 88, 22, 6);
    ctx.fill();
    ctx.stroke();

    if (this.minerHead && this.minerHead.complete) {
      const col = this.minerExpr % 5;
      const row = Math.floor(this.minerExpr / 5);
      ctx.drawImage(this.minerHead, col * 256, row * 256, 256, 256, WINCH_X - 44, 14, 88, 88);
    }

    // 3. Underground Items
    for (const it of this.items) {
      this.drawUndergroundItem(ctx, it, it.x, it.y, false);
    }

    // 4. Claw Rope + Pincers + Grabbed Item
    const tip = this.getClawTip();
    ctx.save();
    ctx.strokeStyle = '#e2e8f0';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(WINCH_X, WINCH_Y);
    ctx.lineTo(tip.x, tip.y);
    ctx.stroke();

    // Claw head pincers
    ctx.save();
    ctx.translate(tip.x, tip.y);
    ctx.rotate(-this.clawAngle);
    ctx.strokeStyle = '#facc15';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(0, 0, 12, 0.15 * Math.PI, 0.85 * Math.PI);
    ctx.stroke();
    ctx.fillStyle = '#94a3b8';
    ctx.beginPath();
    ctx.arc(0, -4, 6, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    ctx.restore();

    if (this.grabbed) {
      const gx = tip.x + Math.sin(this.clawAngle) * (this.grabbed.r * 0.65);
      const gy = tip.y + Math.cos(this.clawAngle) * (this.grabbed.r * 0.65);
      this.drawUndergroundItem(ctx, this.grabbed, gx, gy, true);
    }

    // 5. PixelFX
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

    // 6. Floating texts
    for (const t of this.floatTexts) {
      ctx.save();
      ctx.globalAlpha = Math.min(1, t.life * 1.8);
      ctx.font = t.big ? '900 24px "PingFang SC", "Impact", sans-serif' : '900 18px "PingFang SC", "Impact", sans-serif';
      ctx.textAlign = 'center';
      ctx.lineWidth = 4.5;
      ctx.strokeStyle = '#090d1f';
      ctx.strokeText(t.text, t.x, t.y);
      ctx.fillStyle = t.color;
      ctx.fillText(t.text, t.x, t.y);
      ctx.restore();
    }

    ctx.restore();
  }

  private drawUndergroundItem(
    ctx: CanvasRenderingContext2D,
    it: UndergroundItem,
    x: number,
    y: number,
    beingPulled: boolean
  ) {
    ctx.save();
    ctx.translate(x, y);
    const sz = it.r * 2.25;

    if ((it.kind === 'gold_big' || it.kind === 'gold_small') && this.assets.items) {
      // Gold ball = idx 3 (col 3, row 0)
      ctx.drawImage(this.assets.items, 3 * 160, 0, 160, 160, -sz / 2, -sz / 2, sz, sz);
    } else if (it.kind === 'diamond' && this.assets.props) {
      // Glowing blue crystal = idx 13 (col 1, row 3)
      ctx.shadowColor = '#38bdf8';
      ctx.shadowBlur = 14;
      ctx.drawImage(this.assets.props, 1 * 192, 3 * 192, 192, 192, -sz / 2, -sz / 2, sz, sz);
    } else if (it.kind === 'rock' && this.assets.props) {
      // Rock = idx 4 (col 0, row 1)
      ctx.drawImage(this.assets.props, 0, 1 * 192, 192, 192, -sz / 2, -sz / 2, sz, sz);
    } else if (it.kind === 'chest' && this.assets.props) {
      // Wooden crate = idx 8 (col 0, row 2)
      ctx.drawImage(this.assets.props, 0, 2 * 192, 192, 192, -sz / 2, -sz / 2, sz, sz);
      ctx.font = '900 22px "Impact", sans-serif';
      ctx.textAlign = 'center';
      ctx.lineWidth = 4;
      ctx.strokeStyle = '#090d1f';
      ctx.strokeText('?', 0, 8);
      ctx.fillStyle = '#fde047';
      ctx.fillText('?', 0, 8);
    } else if (it.kind === 'tnt' && this.assets.items) {
      // Bomb = idx 13 (col 6, row 1)
      const pulse = 1 + Math.sin(it.animTime * 10) * 0.06;
      ctx.drawImage(this.assets.items, 6 * 160, 1 * 160, 160, 160, (-sz * pulse) / 2, (-sz * pulse) / 2, sz * pulse, sz * pulse);
    } else if (it.kind === 'slime' && this.assets.slime) {
      const f = Math.floor(it.animTime * 8) % 8;
      ctx.scale(it.vx < 0 ? -1 : 1, 1);
      ctx.drawImage(this.assets.slime, f * 128, 0, 128, 128, -sz / 2, -sz / 2, sz, sz);
    } else if (it.kind === 'student' && it.headImg && it.headImg.complete) {
      const expr = beingPulled ? EXPR.SURPRISED : EXPR.WINK;
      const col = expr % 5;
      const row = Math.floor(expr / 5);
      ctx.fillStyle = 'rgba(250, 204, 21, 0.25)';
      ctx.beginPath();
      ctx.arc(0, 0, it.r + 3, 0, Math.PI * 2);
      ctx.fill();
      ctx.drawImage(it.headImg, col * 256, row * 256, 256, 256, -sz / 2, -sz / 2, sz, sz);
    }
    ctx.restore();
  }
}
