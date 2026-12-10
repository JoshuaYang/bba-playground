import type { MergeAssets } from './assets.ts';
import { mergeSfx } from './audio.ts';
import { DANGER_Y, DROP_Y, EXPR, JAR_H, JAR_W, MERGE_TIERS } from './config.ts';

export interface MergeHudSnapshot {
  score: number;
  maxTier: number;
  megaCount: number;
  currentLevel: number;
  nextLevel: number;
  shakesLeft: number;
  hammersLeft: number;
  swapsLeft: number;
  hammerMode: boolean;
  dangerRatio: number; // 0..1
  combo: number;
}

export interface MergeResult {
  score: number;
  maxTier: number;
  megaCount: number;
  merges: number;
}

interface Ball {
  id: number;
  level: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  angle: number;
  angVel: number;
  age: number;
  popScale: number; // brief pop-in bounce on merge
  merged: boolean;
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

const GRAVITY = 1280;
const SUBSTEPS = 6;
const DANGER_LIMIT = 2.6;

export class MergeEngine {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private assets: MergeAssets;
  private onHud: (snap: MergeHudSnapshot) => void;
  private onGameOver: (res: MergeResult) => void;

  private rafId = 0;
  private lastTime = 0;
  private state: 'idle' | 'playing' | 'paused' | 'gameover' = 'idle';
  private hudTimer = 0;

  private balls: Ball[] = [];
  private nextId = 1;
  private score = 0;
  private maxTier = 0;
  private megaCount = 0;
  private merges = 0;

  private aimX = JAR_W / 2;
  private currentLevel = 0;
  private nextLevel = 1;
  private dropCd = 0;

  private shakesLeft = 2;
  private hammersLeft = 1;
  private swapsLeft = 2;
  private hammerMode = false;

  private dangerTimer = 0;
  private combo = 0;
  private comboTimer = 0;

  private pixelFx: PixelFxInst[] = [];
  private floatTexts: FloatText[] = [];
  private shakeTimer = 0;
  private shakeMag = 0;
  private bannerText = '';
  private bannerTimer = 0;

  private jarScale = 1;
  private jarOx = 0;
  private jarOy = 0;
  private keys = new Set<string>();

  private onPointerMove: (e: PointerEvent) => void;
  private onPointerDown: (e: PointerEvent) => void;
  private onKeyDown: (e: KeyboardEvent) => void;
  private onKeyUp: (e: KeyboardEvent) => void;

  constructor(
    canvas: HTMLCanvasElement,
    assets: MergeAssets,
    callbacks: {
      onHud: (snap: MergeHudSnapshot) => void;
      onGameOver: (res: MergeResult) => void;
    }
  ) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d')!;
    this.assets = assets;
    this.onHud = callbacks.onHud;
    this.onGameOver = callbacks.onGameOver;

    this.onPointerMove = (e) => {
      if (this.state !== 'playing') return;
      const pt = this.clientToJar(e.clientX, e.clientY);
      const r = MERGE_TIERS[this.currentLevel].radius;
      this.aimX = Math.max(r + 6, Math.min(JAR_W - r - 6, pt.x));
    };

    this.onPointerDown = (e) => {
      if (this.state !== 'playing') return;
      const pt = this.clientToJar(e.clientX, e.clientY);
      if (this.hammerMode) {
        this.tryHammerAt(pt.x, pt.y);
        return;
      }
      const r = MERGE_TIERS[this.currentLevel].radius;
      this.aimX = Math.max(r + 6, Math.min(JAR_W - r - 6, pt.x));
      this.dropCurrentBall();
    };

    this.onKeyDown = (e) => {
      if (['ArrowLeft', 'ArrowRight', 'ArrowDown', 'Space'].includes(e.code)) {
        e.preventDefault();
      }
      this.keys.add(e.code);
      if (this.state === 'playing' && !e.repeat && (e.code === 'Space' || e.code === 'ArrowDown' || e.code === 'KeyS')) {
        if (!this.hammerMode) this.dropCurrentBall();
      }
    };
    this.onKeyUp = (e) => this.keys.delete(e.code);

    canvas.addEventListener('pointermove', this.onPointerMove);
    canvas.addEventListener('pointerdown', this.onPointerDown);
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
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

