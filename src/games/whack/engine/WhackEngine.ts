import type { CharacterConfig } from '../../../types.ts';
import type { WhackAssets } from './assets.ts';
import { whackSfx } from './audio.ts';
import {
  ARCADE_DURATION,
  ENDLESS_LIVES,
  EXPR,
  FEVER_THRESHOLD,
  HOLE_KEYS,
  HOLE_KEY_LABELS,
  HONOR_LINES,
  SLACKER_LINES,
  type WhackMode,
} from './config.ts';

export type MoleKind = 'slacker' | 'gold' | 'honor' | 'bomb' | 'boss';

export interface WhackHudSnapshot {
  mode: WhackMode;
  score: number;
  combo: number;
  maxCombo: number;
  timeLeft: number;
  elapsed: number;
  lives: number;
  fever: boolean;
  hits: number;
  bossesKo: number;
}

export interface WhackResult {
  mode: WhackMode;
  score: number;
  maxCombo: number;
  hits: number;
  misses: number;
  badHits: number;
  bossesKo: number;
  elapsed: number;
  rankLabel: string;
  mvpCharId: string;
}

interface HoleMole {
  kind: MoleKind;
  char: CharacterConfig;
  headImg?: HTMLImageElement;
  expr: number;
  tag: string;
  hp: number;
  maxHp: number;
  pop: number; // 0..1 vertical emergence
  phase: 'rising' | 'up' | 'falling' | 'hit';
  stayTimer: number;
  hitTimer: number;
  hitFlash: number;
  animTime: number;
}

interface HoleRect {
  idx: number;
  cx: number;
  cy: number;
  w: number;
  h: number;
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

interface MalletSwing {
  x: number;
  y: number;
  timer: number;
  maxTimer: number;
}

export class WhackEngine {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private assets: WhackAssets;
  private onHud: (snap: WhackHudSnapshot) => void;
  private onGameOver: (res: WhackResult) => void;

  private rafId = 0;
  private lastTime = 0;
  private state: 'idle' | 'playing' | 'paused' | 'gameover' = 'idle';
  private hudTimer = 0;

  private mode: WhackMode = 'arcade';
  private score = 0;
  private combo = 0;
  private maxCombo = 0;
  private hits = 0;
  private misses = 0;
  private badHits = 0;
  private bossesKo = 0;
  private timeLeft = ARCADE_DURATION;
  private elapsed = 0;
  private lives = ENDLESS_LIVES;
  private bonusFeverTimer = 0;

  private holes: Array<HoleMole | null> = Array(9).fill(null);
  private holeRects: HoleRect[] = [];
  private spawnTimer = 0.4;
  private bossCd = 16;

  private pixelFx: PixelFxInst[] = [];
  private floatTexts: FloatText[] = [];
  private swings: MalletSwing[] = [];
  private mouseX = -200;
  private mouseY = -200;
  private malletAngle = 0;

  private shakeTimer = 0;
  private shakeMag = 0;
  private flashAlpha = 0;
  private flashColor = '#ffffff';
  private bannerText = '';
  private bannerTimer = 0;

  private onPointerDown: (e: PointerEvent) => void;
  private onPointerMove: (e: PointerEvent) => void;
  private onKeyDown: (e: KeyboardEvent) => void;

  constructor(
    canvas: HTMLCanvasElement,
    assets: WhackAssets,
    callbacks: {
      onHud: (snap: WhackHudSnapshot) => void;
      onGameOver: (res: WhackResult) => void;
    }
  ) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d')!;
    this.assets = assets;
    this.onHud = callbacks.onHud;
    this.onGameOver = callbacks.onGameOver;

    this.onPointerMove = (e) => {
      const rect = this.canvas.getBoundingClientRect();
      this.mouseX = e.clientX - rect.left;
      this.mouseY = e.clientY - rect.top;
    };

    this.onPointerDown = (e) => {
      if (this.state !== 'playing') return;
      const rect = this.canvas.getBoundingClientRect();
      const x = e.clientX - rect.left;
      const y = e.clientY - rect.top;
      this.mouseX = x;
      this.mouseY = y;
      this.handleWhackAt(x, y);
    };

