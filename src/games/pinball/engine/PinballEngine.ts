import type { CharacterConfig } from '../../../types.ts';
import type { PinballAssets } from './assets.ts';
import { pinballSfx } from './audio.ts';
import {
  BALL_R,
  BALL_SPEED,
  BOARD_H,
  BOARD_W,
  CELL_H,
  CELL_W,
  COLS,
  DANGER_ROW,
  EXPR,
  LAUNCH_Y,
  TOP_OFFSET,
} from './config.ts';

export interface PinballHudSnapshot {
  wave: number;
  score: number;
  ballCount: number;
  turnCombo: number;
  shooting: boolean;
  speedMult: number;
}

export interface PinballResult {
  wave: number;
  score: number;
  maxCombo: number;
  kills: number;
  ballCount: number;
  char: CharacterConfig;
}

type BlockKind = 'monster' | 'boss' | 'bomb' | 'plus' | 'laser';

interface Block {
  id: number;
  kind: BlockKind;
  col: number;
  row: number;
  wCells: number;
  hCells: number;
  hp: number;
  maxHp: number;
  monsterIdx: number; // -1 for slime, 0..9 for monsters.webp
  hitFlash: number;
  triggeredThisTurn?: boolean;
  laserCooldown?: number;
}

interface Ball {
  x: number;
  y: number;
  vx: number;
  vy: number;
  angle: number;
  active: boolean;
}

interface LaserBeam {
  y: number;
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
  big?: boolean;
}

export class PinballEngine {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private assets: PinballAssets;
  private onHud: (snap: PinballHudSnapshot) => void;
  private onGameOver: (res: PinballResult) => void;

  private rafId = 0;
  private lastTime = 0;
  private state: 'idle' | 'aiming' | 'shooting' | 'paused' | 'gameover' = 'idle';
  private hudTimer = 0;

  private char!: CharacterConfig;
  private headImg?: HTMLImageElement;

  private wave = 1;
  private score = 0;
  private kills = 0;
  private ballCount = 3;
  private pendingExtraBalls = 0;
  private turnCombo = 0;
  private maxCombo = 0;

  private launchX = BOARD_W / 2;
  private nextLaunchX: number | null = null;
  private aimAngle = -Math.PI / 2;
  private isDragging = false;
  private pointerInBoard = false;

  private ballsToFire = 0;
  private fireDelay = 0;
  private fireDirX = 0;
  private fireDirY = -1;
  private speedMult = 1;

  private blocks: Block[] = [];
  private balls: Ball[] = [];
  private lasers: LaserBeam[] = [];
  private pixelFx: PixelFxInst[] = [];
  private floatTexts: FloatText[] = [];
  private nextId = 1;

  private shakeTimer = 0;
  private shakeMag = 0;
  private boardScale = 1;
  private boardOx = 0;
  private boardOy = 0;
  private elapsed = 0;

  private onPointerMove: (e: PointerEvent) => void;
  private onPointerDown: (e: PointerEvent) => void;
  private onPointerUp: (e: PointerEvent) => void;

  constructor(
    canvas: HTMLCanvasElement,
    assets: PinballAssets,
    callbacks: {
      onHud: (snap: PinballHudSnapshot) => void;
      onGameOver: (res: PinballResult) => void;
    }
  ) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d')!;
    this.assets = assets;
    this.onHud = callbacks.onHud;
    this.onGameOver = callbacks.onGameOver;

    this.onPointerMove = (e) => {
      if (this.state !== 'aiming') return;
      const pt = this.clientToBoard(e.clientX, e.clientY);
      this.pointerInBoard = true;
      this.updateAimFromPoint(pt.x, pt.y);
    };

    this.onPointerDown = (e) => {
      if (this.state !== 'aiming') return;
      const pt = this.clientToBoard(e.clientX, e.clientY);
      this.isDragging = true;
      this.pointerInBoard = true;
      this.updateAimFromPoint(pt.x, pt.y);
    };

    this.onPointerUp = (e) => {
      if (this.state !== 'aiming' || !this.isDragging) return;
      this.isDragging = false;
      const pt = this.clientToBoard(e.clientX, e.clientY);
      this.updateAimFromPoint(pt.x, pt.y);
      this.fireVolley();
    };