  private clientToJar(clientX: number, clientY: number): { x: number; y: number } {
    const rect = this.canvas.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const px = (clientX - rect.left) * dpr;
    const py = (clientY - rect.top) * dpr;
    return {
      x: (px - this.jarOx) / this.jarScale,
      y: (py - this.jarOy) / this.jarScale,
    };
  }

  private rollDropLevel(): number {
    // Only spawn tiers 0..4 (weighted toward smaller tiers like real Suika!)
    const r = Math.random();
    if (r < 0.34) return 0;
    if (r < 0.62) return 1;
    if (r < 0.82) return 2;
    if (r < 0.94) return 3;
    return 4;
  }

  start() {
    this.balls = [];
    this.pixelFx = [];
    this.floatTexts = [];
    this.score = 0;
    this.maxTier = 0;
    this.megaCount = 0;
    this.merges = 0;
    this.aimX = JAR_W / 2;
    this.currentLevel = this.rollDropLevel();
    this.nextLevel = this.rollDropLevel();
    this.dropCd = 0;
    this.shakesLeft = 2;
    this.hammersLeft = 1;
    this.swapsLeft = 2;
    this.hammerMode = false;
    this.dangerTimer = 0;
    this.combo = 0;
    this.comboTimer = 0;
    this.shakeTimer = 0;

    this.showBanner('🍉 合成终极巨无霸同学！', 1.8);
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

  useShakeDesk() {
    if (this.state !== 'playing' || this.shakesLeft <= 0 || this.balls.length === 0) return;
    this.shakesLeft -= 1;
    this.hammerMode = false;
    mergeSfx.shake();
    this.shakeTimer = 0.42;
    this.shakeMag = 14;
    for (const b of this.balls) {
      b.vx += (Math.random() - 0.5) * 480;
      b.vy -= 260 + Math.random() * 240;
      b.angVel += (Math.random() - 0.5) * 8;
    }
    this.showBanner('🌪️ 狂晃课桌！全员起飞重排！', 1.5);
    this.emitHud();
  }

  toggleHammerMode() {
    if (this.state !== 'playing' || this.hammersLeft <= 0) return;
    this.hammerMode = !this.hammerMode;
    this.emitHud();
  }

  useSwapNext() {
    if (this.state !== 'playing' || this.swapsLeft <= 0) return;
    this.swapsLeft -= 1;
    const tmp = this.currentLevel;
    this.currentLevel = this.nextLevel;
    this.nextLevel = tmp;
    mergeSfx.drop();
    this.emitHud();
  }

  destroy() {
    cancelAnimationFrame(this.rafId);
    this.canvas.removeEventListener('pointermove', this.onPointerMove);
    this.canvas.removeEventListener('pointerdown', this.onPointerDown);
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
  }

  private tryHammerAt(x: number, y: number) {
    let targetIdx = -1;
    let bestD = Infinity;
    for (let i = 0; i < this.balls.length; i++) {
      const b = this.balls[i];
      const d = Math.hypot(b.x - x, b.y - y);
      if (d <= b.r + 12 && d < bestD) {
        bestD = d;
        targetIdx = i;
      }
    }
    if (targetIdx === -1) return;
    const removed = this.balls.splice(targetIdx, 1)[0];
    this.hammersLeft -= 1;
    this.hammerMode = false;
    mergeSfx.bonk();
    this.shakeTimer = 0.2;
    this.shakeMag = 8;
    this.spawnPixelFx('pow', removed.x, removed.y, 1.2, 1.3);
    this.spawnFloatText(removed.x, removed.y - 20, '🔨 点杀成功!', '#fb7185', true);
    this.emitHud();
  }

  private dropCurrentBall() {
    if (this.dropCd > 0) return;
    const tier = MERGE_TIERS[this.currentLevel];
    const r = tier.radius;
    const x = Math.max(r + 6, Math.min(JAR_W - r - 6, this.aimX));

    this.balls.push({
      id: this.nextId++,
      level: this.currentLevel,
      x,
      y: DROP_Y,
      vx: (Math.random() - 0.5) * 14,
      vy: 40,
      r,
      angle: 0,
      angVel: 0,
      age: 0,
      popScale: 1,
      merged: false,
    });

    mergeSfx.drop();
    this.dropCd = 0.42;
    this.currentLevel = this.nextLevel;
    this.nextLevel = this.rollDropLevel();
    this.emitHud();
  }

  private loop = (now: number) => {
    this.rafId = requestAnimationFrame(this.loop);
    const dt = Math.min(0.035, Math.max(0.001, (now - this.lastTime) / 1000));
    this.lastTime = now;

    if (this.state === 'playing') {
      this.update(dt);
    }
    this.render();
  };

  private update(dt: number) {
    if (this.dropCd > 0) this.dropCd = Math.max(0, this.dropCd - dt);
    if (this.shakeTimer > 0) this.shakeTimer -= dt;
    if (this.bannerTimer > 0) this.bannerTimer -= dt;
    if (this.comboTimer > 0) {
      this.comboTimer -= dt;
      if (this.comboTimer <= 0) this.combo = 0;
    }

    // Keyboard aim support
    const r = MERGE_TIERS[this.currentLevel].radius;
    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) {
      this.aimX = Math.max(r + 6, this.aimX - 360 * dt);
    }
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) {
      this.aimX = Math.min(JAR_W - r - 6, this.aimX + 360 * dt);
    }