    this.onKeyDown = (e) => {
      if (this.state !== 'playing' || e.repeat) return;
      const idx = HOLE_KEYS.indexOf(e.code);
      if (idx !== -1 && this.holeRects[idx]) {
        const hr = this.holeRects[idx];
        this.mouseX = hr.cx;
        this.mouseY = hr.cy - hr.h * 0.15;
        this.whackHole(idx, hr.cx, hr.cy - hr.h * 0.15);
      }
    };

    canvas.addEventListener('pointermove', this.onPointerMove);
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
    this.computeHoleLayout(rect.width, rect.height);
  }

  private computeHoleLayout(viewW: number, viewH: number) {
    const padX = Math.max(36, viewW * 0.08);
    const padTop = Math.max(40, viewH * 0.1);
    const padBot = Math.max(24, viewH * 0.06);
    const availW = Math.min(960, viewW - padX * 2);
    const availH = Math.min(640, viewH - padTop - padBot);
    const cellW = availW / 3;
    const cellH = availH / 3;
    const startX = (viewW - availW) / 2;
    const startY = padTop + (viewH - padTop - padBot - availH) / 2;

    this.holeRects = [];
    for (let r = 0; r < 3; r++) {
      for (let c = 0; c < 3; c++) {
        this.holeRects.push({
          idx: r * 3 + c,
          cx: startX + (c + 0.5) * cellW,
          cy: startY + (r + 0.62) * cellH,
          w: Math.min(220, cellW * 0.78),
          h: Math.min(175, cellH * 0.78),
        });
      }
    }
  }

  start(mode: WhackMode) {
    this.mode = mode;
    this.score = 0;
    this.combo = 0;
    this.maxCombo = 0;
    this.hits = 0;
    this.misses = 0;
    this.badHits = 0;
    this.bossesKo = 0;
    this.timeLeft = ARCADE_DURATION;
    this.elapsed = 0;
    this.lives = ENDLESS_LIVES;
    this.bonusFeverTimer = 0;
    this.holes = Array(9).fill(null);
    this.pixelFx = [];
    this.floatTexts = [];
    this.swings = [];
    this.spawnTimer = 0.35;
    this.bossCd = 15;
    this.shakeTimer = 0;
    this.flashAlpha = 0;

    this.showBanner(
      mode === 'arcade' ? '🔨 狂砸摸鱼同学！别误伤三好学生和炸弹！' : '❤️ 无尽模式：3条命，别漏怪别误伤！',
      2.2
    );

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
    this.canvas.removeEventListener('pointermove', this.onPointerMove);
    this.canvas.removeEventListener('pointerdown', this.onPointerDown);
    window.removeEventListener('keydown', this.onKeyDown);
  }