    canvas.addEventListener('pointermove', this.onPointerMove);
    canvas.addEventListener('pointerdown', this.onPointerDown);
    window.addEventListener('pointerup', this.onPointerUp);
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

  private clientToBoard(clientX: number, clientY: number): { x: number; y: number } {
    const rect = this.canvas.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const px = (clientX - rect.left) * dpr;
    const py = (clientY - rect.top) * dpr;
    return {
      x: (px - this.boardOx) / this.boardScale,
      y: (py - this.boardOy) / this.boardScale,
    };
  }

  private updateAimFromPoint(x: number, y: number) {
    // Support BOTH direct pointing above launch line AND pull-back slingshot below launch line
    let dx = x - this.launchX;
    let dy = y - LAUNCH_Y;
    if (dy > 16) {
      dx = -dx;
      dy = -dy;
    }
    if (dy > -24) dy = -24; // clamp minimum upward angle (~10°) so shots never stall horizontally
    let ang = Math.atan2(dy, dx);
    const minAng = -Math.PI + 0.17;
    const maxAng = -0.17;
    ang = Math.max(minAng, Math.min(maxAng, ang));
    this.aimAngle = ang;
  }

  start(char: CharacterConfig) {
    this.char = char;
    this.headImg = this.assets.heads.get(char.id);
    this.wave = 1;
    this.score = 0;
    this.kills = 0;
    this.ballCount = 3;
    this.pendingExtraBalls = 0;
    this.turnCombo = 0;
    this.maxCombo = 0;
    this.launchX = BOARD_W / 2;
    this.nextLaunchX = null;
    this.aimAngle = -Math.PI / 2;
    this.speedMult = 1;
    this.blocks = [];
    this.balls = [];
    this.lasers = [];
    this.pixelFx = [];
    this.floatTexts = [];
    this.elapsed = 0;

    this.spawnWaveRow(1);
    this.state = 'aiming';
    this.emitHud();
    this.lastTime = performance.now();
    cancelAnimationFrame(this.rafId);
    this.rafId = requestAnimationFrame(this.loop);
  }

  togglePause(): boolean {
    if (this.state === 'aiming' || this.state === 'shooting') {
      this.prevStateBeforePause = this.state;
      this.state = 'paused';
      return true;
    }
    if (this.state === 'paused') {
      this.state = this.prevStateBeforePause;
      this.lastTime = performance.now();
      return false;
    }
    return false;
  }
  private prevStateBeforePause: 'aiming' | 'shooting' = 'aiming';

  boostOrRecall() {
    if (this.state !== 'shooting') return;
    if (this.speedMult < 2.2) {
      this.speedMult = 2.5;
      this.emitHud();
    } else {
      // Instant recall all flying balls!
      this.ballsToFire = 0;
      this.balls = [];
      this.finishTurn();
    }
  }

  destroy() {
    cancelAnimationFrame(this.rafId);
    this.canvas.removeEventListener('pointermove', this.onPointerMove);
    this.canvas.removeEventListener('pointerdown', this.onPointerDown);
    window.removeEventListener('pointerup', this.onPointerUp);
  }

  private fireVolley() {
    this.state = 'shooting';
    this.turnCombo = 0;
    this.speedMult = 1;
    this.nextLaunchX = null;
    this.ballsToFire = this.ballCount;
    this.fireDelay = 0;
    this.fireDirX = Math.cos(this.aimAngle);
    this.fireDirY = Math.sin(this.aimAngle);
    this.balls = [];
    for (const b of this.blocks) {
      b.triggeredThisTurn = false;
      b.laserCooldown = 0;
    }
    this.emitHud();
  }