    // Multi-substep circle physics
    const subDt = dt / SUBSTEPS;
    for (let s = 0; s < SUBSTEPS; s++) {
      this.stepPhysics(subDt);
    }

    // Age & pop animations
    let inDanger = false;
    for (const b of this.balls) {
      b.age += dt;
      if (b.popScale > 1) {
        b.popScale = Math.max(1, b.popScale - dt * 2.8);
      }
      if (b.age > 1.1 && b.y - b.r < DANGER_Y) {
        inDanger = true;
      }
    }

    if (inDanger) {
      this.dangerTimer += dt;
      if (this.dangerTimer >= DANGER_LIMIT) {
        this.finishMatch();
        return;
      }
    } else {
      this.dangerTimer = Math.max(0, this.dangerTimer - dt * 2.2);
    }

    // Update FX
    for (let i = this.pixelFx.length - 1; i >= 0; i--) {
      const fx = this.pixelFx[i];
      fx.frame += dt * fx.def.fps * fx.speed;
      if (fx.frame >= fx.def.count) this.pixelFx.splice(i, 1);
    }
    for (let i = this.floatTexts.length - 1; i >= 0; i--) {
      const t = this.floatTexts[i];
      t.life -= dt;
      t.y -= 44 * dt;
      if (t.life <= 0) this.floatTexts.splice(i, 1);
    }

    this.hudTimer -= dt;
    if (this.hudTimer <= 0) {
      this.hudTimer = 0.08;
      this.emitHud();
    }
  }