  private isFever(): boolean {
    return this.bonusFeverTimer > 0 || (this.mode === 'arcade' && this.timeLeft <= FEVER_THRESHOLD && this.timeLeft > 0);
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
    this.elapsed += dt;
    if (this.shakeTimer > 0) this.shakeTimer -= dt;
    if (this.flashAlpha > 0) this.flashAlpha = Math.max(0, this.flashAlpha - dt * 2.5);
    if (this.bannerTimer > 0) this.bannerTimer -= dt;
    if (this.bonusFeverTimer > 0) this.bonusFeverTimer = Math.max(0, this.bonusFeverTimer - dt);
    if (this.malletAngle < 0) this.malletAngle = Math.min(0, this.malletAngle + dt * 7);

    if (this.mode === 'arcade') {
      const prevLeft = this.timeLeft;
      this.timeLeft = Math.max(0, this.timeLeft - dt);
      if (prevLeft > FEVER_THRESHOLD && this.timeLeft <= FEVER_THRESHOLD) {
        this.showBanner('🔥 FEVER TIME! 最后15秒得分 ×2 !!', 2.0);
        this.flashColor = '#f59e0b';
        this.flashAlpha = 0.28;
      }
      if (this.timeLeft <= 0) {
        this.finishMatch();
        return;
      }
    }

    // Spawner escalates smoothly over time
    this.spawnTimer -= dt;
    this.bossCd -= dt;
    const speedFactor = 1 + Math.min(1.6, this.elapsed / 42);
    const fever = this.isFever();

    if (this.spawnTimer <= 0) {
      this.spawnMole(speedFactor, fever);
      const baseInterval = fever ? 0.34 : Math.max(0.32, 0.92 / speedFactor);
      this.spawnTimer = baseInterval * (0.75 + Math.random() * 0.45);
    }

    // Update all 9 holes
    for (let i = 0; i < 9; i++) {
      const m = this.holes[i];
      if (!m) continue;
      m.animTime += dt;
      if (m.hitFlash > 0) m.hitFlash -= dt;

      if (m.phase === 'rising') {
        m.pop = Math.min(1, m.pop + dt * (m.kind === 'gold' ? 9.5 : 7.5));
        if (m.pop >= 1) m.phase = 'up';
      } else if (m.phase === 'up') {
        m.stayTimer -= dt;
        if (m.stayTimer <= 0) {
          m.phase = 'falling';
        }
      } else if (m.phase === 'falling') {
        m.pop -= dt * 7.5;
        if (m.pop <= 0) {
          // Missed a slacker in endless mode!
          if (m.kind === 'slacker') {
            this.misses++;
            this.combo = 0;
            if (this.mode === 'endless') {
              this.loseLife(i, '漏掉了!');
            }
          }
          this.holes[i] = null;
        }
      } else if (m.phase === 'hit') {
        m.hitTimer -= dt;
        m.pop = Math.max(0, m.pop - dt * 2.2);
        if (m.hitTimer <= 0) {
          this.holes[i] = null;
        }
      }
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
      t.y -= 55 * dt;
      if (t.life <= 0) this.floatTexts.splice(i, 1);
    }
    for (let i = this.swings.length - 1; i >= 0; i--) {
      this.swings[i].timer -= dt;
      if (this.swings[i].timer <= 0) this.swings.splice(i, 1);
    }

    this.hudTimer -= dt;
    if (this.hudTimer <= 0) {
      this.hudTimer = 0.1;
      this.emitHud();
    }
  }

  private spawnMole(speedFactor: number, fever: boolean) {
    const empty: number[] = [];
    for (let i = 0; i < 9; i++) {
      if (!this.holes[i]) empty.push(i);
    }
    if (empty.length === 0) return;

    const maxActive = fever ? 6 : Math.min(5, 2 + Math.floor(this.elapsed / 16));
    if (9 - empty.length >= maxActive) return;

    const slot = empty[Math.floor(Math.random() * empty.length)];
    const roster = this.assets.roster;
    const char = roster[Math.floor(Math.random() * roster.length)];
    const headImg = this.assets.heads.get(char.id);

    // Decide mole kind
    const hasBoss = this.holes.some((h) => h?.kind === 'boss');
    let kind: MoleKind = 'slacker';
    if (!hasBoss && this.bossCd <= 0 && this.elapsed > 12) {
      kind = 'boss';
      this.bossCd = 20;
    } else {
      const r = Math.random();
      if (this.bonusFeverTimer > 0) {
        // Boss Fever = pure jackpot party, no traps!
        kind = r < 0.25 ? 'gold' : 'slacker';
      } else if (r < 0.11) {
        kind = 'gold';
      } else if (r < 0.24) {
        kind = 'honor';
      } else if (r < 0.34) {
        kind = 'bomb';
      } else {
        kind = 'slacker';
      }
    }

    const baseStay =
      kind === 'boss'
        ? 3.8
        : kind === 'gold'
        ? Math.max(0.55, 0.95 / speedFactor)
        : Math.max(0.68, 1.45 / speedFactor);

    const expr =
      kind === 'honor'
        ? EXPR.SMILE
        : kind === 'gold'
        ? EXPR.CELEBRATE
        : [EXPR.LAUGH, EXPR.WINK, EXPR.COOL][Math.floor(Math.random() * 3)];

    const tag =
      kind === 'honor'
        ? HONOR_LINES[Math.floor(Math.random() * HONOR_LINES.length)]
        : kind === 'gold'
        ? '✨黄金双倍'
        : kind === 'boss'
        ? '👑教导主任 狂点!'
        : kind === 'bomb'
        ? '💣别点!'
        : SLACKER_LINES[Math.floor(Math.random() * SLACKER_LINES.length)];

    this.holes[slot] = {
      kind,
      char,
      headImg,
      expr,
      tag,
      hp: kind === 'boss' ? 5 : 1,
      maxHp: kind === 'boss' ? 5 : 1,
      pop: 0,
      phase: 'rising',
      stayTimer: baseStay,
      hitTimer: 0,
      hitFlash: 0,
      animTime: 0,
    };
  }