  private spawnWaveRow(waveNum: number) {
    const isBossWave = waveNum % 5 === 0;
    const occupied = new Set<number>();

    if (isBossWave) {
      const col = Math.floor(Math.random() * (COLS - 1));
      const bossHp = Math.round(waveNum * 7.5 + 16);
      this.blocks.push({
        id: this.nextId++,
        kind: 'boss',
        col,
        row: 0,
        wCells: 2,
        hCells: 2,
        hp: bossHp,
        maxHp: bossHp,
        monsterIdx: -2,
        hitFlash: 0,
      });
      occupied.add(col);
      occupied.add(col + 1);
    }

    // Always place 1 "+1 Ball" orb in an open slot
    const openCols = Array.from({ length: COLS }, (_, i) => i).filter((c) => !occupied.has(c));
    if (openCols.length > 0) {
      const plusCol = openCols.splice(Math.floor(Math.random() * openCols.length), 1)[0];
      this.blocks.push({
        id: this.nextId++,
        kind: 'plus',
        col: plusCol,
        row: 0,
        wCells: 1,
        hCells: 1,
        hp: 1,
        maxHp: 1,
        monsterIdx: -1,
        hitFlash: 0,
      });
    }

    // Fill remaining columns with monsters, bombs, or laser crystals
    for (const c of openCols) {
      const roll = Math.random();
      if (roll < 0.1) {
        this.blocks.push({
          id: this.nextId++,
          kind: 'bomb',
          col: c,
          row: 0,
          wCells: 1,
          hCells: 1,
          hp: 1,
          maxHp: 1,
          monsterIdx: -1,
          hitFlash: 0,
        });
      } else if (roll < 0.18) {
        this.blocks.push({
          id: this.nextId++,
          kind: 'laser',
          col: c,
          row: 0,
          wCells: 1,
          hCells: 1,
          hp: 1,
          maxHp: 1,
          monsterIdx: -1,
          hitFlash: 0,
        });
      } else if (roll < 0.72) {
        const hp = Math.max(1, Math.round(waveNum * (1.2 + Math.random() * 1.1)));
        const mPool = [-1, 0, 1, 3, 5, 9];
        this.blocks.push({
          id: this.nextId++,
          kind: 'monster',
          col: c,
          row: 0,
          wCells: 1,
          hCells: 1,
          hp,
          maxHp: hp,
          monsterIdx: mPool[Math.floor(Math.random() * mPool.length)],
          hitFlash: 0,
        });
      }
    }
  }

  private getBlockRect(b: Block) {
    const pad = 5;
    return {
      x: b.col * CELL_W + pad,
      y: TOP_OFFSET + b.row * CELL_H + pad,
      w: b.wCells * CELL_W - pad * 2,
      h: b.hCells * CELL_H - pad * 2,
    };
  }

  private loop = (now: number) => {
    this.rafId = requestAnimationFrame(this.loop);
    const rawDt = Math.min(0.04, Math.max(0.001, (now - this.lastTime) / 1000));
    this.lastTime = now;

    if (this.state === 'aiming' || this.state === 'shooting') {
      this.update(rawDt);
    }
    this.render();
  };

  private update(rawDt: number) {
    this.elapsed += rawDt;
    if (this.shakeTimer > 0) this.shakeTimer -= rawDt;

    for (const b of this.blocks) {
      if (b.hitFlash > 0) b.hitFlash = Math.max(0, b.hitFlash - rawDt);
      if (b.laserCooldown && b.laserCooldown > 0) b.laserCooldown -= rawDt;
    }

    if (this.state === 'shooting') {
      const dt = rawDt * this.speedMult;

      // Stream out volley balls
      if (this.ballsToFire > 0) {
        this.fireDelay -= dt;
        if (this.fireDelay <= 0) {
          this.fireDelay = 0.068;
          this.ballsToFire -= 1;
          this.balls.push({
            x: this.launchX,
            y: LAUNCH_Y,
            vx: this.fireDirX * BALL_SPEED,
            vy: this.fireDirY * BALL_SPEED,
            angle: 0,
            active: true,
          });
          pinballSfx.launch();
        }
      }

      // Multi-substep ball physics
      const subSteps = 3;
      const subDt = dt / subSteps;
      for (let s = 0; s < subSteps; s++) {
        this.stepBalls(subDt);
      }

      // Check if all balls returned
      if (this.ballsToFire === 0 && this.balls.every((b) => !b.active)) {
        this.finishTurn();
      }
    }

    // Update FX
    for (let i = this.lasers.length - 1; i >= 0; i--) {
      this.lasers[i].life -= rawDt;
      if (this.lasers[i].life <= 0) this.lasers.splice(i, 1);
    }
    for (let i = this.pixelFx.length - 1; i >= 0; i--) {
      const fx = this.pixelFx[i];
      fx.frame += rawDt * fx.def.fps * fx.speed;
      if (fx.frame >= fx.def.count) this.pixelFx.splice(i, 1);
    }
    for (let i = this.floatTexts.length - 1; i >= 0; i--) {
      const t = this.floatTexts[i];
      t.life -= rawDt;
      t.y -= 45 * rawDt;
      if (t.life <= 0) this.floatTexts.splice(i, 1);
    }

    this.hudTimer -= rawDt;
    if (this.hudTimer <= 0) {
      this.hudTimer = 0.08;
      this.emitHud();
    }
  }

