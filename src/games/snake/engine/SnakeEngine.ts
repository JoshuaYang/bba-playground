import type { CharacterConfig } from '../../../types.ts';
import type { SnakeAssets } from './assets.ts';
import { snakeSfx } from './audio.ts';
import {
  AI_NICKNAMES,
  ARENA_RADIUS,
  EXPR,
  SNAKE_PALETTES,
  SNAKE_POWERUPS,
  SNAKE_POWERUP_BY_KIND,
  TIMED_DURATION,
  type SnakeMode,
  type SnakePowerupKind,
} from './config.ts';

export interface LeaderboardEntry {
  id: number;
  name: string;
  charId: string;
  length: number;
  kills: number;
  isPlayer: boolean;
  color: string;
}

export interface SnakeHudSnapshot {
  mode: SnakeMode;
  timeLeft: number; // for timed
  elapsed: number;
  length: number;
  maxLength: number;
  kills: number;
  rank: number;
  totalSnakes: number;
  respawnTimer: number; // >0 while player waiting to respawn in timed mode
  boosting: boolean;
  magnetTimer: number;
  shieldTimer: number;
  nitroTimer: number;
  frostTimer: number;
  leaderboard: LeaderboardEntry[];
}

export interface SnakeResult {
  mode: SnakeMode;
  rank: number;
  finalLength: number;
  maxLength: number;
  kills: number;
  elapsed: number;
  char: CharacterConfig;
  leaderboard: LeaderboardEntry[];
}

interface PathNode {
  x: number;
  y: number;
}

interface Snake {
  id: number;
  isPlayer: boolean;
  name: string;
  char: CharacterConfig;
  headImg?: HTMLImageElement;
  palette: string[];

  x: number;
  y: number;
  angle: number;
  targetAngle: number;
  score: number; // length score (starts at 30)
  maxScore: number;
  kills: number;
  alive: boolean;
  respawnTimer: number;
  invulnTimer: number;

  boosting: boolean;
  boostDropAccum: number;

  magnetTimer: number;
  shieldTimer: number;
  nitroTimer: number;
  slowedTimer: number;

  expr: number;
  exprTimer: number;

  path: PathNode[];
  // Cached sampled body segments for fast collision & drawing
  segments: PathNode[];

  // AI state
  aiThinkTimer: number;
  aiWanderAngle: number;
  aiBoostTimer: number;
}

interface FoodOrb {
  id: number;
  x: number;
  y: number;
  value: number;
  radius: number;
  color: string;
  big: boolean;
  phase: number;
}

interface PowerupOrb {
  id: number;
  x: number;
  y: number;
  kind: SnakePowerupKind;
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
}

const AI_COUNT = 7;
const FOOD_TARGET = 260;
const FOOD_COLORS = ['#fde047', '#fb923c', '#38bdf8', '#4ade80', '#f472b6', '#c084fc', '#2dd4bf', '#fb7185'];

function angleDiff(from: number, to: number): number {
  let d = to - from;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return d;
}

export class SnakeEngine {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private assets: SnakeAssets;
  private onHud: (snap: SnakeHudSnapshot) => void;
  private onGameOver: (res: SnakeResult) => void;

  private rafId = 0;
  private lastTime = 0;
  private state: 'idle' | 'playing' | 'paused' | 'gameover' = 'idle';
  private hudTimer = 0;

  private mode: SnakeMode = 'timed';
  private elapsed = 0;
  private timeLeft = TIMED_DURATION;

  private snakes: Snake[] = [];
  private player!: Snake;
  private foods: FoodOrb[] = [];
  private powerups: PowerupOrb[] = [];
  private pixelFx: PixelFxInst[] = [];
  private floatTexts: FloatText[] = [];
  private nextId = 1;
  private powerupSpawnTimer = 5;

  private camX = 0;
  private camY = 0;
  private camZoom = 1;
  private shakeTimer = 0;
  private shakeMag = 0;
  private bannerText = '';
  private bannerTimer = 0;

  // Input state
  private keys = new Set<string>();
  private mouseScreenX = 0;
  private mouseScreenY = 0;
  private mouseDown = false;
  private inputMode: 'mouse' | 'keyboard' = 'mouse';

  private onKeyDown: (e: KeyboardEvent) => void;
  private onKeyUp: (e: KeyboardEvent) => void;
  private onMouseMove: (e: MouseEvent) => void;
  private onMouseDown: (e: MouseEvent) => void;
  private onMouseUp: () => void;
  private onBlur: () => void;