  private handleWhackAt(x: number, y: number) {
    this.malletAngle = -1.05;
    this.swings.push({ x, y, timer: 0.16, maxTimer: 0.16 });

    for (const hr of this.holeRects) {
      const dx = Math.abs(x - hr.cx);
      const dy = y - (hr.cy - hr.h * 0.24);
      if (dx <= hr.w * 0.52 && dy >= -hr.h * 0.58 && dy <= hr.h * 0.42) {
        this.whackHole(hr.idx, x, y);
        return;
      }
    }
    whackSfx.miss();
  }

  private whackHole(idx: number, fxX: number, fxY: number) {
    this.malletAngle = -1.05;
    this.swings.push({ x: fxX, y: fxY, timer: 0.16, maxTimer: 0.16 });

    const m = this.holes[idx];
    if (!m || m.phase === 'hit' || m.pop < 0.18) {
      whackSfx.miss();
      return;
    }

    const feverMult = this.isFever() ? 2 : 1;

    if (m.kind === 'honor' || m.kind === 'bomb') {
      // Penalty!
      m.phase = 'hit';
      m.hitTimer = 0.4;
      m.expr = EXPR.ANGRY;
      this.combo = 0;
      this.badHits++;
      const penalty = m.kind === 'honor' ? 200 : 150;
      this.score = Math.max(0, this.score - penalty);
      this.shakeTimer = 0.28;
      this.shakeMag = 11;
      this.flashColor = '#ef4444';
      this.flashAlpha = 0.35;
      whackSfx.badHit();
      this.spawnPixelFx(m.kind === 'bomb' ? 'explosion' : 'zap', fxX, fxY, 1.2, 1.3);
      this.spawnFloatText(
        fxX,
        fxY - 30,
        m.kind === 'honor' ? `❌ 误伤三好学生 -${penalty}` : `💥 炸弹 -${penalty}`,
        '#fb7185',
        true
      );
      if (this.mode === 'endless') {
        this.loseLife(idx, m.kind === 'honor' ? '误伤学霸!' : '踩雷了!');
      }
      this.emitHud();
      return;
    }

    if (m.kind === 'boss') {
      m.hp -= 1;
      m.hitFlash = 0.12;
      this.combo += 1;
      if (this.combo > this.maxCombo) this.maxCombo = this.combo;
      this.hits += 1;
      this.shakeTimer = 0.14;
      this.shakeMag = 7;

      if (m.hp > 0) {
        whackSfx.bonk(this.combo);
        this.spawnPixelFx('crit', fxX, fxY, 1.1, 1.3);
        this.spawnFloatText(fxX, fxY - 30, `暴击! 剩余 ${m.hp}`, '#fde047');
      } else {
        m.phase = 'hit';
        m.hitTimer = 0.42;
        this.bossesKo += 1;
        const pts = 800 * feverMult;
        this.score += pts;
        this.bonusFeverTimer = Math.max(this.bonusFeverTimer, 5.0);
        whackSfx.bossKo();
        this.shakeTimer = 0.35;
        this.shakeMag = 14;
        this.flashColor = '#fde047';
        this.flashAlpha = 0.35;
        this.spawnPixelFx('explosion', fxX, fxY, 1.7, 1.1);
        this.spawnFloatText(fxX, fxY - 36, `👑 击飞主任! +${pts}`, '#fde047', true);
        this.showBanner('🔥 5秒狂热派对！全员双倍得分无陷阱！', 2.0);
      }
      this.emitHud();
      return;
    }

    // Normal slacker or Golden rush mole!
    m.phase = 'hit';
    m.hitTimer = 0.32;
    m.expr = Math.random() < 0.5 ? EXPR.SURPRISED : EXPR.SAD;
    this.combo += 1;
    if (this.combo > this.maxCombo) this.maxCombo = this.combo;
    this.hits += 1;

    const comboMult = 1 + Math.min(2.0, Math.floor(this.combo / 5) * 0.25);
    const base = m.kind === 'gold' ? 350 : 100;
    const pts = Math.round(base * comboMult * feverMult);
    this.score += pts;

    if (m.kind === 'gold') {
      if (this.mode === 'arcade') this.timeLeft += 2;
      whackSfx.goldHit();
      this.spawnPixelFx('pickup', fxX, fxY, 1.4, 1.3);
      this.spawnFloatText(
        fxX,
        fxY - 34,
        this.mode === 'arcade' ? `✨ +${pts} (+2秒)` : `✨ +${pts}`,
        '#fde047',
        true
      );
    } else {
      whackSfx.bonk(this.combo);
      this.spawnPixelFx('pow', fxX, fxY, 1.05, 1.3);
      this.spawnFloatText(
        fxX,
        fxY - 28,
        this.combo >= 5 ? `+${pts} (${this.combo}连击!)` : `+${pts}`,
        this.combo >= 10 ? '#fde047' : '#4ade80'
      );
    }
    this.shakeTimer = 0.08;
    this.shakeMag = 4;
    this.emitHud();
  }