  private stepBalls(dt: number) {
    for (const ball of this.balls) {
      if (!ball.active) continue;
      ball.x += ball.vx * dt;
      ball.y += ball.vy * dt;
      ball.angle += (ball.vx * dt) / BALL_R;

      // Walls
      if (ball.x - BALL_R < 0) {
        ball.x = BALL_R;
        ball.vx = Math.abs(ball.vx);
      } else if (ball.x + BALL_R > BOARD_W) {
        ball.x = BOARD_W - BALL_R;
        ball.vx = -Math.abs(ball.vx);
      }
      if (ball.y - BALL_R < TOP_OFFSET) {
        ball.y = TOP_OFFSET + BALL_R;
        ball.vy = Math.abs(ball.vy);
      }

      // Anti-horizontal infinite bounce nudge
      if (Math.abs(ball.vy) < 95) {
        ball.vy += (ball.vy >= 0 ? 1 : -1) * 140 * dt;
      }

      // Returned to bottom launch line!
      if (ball.y >= LAUNCH_Y && ball.vy > 0) {
        ball.active = false;
        if (this.nextLaunchX === null) {
          this.nextLaunchX = Math.max(BALL_R + 12, Math.min(BOARD_W - BALL_R - 12, ball.x));
        }
        continue;
      }

      // Collide with blocks
      for (let i = this.blocks.length - 1; i >= 0; i--) {
        const blk = this.blocks[i];
        const rect = this.getBlockRect(blk);
        const cx = rect.x + rect.w / 2;
        const cy = rect.y + rect.h / 2;

        // Pass-through orbs (plus ball & laser crystal)
        if (blk.kind === 'plus' || blk.kind === 'laser') {
          if (Math.hypot(ball.x - cx, ball.y - cy) < BALL_R + 22) {
            if (blk.kind === 'plus') {
              this.blocks.splice(i, 1);
              this.pendingExtraBalls += 1;
              pinballSfx.plusBall();
              this.spawnPixelFx('pickup', cx, cy, 0.9, 1.4);
              this.spawnFloatText(cx, cy - 12, '+1 球!', '#4ade80', true);
            } else if (!blk.laserCooldown || blk.laserCooldown <= 0) {
              blk.triggeredThisTurn = true;
              blk.laserCooldown = 0.14;
              this.triggerRowLaser(blk.row, cy);
            }
          }
          continue;
        }

        // Solid circle vs AABB
        const closestX = Math.max(rect.x, Math.min(ball.x, rect.x + rect.w));
        const closestY = Math.max(rect.y, Math.min(ball.y, rect.y + rect.h));
        const dx = ball.x - closestX;
        const dy = ball.y - closestY;
        const dist2 = dx * dx + dy * dy;

        if (dist2 < BALL_R * BALL_R) {
          // Reflect ball along dominant penetration normal
          if (Math.abs(dx) > Math.abs(dy)) {
            ball.vx = dx >= 0 ? Math.abs(ball.vx) : -Math.abs(ball.vx);
            ball.x = dx >= 0 ? rect.x + rect.w + BALL_R : rect.x - BALL_R;
          } else {
            ball.vy = dy >= 0 ? Math.abs(ball.vy) : -Math.abs(ball.vy);
            ball.y = dy >= 0 ? rect.y + rect.h + BALL_R : rect.y - BALL_R;
          }

          this.turnCombo += 1;
          if (this.turnCombo > this.maxCombo) this.maxCombo = this.turnCombo;
          this.hitBlock(blk, 1);
          break;
        }
      }
    }
  }