  constructor(
    canvas: HTMLCanvasElement,
    assets: SnakeAssets,
    callbacks: {
      onHud: (snap: SnakeHudSnapshot) => void;
      onGameOver: (res: SnakeResult) => void;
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
      this.keys.add(e.code);
      if (
        ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(
          e.code
        )
      ) {
        this.inputMode = 'keyboard';
      }
    };
    this.onKeyUp = (e) => this.keys.delete(e.code);
    this.onMouseMove = (e) => {
      const rect = this.canvas.getBoundingClientRect();
      this.mouseScreenX = e.clientX - rect.left;
      this.mouseScreenY = e.clientY - rect.top;
      this.inputMode = 'mouse';
    };
    this.onMouseDown = (e) => {
      if (e.button === 0) this.mouseDown = true;
    };
    this.onMouseUp = () => {
      this.mouseDown = false;
    };
    this.onBlur = () => {
      this.keys.clear();
      this.mouseDown = false;
    };

    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    canvas.addEventListener('mousemove', this.onMouseMove);
    canvas.addEventListener('mousedown', this.onMouseDown);
    window.addEventListener('mouseup', this.onMouseUp);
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

  start(char: CharacterConfig, mode: SnakeMode) {
    this.mode = mode;
    this.elapsed = 0;
    this.timeLeft = TIMED_DURATION;
    this.foods = [];
    this.powerups = [];
    this.pixelFx = [];
    this.floatTexts = [];
    this.powerupSpawnTimer = 4;
    this.shakeTimer = 0;
    this.keys.clear();
    this.mouseDown = false;

    this.snakes = [];
    // Spawn player in safe inner ring
    this.player = this.createSnake(char, char.name, true, 0, 0, 0);
    this.snakes.push(this.player);

    // Spawn AI classmate snakes around the arena
    const roster = this.assets.roster;
    for (let i = 0; i < AI_COUNT; i++) {
      const c = roster[(i + 1) % roster.length] || char;
      const a = (i / AI_COUNT) * Math.PI * 2 + Math.random() * 0.4;
      const dist = 420 + Math.random() * 580;
      const aiName = `${c.name}·${AI_NICKNAMES[i % AI_NICKNAMES.length]}`;
      const s = this.createSnake(
        c,
        aiName,
        false,
        i + 1,
        Math.cos(a) * dist,
        Math.sin(a) * dist
      );
      s.score = 26 + Math.floor(Math.random() * 45);
      this.rebuildSegments(s);
      this.snakes.push(s);
    }

    // Populate initial arena food
    for (let i = 0; i < FOOD_TARGET; i++) {
      this.spawnRandomFood();
    }

    this.camX = this.player.x;
    this.camY = this.player.y;
    this.camZoom = 1;
    this.showBanner(
      mode === 'timed' ? '🐍 90秒限时称霸！截杀对手冲第一！' : '♾️ 无尽模式！活下去刷爆长度纪录！',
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
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    this.canvas.removeEventListener('mousemove', this.onMouseMove);
    this.canvas.removeEventListener('mousedown', this.onMouseDown);
    window.removeEventListener('mouseup', this.onMouseUp);
    window.removeEventListener('blur', this.onBlur);
  }

  private createSnake(
    char: CharacterConfig,
    name: string,
    isPlayer: boolean,
    paletteIdx: number,
    x: number,
    y: number
  ): Snake {
    const angle = Math.random() * Math.PI * 2;
    const path: PathNode[] = [];
    for (let i = 0; i < 60; i++) {
      path.push({ x: x - Math.cos(angle) * i * 3, y: y - Math.sin(angle) * i * 3 });
    }
    const snake: Snake = {
      id: this.nextId++,
      isPlayer,
      name,
      char,
      headImg: this.assets.heads.get(char.id),
      palette: SNAKE_PALETTES[paletteIdx % SNAKE_PALETTES.length],
      x,
      y,
      angle,
      targetAngle: angle,
      score: 30,
      maxScore: 30,
      kills: 0,
      alive: true,
      respawnTimer: 0,
      invulnTimer: 2.0,
      boosting: false,
      boostDropAccum: 0,
      magnetTimer: 0,
      shieldTimer: 0,
      nitroTimer: 0,
      slowedTimer: 0,
      expr: EXPR.SMILE,
      exprTimer: 0,
      path,
      segments: [],
      aiThinkTimer: 0,
      aiWanderAngle: angle,
      aiBoostTimer: 0,
    };
    this.rebuildSegments(snake);
    return snake;
  }

  private getBodyRadius(s: Snake): number {
    return Math.min(26, 13 + Math.sqrt(Math.max(0, s.score - 20)) * 0.42);
  }

  private getSegmentCount(s: Snake): number {
    return Math.min(180, Math.max(8, Math.floor(8 + s.score * 0.38)));
  }

  private rebuildSegments(s: Snake) {
    const count = this.getSegmentCount(s);
    const spacing = this.getBodyRadius(s) * 0.72;
    const segs: PathNode[] = [{ x: s.x, y: s.y }];
    let acc = 0;
    let prev = s.path[0] || { x: s.x, y: s.y };

    for (let i = 1; i < s.path.length && segs.length < count; i++) {
      const cur = s.path[i];
      const segLen = Math.hypot(cur.x - prev.x, cur.y - prev.y);
      acc += segLen;
      while (acc >= spacing && segs.length < count) {
        const overshoot = acc - spacing;
        const ratio = segLen > 0.001 ? 1 - overshoot / segLen : 1;
        segs.push({
          x: prev.x + (cur.x - prev.x) * ratio,
          y: prev.y + (cur.y - prev.y) * ratio,
        });
        acc -= spacing;
      }
      prev = cur;
    }

    // Trim unused old path tail to keep memory bounded
    const maxNodes = Math.ceil((count * spacing) / 2.5) + 40;
    if (s.path.length > maxNodes) {
      s.path.length = maxNodes;
    }
    s.segments = segs;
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
    if (this.bannerTimer > 0) this.bannerTimer -= dt;

    if (this.mode === 'timed') {
      this.timeLeft = Math.max(0, this.timeLeft - dt);
      if (this.timeLeft <= 0) {
        this.finishMatch();
        return;
      }
    }

    // Spawn ambient food & powerups
    while (this.foods.length < FOOD_TARGET) {
      this.spawnRandomFood();
    }
    this.powerupSpawnTimer -= dt;
    if (this.powerupSpawnTimer <= 0 && this.powerups.length < 5) {
      this.spawnRandomPowerup();
      this.powerupSpawnTimer = 5.5 + Math.random() * 3;
    }
    for (let i = this.powerups.length - 1; i >= 0; i--) {
      const pu = this.powerups[i];
      pu.age += dt;
      pu.life -= dt;
      if (pu.life <= 0) this.powerups.splice(i, 1);
    }

    // Find current #1 snake for crown & cool expression
    const leaderId = this.getLeaderboard()[0]?.id;

    // Update all snakes
    for (const s of this.snakes) {
      if (!s.alive) {
        s.respawnTimer -= dt;
        if (s.respawnTimer <= 0) {
          this.respawnSnake(s);
        }
        continue;
      }

      if (s.invulnTimer > 0) s.invulnTimer -= dt;
      if (s.magnetTimer > 0) s.magnetTimer -= dt;
      if (s.shieldTimer > 0) s.shieldTimer -= dt;
      if (s.nitroTimer > 0) s.nitroTimer -= dt;
      if (s.slowedTimer > 0) s.slowedTimer -= dt;
      if (s.exprTimer > 0) {
        s.exprTimer -= dt;
        if (s.exprTimer <= 0) {
          s.expr = s.id === leaderId ? EXPR.COOL : EXPR.SMILE;
        }
      }

      if (s.isPlayer) {
        this.updatePlayerInput(s);
      } else {
        this.updateAI(s, dt);
      }

      this.stepSnake(s, dt);
      this.collectFoodAndPowerups(s, dt);
    }

    // Collisions between snakes and arena wall
    this.checkCollisions();

    // Update FX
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

    // Smooth camera follow player + subtle zoom out as player grows
    this.camX += (this.player.x - this.camX) * Math.min(1, 8 * dt);
    this.camY += (this.player.y - this.camY) * Math.min(1, 8 * dt);
    const targetZoom = Math.max(0.68, 1.04 - Math.sqrt(Math.max(0, this.player.score - 25)) * 0.014);
    this.camZoom += (targetZoom - this.camZoom) * Math.min(1, 2.5 * dt);

    this.hudTimer -= dt;
    if (this.hudTimer <= 0) {
      this.hudTimer = 0.1;
      this.emitHud();
    }
  }

  private updatePlayerInput(s: Snake) {
    if (this.inputMode === 'keyboard') {
      let kx = 0;
      let ky = 0;
      if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) kx -= 1;
      if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) kx += 1;
      if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) ky -= 1;
      if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) ky += 1;
      if (kx !== 0 || ky !== 0) {
        s.targetAngle = Math.atan2(ky, kx);
      }
    } else {
      const rect = this.canvas.getBoundingClientRect();
      const dx = this.mouseScreenX - rect.width / 2;
      const dy = this.mouseScreenY - rect.height / 2;
      if (Math.hypot(dx, dy) > 10) {
        s.targetAngle = Math.atan2(dy, dx);
      }
    }

    const wantBoost =
      this.mouseDown ||
      this.keys.has('Space') ||
      this.keys.has('ShiftLeft') ||
      this.keys.has('ShiftRight');
    s.boosting = (wantBoost && s.score > 20) || s.nitroTimer > 0;
  }

  private stepSnake(s: Snake, dt: number) {
    const turnRate = s.boosting ? 5.2 : 6.2;
    const diff = angleDiff(s.angle, s.targetAngle);
    const maxTurn = turnRate * dt;
    s.angle += Math.max(-maxTurn, Math.min(maxTurn, diff));

    const baseSpeed = 235;
    const boostMult = s.boosting ? 1.65 : 1.0;
    const slowMult = s.slowedTimer > 0 ? 0.58 : 1.0;
    const speed = baseSpeed * boostMult * slowMult;

    s.x += Math.cos(s.angle) * speed * dt;
    s.y += Math.sin(s.angle) * speed * dt;

    // Consume length & drop glowing boost orbs when boosting without Nitro
    if (s.boosting && s.nitroTimer <= 0) {
      const drain = 8.5 * dt;
      s.score = Math.max(18, s.score - drain);
      s.boostDropAccum += drain;
      if (s.boostDropAccum >= 3.2) {
        s.boostDropAccum -= 3.2;
        const tail = s.segments[s.segments.length - 1] || { x: s.x, y: s.y };
        this.foods.push({
          id: this.nextId++,
          x: tail.x + (Math.random() - 0.5) * 10,
          y: tail.y + (Math.random() - 0.5) * 10,
          value: 2.2,
          radius: 7,
          color: s.palette[2],
          big: false,
          phase: Math.random() * 6,
        });
      }
      if (s.exprTimer <= 0) s.expr = EXPR.SHOUT;
    } else if (s.exprTimer <= 0 && s.expr === EXPR.SHOUT) {
      s.expr = EXPR.SMILE;
    }

    // Record head position into dense path history
    const headNode = s.path[0];
    if (!headNode || Math.hypot(s.x - headNode.x, s.y - headNode.y) >= 3) {
      s.path.unshift({ x: s.x, y: s.y });
    }
    this.rebuildSegments(s);
    if (s.score > s.maxScore) s.maxScore = s.score;
  }

  private collectFoodAndPowerups(s: Snake, dt: number) {
    const headR = this.getBodyRadius(s) + 8;
    const magnetR = s.magnetTimer > 0 ? 220 : headR + 28;

    for (let i = this.foods.length - 1; i >= 0; i--) {
      const fd = this.foods[i];
      const dx = s.x - fd.x;
      const dy = s.y - fd.y;
      const d = Math.hypot(dx, dy);
      if (d < magnetR && d > 1) {
        const pull = s.magnetTimer > 0 ? 520 : 280;
        fd.x += (dx / d) * pull * dt;
        fd.y += (dy / d) * pull * dt;
      }
      if (d < headR + fd.radius) {
        s.score += fd.value;
        this.foods.splice(i, 1);
        if (s.isPlayer) {
          snakeSfx.eat(fd.big);
          if (fd.big) this.setExpr(s, EXPR.LAUGH, 0.7);
        }
      }
    }

    for (let i = this.powerups.length - 1; i >= 0; i--) {
      const pu = this.powerups[i];
      if (Math.hypot(s.x - pu.x, s.y - pu.y) < headR + 26) {
        this.powerups.splice(i, 1);
        this.applyPowerup(s, pu.kind);
      }
    }
  }

  private applyPowerup(s: Snake, kind: SnakePowerupKind) {
    const def = SNAKE_POWERUP_BY_KIND[kind];
    if (kind === 'magnet') s.magnetTimer = def.duration;
    else if (kind === 'shield') s.shieldTimer = def.duration;
    else if (kind === 'nitro') s.nitroTimer = def.duration;
    else if (kind === 'frost') {
      for (const o of this.snakes) {
        if (!o.alive || o.id === s.id) continue;
        if (Math.hypot(o.x - s.x, o.y - s.y) < 560) {
          o.slowedTimer = def.duration;
          this.setExpr(o, EXPR.SURPRISED, 1.2);
        }
      }
      this.spawnPixelFx('ice', s.x, s.y, 2.2, 1.3);
    }

    this.setExpr(s, EXPR.LAUGH, 1.1);
    if (s.isPlayer) {
      snakeSfx.powerup();
      this.spawnPixelFx('pickup', s.x, s.y, 1.3, 1.4);
      this.spawnFloatText(s.x, s.y - 44, `${def.name}!`, def.color);
    }
  }

  private checkCollisions() {
    for (const s of this.snakes) {
      if (!s.alive) continue;
      const headR = this.getBodyRadius(s);

      // 1. Arena circular wall check
      const distFromCenter = Math.hypot(s.x, s.y);
      if (distFromCenter + headR > ARENA_RADIUS) {
        if (s.shieldTimer > 0) {
          // Bounce inward!
          s.shieldTimer = 0;
          s.invulnTimer = 1.0;
          const inward = Math.atan2(-s.y, -s.x);
          s.angle = inward;
          s.targetAngle = inward;
          s.x = Math.cos(inward + Math.PI) * (ARENA_RADIUS - headR - 12);
          s.y = Math.sin(inward + Math.PI) * (ARENA_RADIUS - headR - 12);
          if (s.isPlayer) {
            snakeSfx.shieldBreak();
            this.spawnPixelFx('ice', s.x, s.y, 1.3, 1.3);
            this.spawnFloatText(s.x, s.y - 40, '🛡️ 护盾弹墙!', '#38bdf8');
          }
        } else {
          this.killSnake(s, null);
        }
        continue;
      }

      if (s.invulnTimer > 0) continue;

      // 2. Check head vs OTHER snakes' bodies (never self-collision!)
      let closeCall = false;
      for (const other of this.snakes) {
        if (!other.alive || other.id === s.id || other.invulnTimer > 0) continue;
        const otherR = this.getBodyRadius(other);
        const hitDist = headR * 0.72 + otherR * 0.78;
        const closeDist = hitDist + 48;

        // Check every 2nd segment for speed (tight enough since spacing < radius)
        let hit = false;
        for (let k = 1; k < other.segments.length; k += 2) {
          const seg = other.segments[k];
          const d = Math.hypot(s.x - seg.x, s.y - seg.y);
          if (d < hitDist) {
            hit = true;
            break;
          }
          if (d < closeDist) closeCall = true;
        }

        if (hit) {
          if (s.shieldTimer > 0) {
            s.shieldTimer = 0;
            s.invulnTimer = 1.1;
            const away = Math.atan2(s.y - other.y, s.x - other.x);
            s.angle = away;
            s.targetAngle = away;
            this.setExpr(s, EXPR.SURPRISED, 1.0);
            if (s.isPlayer) {
              snakeSfx.shieldBreak();
              this.spawnPixelFx('ice', s.x, s.y, 1.4, 1.3);
              this.spawnFloatText(s.x, s.y - 40, '🛡️ 护盾免死!', '#38bdf8');
            }
          } else {
            this.killSnake(s, other);
          }
          break;
        }
      }

      if (closeCall && s.alive && s.exprTimer <= 0) {
        s.expr = EXPR.TENSE;
      }
    }
  }

  private killSnake(victim: Snake, killer: Snake | null) {
    victim.alive = false;
    victim.expr = EXPR.SAD;
    victim.boosting = false;

    // Explode entire body into juicy glowing big food orbs!
    const step = Math.max(1, Math.floor(victim.segments.length / 26));
    for (let i = 0; i < victim.segments.length; i += step) {
      const seg = victim.segments[i];
      this.foods.push({
        id: this.nextId++,
        x: seg.x + (Math.random() - 0.5) * 18,
        y: seg.y + (Math.random() - 0.5) * 18,
        value: Math.max(4, Math.min(12, victim.score / 18)),
        radius: 12,
        color: victim.palette[i % victim.palette.length],
        big: true,
        phase: Math.random() * 6,
      });
    }

    this.spawnPixelFx('explosion', victim.x, victim.y, 1.4, 1.2);

    if (killer && killer.alive) {
      killer.kills += 1;
      this.setExpr(killer, EXPR.CELEBRATE, 1.8);
      if (killer.isPlayer) {
        snakeSfx.kill();
        this.shakeTimer = 0.25;
        this.shakeMag = 10;
        this.spawnFloatText(victim.x, victim.y - 36, `💥 截杀 ${victim.name}！`, '#fde047');
      }
    }

    if (victim.isPlayer) {
      snakeSfx.death();
      this.shakeTimer = 0.35;
      this.shakeMag = 14;
      if (this.mode === 'endless') {
        this.finishMatch();
        return;
      }
      victim.respawnTimer = 2.0;
      this.showBanner('💀 被截杀了！2 秒后复活继续冲！', 1.9);
    } else {
      victim.respawnTimer = 2.5 + Math.random() * 1.5;
    }
  }

  private respawnSnake(s: Snake) {
    const a = Math.random() * Math.PI * 2;
    const dist = Math.random() * (ARENA_RADIUS - 320);
    s.x = Math.cos(a) * dist;
    s.y = Math.sin(a) * dist;
    s.angle = Math.random() * Math.PI * 2;
    s.targetAngle = s.angle;
    s.score = s.isPlayer ? Math.max(26, Math.round(s.score * 0.45)) : 28 + Math.floor(Math.random() * 35);
    s.alive = true;
    s.invulnTimer = 2.2;
    s.magnetTimer = 0;
    s.shieldTimer = 0;
    s.nitroTimer = 0;
    s.slowedTimer = 0;
    s.expr = EXPR.SMILE;
    s.path = [];
    for (let i = 0; i < 60; i++) {
      s.path.push({ x: s.x - Math.cos(s.angle) * i * 3, y: s.y - Math.sin(s.angle) * i * 3 });
    }
    this.rebuildSegments(s);
  }

  // ==================== AI ====================

  private updateAI(s: Snake, dt: number) {
    s.aiThinkTimer -= dt;
    if (s.aiBoostTimer > 0) s.aiBoostTimer -= dt;
    if (s.aiThinkTimer > 0) {
      s.boosting = (s.aiBoostTimer > 0 && s.score > 26) || s.nitroTimer > 0;
      return;
    }
    s.aiThinkTimer = 0.12 + Math.random() * 0.08;

    // 1. Avoid circular arena boundary
    const distCenter = Math.hypot(s.x, s.y);
    if (distCenter > ARENA_RADIUS - 220) {
      s.targetAngle = Math.atan2(-s.y, -s.x) + (Math.random() - 0.5) * 0.5;
      s.boosting = false;
      return;
    }

    // 2. Raycast danger avoidance against other snakes' bodies
    let dangerX = 0;
    let dangerY = 0;
    let hasDanger = false;
    const lookAhead = 195;

    for (const o of this.snakes) {
      if (!o.alive || o.id === s.id) continue;
      for (let k = 0; k < o.segments.length; k += 3) {
        const seg = o.segments[k];
        const dx = seg.x - s.x;
        const dy = seg.y - s.y;
        const d = Math.hypot(dx, dy);
        if (d < lookAhead && d > 1) {
          const ang = Math.atan2(dy, dx);
          if (Math.abs(angleDiff(s.angle, ang)) < 1.35) {
            const weight = (lookAhead - d) / lookAhead;
            dangerX -= (dx / d) * weight;
            dangerY -= (dy / d) * weight;
            hasDanger = true;
          }
        }
      }
    }

    if (hasDanger) {
      s.targetAngle = Math.atan2(dangerY, dangerX);
      s.boosting = s.score > 35 && Math.random() < 0.35;
      return;
    }

    // 3. Seek best nearby power-up or big loot orb
    let bestTarget: { x: number; y: number; score: number } | null = null;
    for (const pu of this.powerups) {
      const d = Math.hypot(pu.x - s.x, pu.y - s.y);
      if (d < 460) {
        const sc = 120 - d * 0.2;
        if (!bestTarget || sc > bestTarget.score) bestTarget = { x: pu.x, y: pu.y, score: sc };
      }
    }
    for (let i = 0; i < this.foods.length; i += 2) {
      const fd = this.foods[i];
      const d = Math.hypot(fd.x - s.x, fd.y - s.y);
      if (d < 360) {
        const sc = (fd.big ? 95 : 30) + fd.value * 4 - d * 0.18;
        if (!bestTarget || sc > bestTarget.score) bestTarget = { x: fd.x, y: fd.y, score: sc };
      }
    }

    if (bestTarget) {
      s.targetAngle = Math.atan2(bestTarget.y - s.y, bestTarget.x - s.x);
      if (bestTarget.score > 75 && s.score > 34 && Math.random() < 0.25) {
        s.aiBoostTimer = 0.55;
      }
    } else {
      s.aiWanderAngle += (Math.random() - 0.5) * 0.8;
      s.targetAngle = s.aiWanderAngle;
    }

    s.boosting = (s.aiBoostTimer > 0 && s.score > 26) || s.nitroTimer > 0;
  }

  // ==================== Helpers & HUD ====================

  private spawnRandomFood() {
    const a = Math.random() * Math.PI * 2;
    const r = Math.sqrt(Math.random()) * (ARENA_RADIUS - 60);
    const big = Math.random() < 0.1;
    this.foods.push({
      id: this.nextId++,
      x: Math.cos(a) * r,
      y: Math.sin(a) * r,
      value: big ? 4.5 : 1.6,
      radius: big ? 10 : 6,
      color: FOOD_COLORS[Math.floor(Math.random() * FOOD_COLORS.length)],
      big,
      phase: Math.random() * Math.PI * 2,
    });
  }

  private spawnRandomPowerup() {
    const a = Math.random() * Math.PI * 2;
    const r = Math.sqrt(Math.random()) * (ARENA_RADIUS - 220);
    const def = SNAKE_POWERUPS[Math.floor(Math.random() * SNAKE_POWERUPS.length)];
    this.powerups.push({
      id: this.nextId++,
      x: Math.cos(a) * r,
      y: Math.sin(a) * r,
      kind: def.kind,
      age: 0,
      life: 20,
    });
  }

  private getLeaderboard(): LeaderboardEntry[] {
    return [...this.snakes]
      .sort((a, b) => b.score - a.score)
      .map((s) => ({
        id: s.id,
        name: s.name,
        charId: s.char.id,
        length: Math.round(s.score),
        kills: s.kills,
        isPlayer: s.isPlayer,
        color: s.palette[0],
      }));
  }

  private finishMatch() {
    this.state = 'gameover';
    const board = this.getLeaderboard();
    const rank = board.findIndex((e) => e.isPlayer) + 1;
    if (rank === 1) snakeSfx.win();

    this.onGameOver({
      mode: this.mode,
      rank: rank || board.length,
      finalLength: Math.round(this.player.score),
      maxLength: Math.round(this.player.maxScore),
      kills: this.player.kills,
      elapsed: Math.round(this.elapsed),
      char: this.player.char,
      leaderboard: board,
    });
  }

  private emitHud() {
    const board = this.getLeaderboard();
    const rank = board.findIndex((e) => e.isPlayer) + 1;
    this.onHud({
      mode: this.mode,
      timeLeft: Math.ceil(this.timeLeft),
      elapsed: Math.floor(this.elapsed),
      length: Math.round(this.player.score),
      maxLength: Math.round(this.player.maxScore),
      kills: this.player.kills,
      rank: rank || board.length,
      totalSnakes: this.snakes.length,
      respawnTimer: Math.max(0, this.player.respawnTimer),
      boosting: this.player.boosting,
      magnetTimer: this.player.magnetTimer,
      shieldTimer: this.player.shieldTimer,
      nitroTimer: this.player.nitroTimer,
      frostTimer: this.player.slowedTimer,
      leaderboard: board.slice(0, 5),
    });
  }

  private setExpr(s: Snake, expr: number, duration: number) {
    s.expr = expr;
    s.exprTimer = Math.max(s.exprTimer, duration);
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
    this.floatTexts.push({ x, y, text, color, life: 1.1 });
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
    ctx.fillStyle = '#070b1a';
    ctx.fillRect(0, 0, viewW, viewH);

    const sx = this.shakeTimer > 0 ? (Math.random() - 0.5) * this.shakeMag * 2 : 0;
    const sy = this.shakeTimer > 0 ? (Math.random() - 0.5) * this.shakeMag * 2 : 0;

    ctx.save();
    ctx.translate(viewW / 2 + sx, viewH / 2 + sy);
    ctx.scale(this.camZoom, this.camZoom);
    ctx.translate(-this.camX, -this.camY);

    this.drawArena(ctx);
    this.drawFoods(ctx);
    this.drawPowerups(ctx);

    const leaderId = this.getLeaderboard()[0]?.id;
    // Draw AI snakes first, player on top
    for (const s of this.snakes) {
      if (s.alive && !s.isPlayer) this.drawSnake(ctx, s, s.id === leaderId);
    }
    if (this.player?.alive) {
      this.drawSnake(ctx, this.player, this.player.id === leaderId);
    }

    this.drawPixelFx(ctx);
    this.drawFloatTexts(ctx);
    ctx.restore();

    // Mini-map (bottom-right)
    this.drawMinimap(ctx, viewW, viewH, leaderId);

    // Top Center Banner
    if (this.bannerTimer > 0 && this.bannerText) {
      ctx.save();
      ctx.globalAlpha = Math.min(1, this.bannerTimer * 2);
      ctx.font = '900 32px "PingFang SC", "Impact", sans-serif';
      ctx.textAlign = 'center';
      ctx.lineWidth = 7;
      ctx.strokeStyle = '#090d1f';
      ctx.strokeText(this.bannerText, viewW / 2, viewH * 0.22);
      ctx.fillStyle = '#fde047';
      ctx.fillText(this.bannerText, viewW / 2, viewH * 0.22);
      ctx.restore();
    }
  }

  private drawArena(ctx: CanvasRenderingContext2D) {
    // Circular dark neon floor
    ctx.save();
    ctx.beginPath();
    ctx.arc(0, 0, ARENA_RADIUS, 0, Math.PI * 2);
    ctx.fillStyle = '#0f172a';
    ctx.fill();
    ctx.clip();

    // Crisp grid lines inside arena
    const step = 90;
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.08)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    for (let x = -ARENA_RADIUS; x <= ARENA_RADIUS; x += step) {
      ctx.moveTo(x, -ARENA_RADIUS);
      ctx.lineTo(x, ARENA_RADIUS);
    }
    for (let y = -ARENA_RADIUS; y <= ARENA_RADIUS; y += step) {
      ctx.moveTo(-ARENA_RADIUS, y);
      ctx.lineTo(ARENA_RADIUS, y);
    }
    ctx.stroke();
    ctx.restore();

    // Glowing danger border ring
    ctx.save();
    ctx.strokeStyle = '#f43f5e';
    ctx.lineWidth = 12;
    ctx.shadowColor = '#f43f5e';
    ctx.shadowBlur = 24;
    ctx.beginPath();
    ctx.arc(0, 0, ARENA_RADIUS + 4, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  private drawFoods(ctx: CanvasRenderingContext2D) {
    for (const fd of this.foods) {
      const pulse = 1 + Math.sin(this.elapsed * 5 + fd.phase) * (fd.big ? 0.16 : 0.1);
      const r = fd.radius * pulse;
      ctx.save();
      ctx.fillStyle = fd.color;
      ctx.globalAlpha = fd.big ? 0.3 : 0.2;
      ctx.beginPath();
      ctx.arc(fd.x, fd.y, r * 1.9, 0, Math.PI * 2);
      ctx.fill();

      ctx.globalAlpha = 1;
      ctx.beginPath();
      ctx.arc(fd.x, fd.y, r, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#ffffff';
      ctx.globalAlpha = 0.7;
      ctx.beginPath();
      ctx.arc(fd.x - r * 0.28, fd.y - r * 0.28, r * 0.34, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  private drawPowerups(ctx: CanvasRenderingContext2D) {
    const sheet = this.assets.items;
    for (const pu of this.powerups) {
      const def = SNAKE_POWERUP_BY_KIND[pu.kind];
      const bob = Math.sin(pu.age * 5) * 5;
      ctx.save();
      ctx.fillStyle = def.color;
      ctx.globalAlpha = 0.22;
      ctx.beginPath();
      ctx.arc(pu.x, pu.y + bob, 32, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 1;

      ctx.fillStyle = 'rgba(15,23,42,0.85)';
      ctx.strokeStyle = def.color;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(pu.x, pu.y + bob, 24, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      if (sheet) {
        const col = def.itemIdx % 7;
        const row = Math.floor(def.itemIdx / 7);
        ctx.drawImage(sheet, col * 160, row * 160, 160, 160, pu.x - 20, pu.y - 20 + bob, 40, 40);
      }

      ctx.font = '900 13px "PingFang SC", sans-serif';
      ctx.textAlign = 'center';
      ctx.lineWidth = 3.5;
      ctx.strokeStyle = '#090d1f';
      ctx.strokeText(def.short, pu.x, pu.y + 36 + bob);
      ctx.fillStyle = '#fff';
      ctx.fillText(def.short, pu.x, pu.y + 36 + bob);
      ctx.restore();
    }
  }

  private drawSnake(ctx: CanvasRenderingContext2D, s: Snake, isKing: boolean) {
    const bodyR = this.getBodyRadius(s);
    ctx.save();
    if (s.invulnTimer > 0 && Math.floor(this.elapsed * 16) % 2 === 0) {
      ctx.globalAlpha = 0.55;
    }

    // Draw segments from tail to neck
    for (let i = s.segments.length - 1; i >= 1; i--) {
      const seg = s.segments[i];
      const taper = i > s.segments.length - 6 ? 0.55 + ((s.segments.length - i) / 6) * 0.45 : 1;
      const r = bodyR * taper;
      const color = s.slowedTimer > 0 ? '#38bdf8' : s.palette[i % 2 === 0 ? 0 : 1];

      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(seg.x, seg.y, r, 0, Math.PI * 2);
      ctx.fill();

      // Subtle glossy highlight / boost glow
      if (s.boosting && i % 2 === 0) {
        ctx.strokeStyle = s.palette[2];
        ctx.lineWidth = 2.5;
        ctx.stroke();
      } else if (i % 3 === 0) {
        ctx.fillStyle = 'rgba(255,255,255,0.22)';
        ctx.beginPath();
        ctx.arc(seg.x - r * 0.25, seg.y - r * 0.25, r * 0.35, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Classmate Head as Snake Head! (Bold expressive size, keep face upright)
    const headR = Math.max(30, bodyR * 2.05);

    // Magnet aura around head
    if (s.magnetTimer > 0) {
      ctx.strokeStyle = 'rgba(248, 113, 113, 0.45)';
      ctx.lineWidth = 3;
      ctx.setLineDash([8, 8]);
      ctx.beginPath();
      ctx.arc(s.x, s.y, headR + 24, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    // Shield bubble around head
    if (s.shieldTimer > 0) {
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.9)';
      ctx.fillStyle = 'rgba(56, 189, 248, 0.16)';
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.arc(s.x, s.y, headR + 10, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }

    ctx.save();
    ctx.translate(s.x, s.y);

    // Colored circular collar badge behind head
    ctx.fillStyle = '#0f172a';
    ctx.strokeStyle = s.boosting ? '#fde047' : s.palette[0];
    ctx.lineWidth = 4.5;
    ctx.beginPath();
    ctx.arc(0, 0, headR, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Subtle tilt toward swimming direction, never upside-down
    const facingLeft = Math.cos(s.angle) < 0;
    const tilt = Math.sin(s.angle) * (facingLeft ? -0.22 : 0.22);
    ctx.rotate(tilt);
    if (facingLeft) ctx.scale(-1, 1);

    if (s.headImg && s.headImg.complete) {
      const col = s.expr % 5;
      const row = Math.floor(s.expr / 5);
      const drawSize = headR * 2.55;
      ctx.drawImage(
        s.headImg,
        col * 256,
        row * 256,
        256,
        256,
        -drawSize / 2,
        -drawSize / 2 - 3,
        drawSize,
        drawSize
      );
    }
    ctx.restore();

    // Crown above #1 King
    if (isKing) {
      ctx.font = '28px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('👑', s.x, s.y - headR - 14);
    }

    // Nameplate below head
    ctx.font = s.isPlayer ? '900 14px "PingFang SC", sans-serif' : '800 12px "PingFang SC", sans-serif';
    ctx.textAlign = 'center';
    ctx.lineWidth = 3.5;
    ctx.strokeStyle = '#090d1f';
    ctx.strokeText(s.name, s.x, s.y + headR + 16);
    ctx.fillStyle = s.isPlayer ? '#fde047' : '#e2e8f0';
    ctx.fillText(s.name, s.x, s.y + headR + 16);

    ctx.restore();
  }

  private drawMinimap(ctx: CanvasRenderingContext2D, viewW: number, viewH: number, leaderId?: number) {
    const r = 64;
    const cx = viewW - r - 18;
    const cy = viewH - r - 18;
    const scale = r / ARENA_RADIUS;

    ctx.save();
    ctx.fillStyle = 'rgba(9, 13, 31, 0.78)';
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.22)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Big loot orbs on minimap
    ctx.fillStyle = 'rgba(250, 204, 21, 0.45)';
    for (const fd of this.foods) {
      if (!fd.big) continue;
      ctx.fillRect(cx + fd.x * scale - 1, cy + fd.y * scale - 1, 2, 2);
    }

    // Snakes on minimap
    for (const s of this.snakes) {
      if (!s.alive) continue;
      const mx = cx + s.x * scale;
      const my = cy + s.y * scale;
      ctx.fillStyle = s.isPlayer ? '#ffffff' : s.id === leaderId ? '#fde047' : s.palette[0];
      ctx.beginPath();
      ctx.arc(mx, my, s.isPlayer ? 4.5 : 3, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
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
      ctx.font = '900 20px "PingFang SC", "Impact", sans-serif';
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