  private stepPhysics(dt: number) {
    // 1. Integrate velocities & positions
    for (const b of this.balls) {
      b.vy += GRAVITY * dt;
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      b.angle += b.angVel * dt;
      b.vx *= 0.996;
      b.vy *= 0.998;
      b.angVel *= 0.985;

      // Wall & floor constraints
      if (b.x - b.r < 0) {
        b.x = b.r;
        b.vx = Math.abs(b.vx) * 0.28;
      } else if (b.x + b.r > JAR_W) {
        b.x = JAR_W - b.r;
        b.vx = -Math.abs(b.vx) * 0.28;
      }
      if (b.y + b.r > JAR_H) {
        b.y = JAR_H - b.r;
        if (Math.abs(b.vy) > 40) {
          b.vy = -Math.abs(b.vy) * 0.22;
        } else {
          b.vy = 0;
        }
        b.vx *= 0.94;
        b.angVel = b.vx / Math.max(12, b.r);
      }
    }

    // 2. Circle-circle collisions & merges
    const mergesToCreate: Array<{ level: number; x: number; y: number; megaBlast?: boolean }> = [];

    for (let i = 0; i < this.balls.length; i++) {
      const a = this.balls[i];
      if (a.merged) continue;
      for (let j = i + 1; j < this.balls.length; j++) {
        const b = this.balls[j];
        if (b.merged) continue;

        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const dist = Math.hypot(dx, dy);
        const minDist = a.r + b.r;

        if (dist < minDist) {
          // Same level -> MERGE!
          if (a.level === b.level) {
            a.merged = true;
            b.merged = true;
            const mx = (a.x + b.x) / 2;
            const my = (a.y + b.y) / 2;
            if (a.level < MERGE_TIERS.length - 1) {
              mergesToCreate.push({ level: a.level + 1, x: mx, y: my });
            } else {
              // Two Lv.9 Mega Heads -> Super Mega Blast!
              mergesToCreate.push({ level: a.level, x: mx, y: my, megaBlast: true });
            }
            break;
          }

          // Positional separation + impulse
          const nx = dist > 0.0001 ? dx / dist : 1;
          const ny = dist > 0.0001 ? dy / dist : 0;
          const overlap = minDist - dist;
          const massA = a.r * a.r;
          const massB = b.r * b.r;
          const invSum = 1 / (massA + massB);

          a.x -= nx * overlap * (massB * invSum);
          a.y -= ny * overlap * (massB * invSum);
          b.x += nx * overlap * (massA * invSum);
          b.y += ny * overlap * (massA * invSum);

          const rvx = b.vx - a.vx;
          const rvy = b.vy - a.vy;
          const vn = rvx * nx + rvy * ny;
          if (vn < 0) {
            const restitution = 0.18;
            const imp = (-(1 + restitution) * vn) / (1 / massA + 1 / massB);
            a.vx -= (imp / massA) * nx;
            a.vy -= (imp / massA) * ny;
            b.vx += (imp / massB) * nx;
            b.vy += (imp / massB) * ny;

            // Tangential spin
            const tx = -ny;
            const ty = nx;
            const vt = rvx * tx + rvy * ty;
            a.angVel += (vt * 0.006) / Math.max(15, a.r);
            b.angVel -= (vt * 0.006) / Math.max(15, b.r);
          }
        }
      }
    }

    if (mergesToCreate.length > 0) {
      this.balls = this.balls.filter((b) => !b.merged);
      for (const m of mergesToCreate) {
        this.combo += 1;
        this.comboTimer = 1.25;
        this.merges += 1;

        if (m.megaBlast) {
          this.score += 2500;
          mergeSfx.mega();
          this.shakeTimer = 0.45;
          this.shakeMag = 16;
          this.spawnPixelFx('explosion', m.x, m.y, 2.2, 1.0);
          this.spawnFloatText(m.x, m.y - 20, '💥 终极大核爆 +2500!', '#fde047', true);
          this.showBanner('🌈 双巨无霸湮灭大爆炸！+2500！', 2.2);
          continue;
        }

        const tier = MERGE_TIERS[m.level];
        const pts = Math.round(tier.points * (1 + Math.min(1.5, (this.combo - 1) * 0.25)));
        this.score += pts;
        if (m.level > this.maxTier) this.maxTier = m.level;

        const cx = Math.max(tier.radius + 2, Math.min(JAR_W - tier.radius - 2, m.x));
        const cy = Math.min(JAR_H - tier.radius - 2, m.y);
        this.balls.push({
          id: this.nextId++,
          level: m.level,
          x: cx,
          y: cy,
          vx: 0,
          vy: -85,
          r: tier.radius,
          angle: 0,
          angVel: 0,
          age: 0.5,
          popScale: 1.32,
          merged: false,
        });

        // Subtle radial pop push to neighbors
        for (const nb of this.balls) {
          const dx = nb.x - cx;
          const dy = nb.y - cy;
          const d = Math.hypot(dx, dy);
          if (d > 1 && d < tier.radius * 2.4) {
            const push = (1 - d / (tier.radius * 2.4)) * 120;
            nb.vx += (dx / d) * push;
            nb.vy += (dy / d) * push - 40;
          }
        }

        if (m.level === MERGE_TIERS.length - 1) {
          this.megaCount += 1;
          mergeSfx.mega();
          this.shakeTimer = 0.4;
          this.shakeMag = 14;
          this.spawnPixelFx('explosion', cx, cy, 1.9, 1.1);
          this.showBanner('👑 合成终极巨无霸同学！！+1200！', 2.6);
        } else {
          mergeSfx.merge(m.level, this.combo);
          this.spawnPixelFx(m.level >= 5 ? 'pow' : 'pickup', cx, cy, 0.75 + m.level * 0.1, 1.35);
          if (m.level >= 5) {
            this.shakeTimer = 0.14;
            this.shakeMag = 5;
          }
        }

        this.spawnFloatText(
          cx,
          cy - tier.radius * 0.6,
          this.combo >= 2 ? `+${pts} (${this.combo}连合!)` : `+${pts}`,
          tier.color,
          m.level >= 6
        );
      }
    }
  }