  private hitBlock(blk: Block, dmg: number) {
    const rect = this.getBlockRect(blk);
    const cx = rect.x + rect.w / 2;
    const cy = rect.y + rect.h / 2;

    if (blk.kind === 'bomb') {
      const idx = this.blocks.indexOf(blk);
      if (idx !== -1) this.blocks.splice(idx, 1);
      pinballSfx.explode();
      this.shakeTimer = 0.28;
      this.shakeMag = 10;
      this.spawnPixelFx('explosion', cx, cy, 1.8, 1.2);
      this.spawnFloatText(cx, cy - 16, '💥 3×3大爆炸!', '#fde047', true);

      const blastDmg = Math.max(6, Math.round(this.wave * 2.5));
      for (let i = this.blocks.length - 1; i >= 0; i--) {
        const nb = this.blocks[i];
        if (nb.kind === 'plus' || nb.kind === 'laser') continue;
        if (Math.abs(nb.col - blk.col) <= 1 && Math.abs(nb.row - blk.row) <= 1) {
          this.hitBlock(nb, blastDmg);
        }
      }
      return;
    }

    blk.hp -= dmg;
    blk.hitFlash = 0.1;
    this.score += dmg * 10;
    pinballSfx.bounce(this.turnCombo);

    if (blk.hp <= 0) {
      const idx = this.blocks.indexOf(blk);
      if (idx !== -1) this.blocks.splice(idx, 1);
      this.kills += 1;
      this.spawnPixelFx(blk.kind === 'boss' ? 'explosion' : 'pow', cx, cy, blk.kind === 'boss' ? 1.8 : 0.85, 1.3);
      if (blk.kind === 'boss') {
        this.pendingExtraBalls += 2;
        this.score += 500;
        this.shakeTimer = 0.35;
        this.shakeMag = 12;
        this.spawnFloatText(cx, cy - 20, '👑 史莱姆王击破! +2球!', '#fde047', true);
      }
    }
  }

  private triggerRowLaser(row: number, y: number) {
    pinballSfx.laser();
    this.lasers.push({ y, life: 0.18, maxLife: 0.18 });
    for (let i = this.blocks.length - 1; i >= 0; i--) {
      const blk = this.blocks[i];
      if (blk.kind === 'monster' || blk.kind === 'boss') {
        if (row >= blk.row && row < blk.row + blk.hCells) {
          this.hitBlock(blk, 2);
        }
      }
    }
  }

  private finishTurn() {
    if (this.nextLaunchX !== null) {
      this.launchX = this.nextLaunchX;
    }
    this.ballCount += this.pendingExtraBalls;
    this.pendingExtraBalls = 0;
    this.speedMult = 1;

    // Remove triggered laser crystals
    this.blocks = this.blocks.filter((b) => !(b.kind === 'laser' && b.triggeredThisTurn));

    // Advance all blocks down 1 row
    let breached = false;
    for (let i = this.blocks.length - 1; i >= 0; i--) {
      const b = this.blocks[i];
      b.row += 1;
      const bottomRow = b.row + b.hCells - 1;
      if (bottomRow >= DANGER_ROW) {
        if (b.kind === 'monster' || b.kind === 'boss') {
          breached = true;
        } else {
          this.blocks.splice(i, 1);
        }
      }
    }

    if (breached) {
      this.state = 'gameover';
      pinballSfx.gameOver();
      this.onGameOver({
        wave: this.wave,
        score: this.score,
        maxCombo: this.maxCombo,
        kills: this.kills,
        ballCount: this.ballCount,
        char: this.char,
      });
      return;
    }

    this.wave += 1;
    this.spawnWaveRow(this.wave);
    this.state = 'aiming';
    this.emitHud();
  }

  private spawnPixelFx(key: string, x: number, y: number, scale = 1, speed = 1) {
    const def = this.assets.fxBank.get(key);
    if (!def) return;
    this.pixelFx.push({ def, x, y, frame: 0, scale, speed });
  }

  private spawnFloatText(x: number, y: number, text: string, color: string, big = false) {
    this.floatTexts.push({ x, y, text, color, life: 0.9, big });
  }

  private emitHud() {
    this.onHud({
      wave: this.wave,
      score: this.score,
      ballCount: this.ballCount,
      turnCombo: this.turnCombo,
      shooting: this.state === 'shooting',
      speedMult: this.speedMult,
    });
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
    ctx.fillStyle = '#090d1f';
    ctx.fillRect(0, 0, cw, ch);

    const pad = 6;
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

    // Arena background
    const bg = ctx.createLinearGradient(0, TOP_OFFSET, 0, BOARD_H);
    bg.addColorStop(0, '#131c38');
    bg.addColorStop(1, '#0c1226');
    ctx.fillStyle = bg;
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.45)';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.roundRect(0, TOP_OFFSET, BOARD_W, BOARD_H - TOP_OFFSET, 14);
    ctx.fill();
    ctx.stroke();