  private loseLife(holeIdx: number, reason: string) {
    this.lives = Math.max(0, this.lives - 1);
    const hr = this.holeRects[holeIdx];
    if (hr) {
      this.spawnFloatText(hr.cx, hr.cy - 50, `💔 ${reason}`, '#fb7185', true);
    }
    this.flashColor = '#ef4444';
    this.flashAlpha = 0.3;
    if (this.lives <= 0) {
      this.finishMatch();
    }
  }

  private finishMatch() {
    this.state = 'gameover';
    whackSfx.finish();
    const rankLabel =
      this.score >= 12000
        ? 'SSS · 教室纪律战神'
        : this.score >= 7500
        ? 'SS · 闪电木锤手'
        : this.score >= 4500
        ? 'S · 摸鱼终结者'
        : this.score >= 2200
        ? 'A · 值日小能手'
        : 'B · 佛系敲敲乐';

    const mvp = this.assets.roster[Math.floor(Math.random() * this.assets.roster.length)];
    this.onGameOver({
      mode: this.mode,
      score: this.score,
      maxCombo: this.maxCombo,
      hits: this.hits,
      misses: this.misses,
      badHits: this.badHits,
      bossesKo: this.bossesKo,
      elapsed: Math.round(this.elapsed),
      rankLabel,
      mvpCharId: mvp?.id || '1',
    });
  }