  private finishMatch() {
    this.state = 'gameover';
    mergeSfx.gameOver();
    this.onGameOver({
      score: this.score,
      maxTier: this.maxTier,
      megaCount: this.megaCount,
      merges: this.merges,
    });
  }

  private emitHud() {
    this.onHud({
      score: this.score,
      maxTier: this.maxTier,
      megaCount: this.megaCount,
      currentLevel: this.currentLevel,
      nextLevel: this.nextLevel,
      shakesLeft: this.shakesLeft,
      hammersLeft: this.hammersLeft,
      swapsLeft: this.swapsLeft,
      hammerMode: this.hammerMode,
      dangerRatio: Math.min(1, this.dangerTimer / DANGER_LIMIT),
      combo: this.combo,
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
    ctx.clearRect(0, 0, cw, ch);

    const pad = 4;
    const scale = Math.min((cw - pad * 2) / (JAR_W + 8), (ch - pad * 2) / (JAR_H + 8));
    const sx = this.shakeTimer > 0 ? (Math.random() - 0.5) * this.shakeMag * 2 : 0;
    const sy = this.shakeTimer > 0 ? (Math.random() - 0.5) * this.shakeMag * 2 : 0;
    const ox = (cw - JAR_W * scale) / 2 + sx * scale;
    const oy = (ch - JAR_H * scale) / 2 + sy * scale;

    this.jarScale = scale;
    this.jarOx = ox;
    this.jarOy = oy;

    ctx.save();
    ctx.translate(ox, oy);
    ctx.scale(scale, scale);

    // Glass arcade jar backdrop
    const jarGrad = ctx.createLinearGradient(0, 0, 0, JAR_H);
    jarGrad.addColorStop(0, 'rgba(30, 41, 59, 0.72)');
    jarGrad.addColorStop(1, 'rgba(15, 23, 42, 0.95)');
    ctx.fillStyle = jarGrad;
    ctx.beginPath();
    ctx.roundRect(0, 0, JAR_W, JAR_H, [8, 8, 22, 22]);
    ctx.fill();

    // Danger line
    const dangerRatio = Math.min(1, this.dangerTimer / DANGER_LIMIT);
    ctx.save();
    ctx.strokeStyle = dangerRatio > 0 ? '#fb7185' : 'rgba(248, 113, 113, 0.45)';
    ctx.lineWidth = dangerRatio > 0 ? 3.5 : 2;
    ctx.setLineDash([10, 8]);
    ctx.beginPath();
    ctx.moveTo(6, DANGER_Y);
    ctx.lineTo(JAR_W - 6, DANGER_Y);
    ctx.stroke();
    ctx.setLineDash([]);
    if (dangerRatio > 0) {
      ctx.font = '900 15px "PingFang SC", sans-serif';
      ctx.fillStyle = '#fb7185';
      ctx.textAlign = 'right';
      ctx.fillText(`⚠️ 即将溢出 ${(DANGER_LIMIT - this.dangerTimer).toFixed(1)}s`, JAR_W - 10, DANGER_Y - 8);
    }
    ctx.restore();

    // Drop guide & preview ball at top rail
    if (this.state === 'playing' && !this.hammerMode && this.dropCd <= 0.1) {
      const curTier = MERGE_TIERS[this.currentLevel];
      ctx.save();
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.25)';
      ctx.lineWidth = 2;
      ctx.setLineDash([6, 6]);
      ctx.beginPath();
      ctx.moveTo(this.aimX, DROP_Y + curTier.radius);
      ctx.lineTo(this.aimX, JAR_H - 4);
      ctx.stroke();
      ctx.restore();

      this.drawHeadBall(ctx, this.aimX, DROP_Y, curTier.radius, this.currentLevel, 0, 1, false);
    }

    // All physics balls inside jar
    const panic = dangerRatio > 0.15;
    for (const b of this.balls) {
      this.drawHeadBall(ctx, b.x, b.y, b.r, b.level, b.angle, b.popScale, panic);
    }

    // Jar neon glass walls (left, bottom, right)
    ctx.save();
    ctx.strokeStyle = this.hammerMode
      ? '#fb7185'
      : dangerRatio > 0
      ? '#f43f5e'
      : 'rgba(148, 163, 184, 0.55)';
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(0, JAR_H - 18);
    ctx.quadraticCurveTo(0, JAR_H, 18, JAR_H);
    ctx.lineTo(JAR_W - 18, JAR_H);
    ctx.quadraticCurveTo(JAR_W, JAR_H, JAR_W, JAR_H - 18);
    ctx.lineTo(JAR_W, 0);
    ctx.stroke();
    ctx.restore();

    // PixelFX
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

    // Floating score texts
    for (const t of this.floatTexts) {
      ctx.save();
      ctx.globalAlpha = Math.min(1, t.life * 2);
      ctx.font = t.big
        ? '900 22px "PingFang SC", "Impact", sans-serif'
        : '900 17px "PingFang SC", "Impact", sans-serif';
      ctx.textAlign = 'center';
      ctx.lineWidth = 4;
      ctx.strokeStyle = '#090d1f';
      ctx.strokeText(t.text, t.x, t.y);
      ctx.fillStyle = t.color;
      ctx.fillText(t.text, t.x, t.y);
      ctx.restore();
    }

    // Banner
    if (this.bannerTimer > 0 && this.bannerText) {
      ctx.save();
      ctx.globalAlpha = Math.min(1, this.bannerTimer * 2);
      ctx.font = '900 24px "PingFang SC", "Impact", sans-serif';
      ctx.textAlign = 'center';
      ctx.lineWidth = 6;
      ctx.strokeStyle = '#090d1f';
      ctx.strokeText(this.bannerText, JAR_W / 2, 145);
      ctx.fillStyle = '#fde047';
      ctx.fillText(this.bannerText, JAR_W / 2, 145);
      ctx.restore();
    }

    ctx.restore();
  }

  private drawHeadBall(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    r: number,
    level: number,
    angle: number,
    popScale: number,
    panic: boolean
  ) {
    const tier = MERGE_TIERS[level];
    const roster = this.assets.roster;
    const ch = roster[tier.charSlot % roster.length];
    const headImg = ch ? this.assets.heads.get(ch.id) : undefined;

    ctx.save();
    ctx.translate(x, y);
    ctx.scale(popScale, popScale);
    ctx.rotate(angle);

    // Glowing orb body
    ctx.fillStyle = tier.bg;
    ctx.strokeStyle = tier.color;
    ctx.lineWidth = level >= 8 ? 5 : 3.5;
    if (level === MERGE_TIERS.length - 1) {
      ctx.shadowColor = '#fde047';
      ctx.shadowBlur = 18;
    }
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.shadowBlur = 0;

    // Clipped classmate head filling the ball!
    ctx.save();
    ctx.beginPath();
    ctx.arc(0, 0, r - 2, 0, Math.PI * 2);
    ctx.clip();

    if (headImg && headImg.complete) {
      const expr = panic ? EXPR.TENSE : tier.expr;
      const col = expr % 5;
      const row = Math.floor(expr / 5);
      const drawSize = r * 2.45;
      ctx.drawImage(
        headImg,
        col * 256,
        row * 256,
        256,
        256,
        -drawSize / 2,
        -drawSize / 2 - r * 0.05,
        drawSize,
        drawSize
      );
    }
    ctx.restore();

    // Glossy bubble highlight
    ctx.fillStyle = 'rgba(255, 255, 255, 0.22)';
    ctx.beginPath();
    ctx.ellipse(-r * 0.28, -r * 0.34, r * 0.34, r * 0.18, -0.5, 0, Math.PI * 2);
    ctx.fill();

    // Crown on Lv.9 Mega Head
    if (level === MERGE_TIERS.length - 1) {
      ctx.font = `${Math.round(r * 0.48)}px sans-serif`;
      ctx.textAlign = 'center';
      ctx.fillText('👑', 0, -r * 0.62);
    }

    ctx.restore();
  }
}