    // Danger bottom line (row 7)
    const dangerY = TOP_OFFSET + DANGER_ROW * CELL_H;
    ctx.strokeStyle = 'rgba(244, 63, 94, 0.45)';
    ctx.lineWidth = 2;
    ctx.setLineDash([8, 8]);
    ctx.beginPath();
    ctx.moveTo(8, dangerY);
    ctx.lineTo(BOARD_W - 8, dangerY);
    ctx.stroke();
    ctx.setLineDash([]);

    // Draw blocks
    for (const blk of this.blocks) {
      this.drawBlock(ctx, blk);
    }

    // Horizontal laser beams
    for (const lb of this.lasers) {
      ctx.save();
      ctx.globalAlpha = lb.life / lb.maxLife;
      ctx.fillStyle = '#a855f7';
      ctx.fillRect(4, lb.y - 10, BOARD_W - 8, 20);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(4, lb.y - 4, BOARD_W - 8, 8);
      ctx.restore();
    }

    // Aim trajectory preview (with 1st wall bounce!)
    if (this.state === 'aiming' && (this.isDragging || this.pointerInBoard)) {
      this.drawAimRay(ctx);
    }

    // Launcher classmate head at bottom
    const expr = this.turnCombo >= 20 ? EXPR.CELEBRATE : this.turnCombo >= 6 ? EXPR.LAUGH : this.state === 'shooting' ? EXPR.SHOUT : EXPR.SMILE;
    this.drawHeadOrb(ctx, this.launchX, LAUNCH_Y, BALL_R + 5, 0, expr);
    ctx.font = '900 14px "Impact", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = '#fde047';
    ctx.fillText(`×${this.ballCount}`, this.launchX, LAUNCH_Y + BALL_R + 18);