  private emitHud() {
    this.onHud({
      mode: this.mode,
      score: this.score,
      combo: this.combo,
      maxCombo: this.maxCombo,
      timeLeft: Math.ceil(this.timeLeft),
      elapsed: Math.floor(this.elapsed),
      lives: this.lives,
      fever: this.isFever(),
      hits: this.hits,
      bossesKo: this.bossesKo,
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

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const viewW = cw / dpr;
    const viewH = ch / dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    // Classroom chalkboard / arcade backdrop
    const fever = this.isFever();
    const bg = ctx.createRadialGradient(viewW / 2, viewH / 2, 40, viewW / 2, viewH / 2, Math.max(viewW, viewH) * 0.75);
    bg.addColorStop(0, fever ? '#3b1045' : '#1b2a4a');
    bg.addColorStop(1, '#090d1f');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, viewW, viewH);

    // Fever neon border pulse
    if (fever) {
      ctx.save();
      ctx.strokeStyle = `rgba(250, 204, 21, ${0.4 + 0.35 * Math.sin(this.elapsed * 14)})`;
      ctx.lineWidth = 10;
      ctx.strokeRect(5, 5, viewW - 10, viewH - 10);
      ctx.restore();
    }

    const sx = this.shakeTimer > 0 ? (Math.random() - 0.5) * this.shakeMag * 2 : 0;
    const sy = this.shakeTimer > 0 ? (Math.random() - 0.5) * this.shakeMag * 2 : 0;

    ctx.save();
    ctx.translate(sx, sy);

    for (const hr of this.holeRects) {
      this.drawDeskHole(ctx, hr, this.holes[hr.idx]);
    }

    // Impact shockwave rings
    for (const sw of this.swings) {
      const p = 1 - sw.timer / sw.maxTimer;
      ctx.save();
      ctx.strokeStyle = '#fde047';
      ctx.globalAlpha = 1 - p;
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(sw.x, sw.y, 18 + p * 44, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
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
        ? '900 24px "PingFang SC", "Impact", sans-serif'
        : '900 20px "PingFang SC", "Impact", sans-serif';
      ctx.textAlign = 'center';
      ctx.lineWidth = 4.5;
      ctx.strokeStyle = '#090d1f';
      ctx.strokeText(t.text, t.x, t.y);
      ctx.fillStyle = t.color;
      ctx.fillText(t.text, t.x, t.y);
      ctx.restore();
    }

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
      ctx.font = '900 30px "PingFang SC", "Impact", sans-serif';
      ctx.textAlign = 'center';
      ctx.lineWidth = 7;
      ctx.strokeStyle = '#090d1f';
      ctx.strokeText(this.bannerText, viewW / 2, 54);
      ctx.fillStyle = '#fde047';
      ctx.fillText(this.bannerText, viewW / 2, 54);
      ctx.restore();
    }

    // Custom Giant Red Mallet cursor (when playing)
    if (this.state === 'playing' && this.mouseX > 0 && this.assets.items) {
      ctx.save();
      ctx.translate(this.mouseX + 18, this.mouseY + 8);
      ctx.rotate(this.malletAngle + 0.35);
      // Hammer icon = idx 8 (col 1, row 1)
      ctx.drawImage(this.assets.items, 1 * 160, 1 * 160, 160, 160, -52, -74, 96, 96);
      ctx.restore();
    }
  }

  private drawDeskHole(ctx: CanvasRenderingContext2D, hr: HoleRect, m: HoleMole | null) {
    const holeRx = hr.w * 0.44;
    const holeRy = hr.h * 0.16;

    // 1. Dark desk cavity (back half)
    ctx.save();
    ctx.fillStyle = '#070b17';
    ctx.strokeStyle = '#475569';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.ellipse(hr.cx, hr.cy, holeRx, holeRy, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // 2. Clipped rising mole area (strictly above hole bottom!)
    if (m && m.pop > 0.01) {
      ctx.save();
      ctx.beginPath();
      ctx.rect(hr.cx - hr.w * 0.7, hr.cy - hr.h * 1.15, hr.w * 1.4, hr.h * 1.15 + holeRy * 0.6);
      ctx.clip();

      const riseH = hr.h * 0.68;
      const my = hr.cy + holeRy * 0.6 - m.pop * riseH;
      const squashX = m.phase === 'hit' ? 1.38 : 1;
      const squashY = m.phase === 'hit' ? 0.52 : 1;

      ctx.save();
      ctx.translate(hr.cx, my);
      ctx.scale(squashX, squashY);

      if (m.hitFlash > 0) ctx.filter = 'brightness(2)';

      if (m.kind === 'bomb' && this.assets.items) {
        const sz = hr.w * 0.62;
        const pulse = 1 + Math.sin(m.animTime * 18) * 0.07;
        ctx.drawImage(
          this.assets.items,
          6 * 160,
          1 * 160,
          160,
          160,
          (-sz * pulse) / 2,
          -sz * 0.45,
          sz * pulse,
          sz * pulse
        );
      } else if (m.kind === 'boss' && this.assets.slimeKing) {
        const frame = Math.floor(m.animTime * 8) % 8;
        const sz = hr.w * 0.92;
        ctx.drawImage(this.assets.slimeKing, frame * 192, 0, 192, 192, -sz / 2, -sz * 0.48, sz, sz);
      } else {
        // Golden or Honor aura ring behind classmate head
        const headSize = hr.w * 0.68;
        if (m.kind === 'gold') {
          ctx.fillStyle = 'rgba(250, 204, 21, 0.35)';
          ctx.beginPath();
          ctx.arc(0, 0, headSize * 0.56, 0, Math.PI * 2);
          ctx.fill();
        } else if (m.kind === 'honor') {
          ctx.strokeStyle = '#38bdf8';
          ctx.lineWidth = 4;
          ctx.beginPath();
          ctx.arc(0, 0, headSize * 0.5, 0, Math.PI * 2);
          ctx.stroke();
        }

        if (m.headImg && m.headImg.complete) {
          const col = m.expr % 5;
          const row = Math.floor(m.expr / 5);
          ctx.drawImage(
            m.headImg,
            col * 256,
            row * 256,
            256,
            256,
            -headSize / 2,
            -headSize * 0.48,
            headSize,
            headSize
          );
        }

        if (m.kind === 'honor') {
          ctx.font = '24px sans-serif';
          ctx.textAlign = 'center';
          ctx.fillText('👑', 0, -headSize * 0.48);
        }
      }

      // Dizzy stars when bonked
      if (m.phase === 'hit') {
        ctx.font = '22px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('💫', -22, -32);
        ctx.fillText('⭐', 24, -28);
      }
      ctx.restore();

      // Boss HP bar
      if (m.kind === 'boss' && m.phase !== 'hit') {
        const bw = hr.w * 0.62;
        const by = my - hr.h * 0.45;
        ctx.fillStyle = 'rgba(15,23,42,0.88)';
        ctx.fillRect(hr.cx - bw / 2, by, bw, 10);
        ctx.fillStyle = '#f43f5e';
        ctx.fillRect(hr.cx - bw / 2 + 1, by + 1, (bw - 2) * (m.hp / m.maxHp), 8);
      }

      // Speech tag above mole
      if (m.phase !== 'hit' && m.pop > 0.55) {
        const tagY = my - hr.h * (m.kind === 'boss' ? 0.52 : 0.42);
        ctx.font = '900 13px "PingFang SC", sans-serif';
        ctx.textAlign = 'center';
        ctx.lineWidth = 3.5;
        ctx.strokeStyle = '#090d1f';
        ctx.strokeText(m.tag, hr.cx, tagY);
        ctx.fillStyle =
          m.kind === 'honor'
            ? '#7dd3fc'
            : m.kind === 'bomb'
            ? '#fb7185'
            : m.kind === 'gold'
            ? '#fde047'
            : '#f8fafc';
        ctx.fillText(m.tag, hr.cx, tagY);
      }

      ctx.restore();
    }

    // 3. Wooden classroom desk front lip (covers bottom of hole cleanly)
    const deskY = hr.cy + holeRy * 0.25;
    const deskW = hr.w * 0.96;
    const deskH = hr.h * 0.26;
    const grad = ctx.createLinearGradient(hr.cx, deskY, hr.cx, deskY + deskH);
    grad.addColorStop(0, '#b45309');
    grad.addColorStop(1, '#78350f');
    ctx.fillStyle = grad;
    ctx.strokeStyle = '#fde68a';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(hr.cx - deskW / 2, deskY, deskW, deskH, 10);
    ctx.fill();
    ctx.stroke();

    // Key shortcut pill on desk
    ctx.font = '900 13px "Impact", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(254, 243, 199, 0.85)';
    ctx.fillText(HOLE_KEY_LABELS[hr.idx], hr.cx, deskY + deskH * 0.68);
    ctx.restore();
  }
}