    // Flying classmate head balls
    for (const ball of this.balls) {
      if (!ball.active) continue;
      this.drawHeadOrb(ctx, ball.x, ball.y, BALL_R, ball.angle, expr);
    }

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
        ctx.drawImage(fx.def.img, col * fx.def.frameW, row * fx.def.frameH, fx.def.frameW, fx.def.frameH, fx.x - dw / 2, fx.y - dh / 2, dw, dh);
      }
      ctx.restore();
    }

    // Floating texts
    for (const t of this.floatTexts) {
      ctx.save();
      ctx.globalAlpha = Math.min(1, t.life * 2);
      ctx.font = t.big ? '900 22px "PingFang SC", "Impact", sans-serif' : '900 16px "PingFang SC", sans-serif';
      ctx.textAlign = 'center';
      ctx.lineWidth = 4;
      ctx.strokeStyle = '#090d1f';
      ctx.strokeText(t.text, t.x, t.y);
      ctx.fillStyle = t.color;
      ctx.fillText(t.text, t.x, t.y);
      ctx.restore();
    }

    ctx.restore();
  }

  private drawAimRay(ctx: CanvasRenderingContext2D) {
    let x = this.launchX;
    let y = LAUNCH_Y;
    let dx = Math.cos(this.aimAngle);
    let dy = Math.sin(this.aimAngle);

    ctx.save();
    ctx.strokeStyle = 'rgba(250, 204, 21, 0.75)';
    ctx.lineWidth = 3;
    ctx.setLineDash([8, 8]);
    ctx.beginPath();
    ctx.moveTo(x, y);

    let remaining = 440;
    for (let bounce = 0; bounce < 2 && remaining > 0; bounce++) {
      let tWall = remaining;
      let hitSide = false;
      if (dx < -0.001) {
        const tx = (BALL_R - x) / dx;
        if (tx > 0 && tx < tWall) {
          tWall = tx;
          hitSide = true;
        }
      } else if (dx > 0.001) {
        const tx = (BOARD_W - BALL_R - x) / dx;
        if (tx > 0 && tx < tWall) {
          tWall = tx;
          hitSide = true;
        }
      }
      if (dy < -0.001) {
        const ty = (TOP_OFFSET + BALL_R - y) / dy;
        if (ty > 0 && ty < tWall) {
          tWall = ty;
          hitSide = false;
        }
      }
      x += dx * tWall;
      y += dy * tWall;
      ctx.lineTo(x, y);
      remaining -= tWall;
      if (hitSide) dx = -dx;
      else dy = -dy;
    }
    ctx.stroke();
    ctx.restore();
  }

  private drawBlock(ctx: CanvasRenderingContext2D, blk: Block) {
    const rect = this.getBlockRect(blk);
    const cx = rect.x + rect.w / 2;
    const cy = rect.y + rect.h / 2;

    ctx.save();
    if (blk.kind === 'plus') {
      const pulse = 1 + Math.sin(this.elapsed * 6) * 0.12;
      ctx.fillStyle = 'rgba(74, 222, 128, 0.25)';
      ctx.strokeStyle = '#4ade80';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(cx, cy, 20 * pulse, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.font = '900 15px "Impact", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = '#bbf7d0';
      ctx.fillText('+1球', cx, cy + 5);
      ctx.restore();
      return;
    }

    if (blk.kind === 'laser') {
      const pulse = 1 + Math.sin(this.elapsed * 8) * 0.1;
      ctx.fillStyle = 'rgba(168, 85, 247, 0.28)';
      ctx.strokeStyle = '#c084fc';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(cx, cy, 20 * pulse, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.font = '20px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('⚡', cx, cy + 7);
      ctx.restore();
      return;
    }

    // Solid Monster / Boss / Bomb Tile
    const hpRatio = blk.hp / Math.max(1, blk.maxHp);
    const borderCol =
      blk.kind === 'bomb'
        ? '#fb923c'
        : blk.kind === 'boss'
        ? '#f43f5e'
        : hpRatio > 0.5
        ? '#38bdf8'
        : '#facc15';

    ctx.fillStyle = blk.hitFlash > 0 ? 'rgba(255,255,255,0.45)' : 'rgba(15, 23, 42, 0.85)';
    ctx.strokeStyle = borderCol;
    ctx.lineWidth = blk.kind === 'boss' ? 4 : 2.5;
    ctx.beginPath();
    ctx.roundRect(rect.x, rect.y, rect.w, rect.h, 12);
    ctx.fill();
    ctx.stroke();

    if (blk.kind === 'bomb' && this.assets.items) {
      ctx.drawImage(this.assets.items, 6 * 160, 1 * 160, 160, 160, cx - 24, cy - 24, 48, 48);
    } else if (blk.kind === 'boss' && this.assets.slimeKing) {
      const f = Math.floor(this.elapsed * 7) % 8;
      ctx.drawImage(this.assets.slimeKing, f * 192, 0, 192, 192, cx - 52, cy - 54, 104, 104);
    } else if (blk.monsterIdx === -1 && this.assets.slime) {
      const f = Math.floor(this.elapsed * 7) % 8;
      ctx.drawImage(this.assets.slime, f * 128, 0, 128, 128, cx - 24, cy - 26, 48, 48);
    } else if (this.assets.monsters) {
      const col = blk.monsterIdx % 4;
      const row = Math.floor(blk.monsterIdx / 4);
      ctx.drawImage(this.assets.monsters, col * 160, row * 160, 160, 160, cx - 24, cy - 26, 48, 48);
    }

    // HP pill
    if (blk.kind !== 'bomb') {
      ctx.font = blk.kind === 'boss' ? '900 20px "Impact", sans-serif' : '900 15px "Impact", sans-serif';
      ctx.textAlign = 'center';
      ctx.lineWidth = 4;
      ctx.strokeStyle = '#090d1f';
      ctx.strokeText(`${blk.hp}`, cx, rect.y + rect.h - 6);
      ctx.fillStyle = '#ffffff';
      ctx.fillText(`${blk.hp}`, cx, rect.y + rect.h - 6);
    }

    ctx.restore();
  }

  private drawHeadOrb(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    r: number,
    angle: number,
    expr: number
  ) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(angle);

    ctx.fillStyle = '#0f172a';
    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(0, 0, r - 1.5, 0, Math.PI * 2);
    ctx.clip();

    if (this.headImg && this.headImg.complete) {
      const col = expr % 5;
      const row = Math.floor(expr / 5);
      const sz = r * 2.5;
      ctx.drawImage(this.headImg, col * 256, row * 256, 256, 256, -sz / 2, -sz / 2, sz, sz);
    }
    ctx.restore();
  }
}
