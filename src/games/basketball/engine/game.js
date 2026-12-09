import { COURT, EXPR, GAME_H, GAME_W, HOOPS } from './config.js';
import { Ball } from './physics.js';
import { Player } from './player.js';
import { AIController } from './ai.js';
import { EffectsManager } from './particles.js';
import { Renderer } from './renderer.js';
import { InputManager } from './input.js';
import { ItemManager } from './items.js';
import { sfx } from './audio.js';

export class GameEngine {
  constructor(canvas, onMatchEnd) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.onMatchEnd = onMatchEnd;

    this.input = new InputManager();
    this.effects = new EffectsManager();
    this.renderer = new Renderer();
    this.ai = new AIController('normal');
    this.ball = new Ball();
    this.items = new ItemManager(null);

    this.players = [];
    this.hoopStates = {
      left: this.createHoopState(),
      right: this.createHoopState(),
    };

    this.state = 'menu'; // menu | playing | paused | gameover
    this.isTwoPlayer = false;
    this.matchDuration = 90;
    this.timeLeft = 90;
    this.isOvertime = false;
    this.isFeverTime = false;
    this.lastSecondTick = 11;
    this.resetRoundTimer = 0;
    this.nextBallHolder = null;
    this.cutin = null;

    this.bannerText = '';
    this.bannerColor = '#ffd166';
    this.bannerTimer = 0;

    this.lastFrameTime = 0;
    this.accumulator = 0;
    this.fixedDt = 1 / 60;
    this.rafId = null;

    this.resize();
  }

  resize() {
    const rect = this.canvas.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
    const targetW = Math.round(rect.width * dpr);
    const targetH = Math.round(rect.height * dpr);
    if (this.canvas.width !== targetW || this.canvas.height !== targetH) {
      this.canvas.width = targetW;
      this.canvas.height = targetH;
    }
    if (this.players.length === 2) {
      this.renderer.drawScene(this.ctx, this);
    }
  }

  createHoopState() {
    return {
      bendY: 0,
      bendVel: 0,
      netSway: 0,
      hp: 3,
      broken: false,
      repairTimer: 0,
      fallenRim: null,
    };
  }

  triggerCutin(player, title, color) {
    this.cutin = {
      player,
      title,
      color,
      timer: 0.46,
      duration: 0.46,
    };
  }

  damageHoop(side, attacker, dmg = 1) {
    const st = this.hoopStates[side];
    if (!st || st.broken) return;
    st.hp = Math.max(0, st.hp - dmg);
    const hoop = HOOPS[side];

    if (st.hp === 0) {
      st.broken = true;
      st.repairTimer = 7.0;
      const launchDir = side === 'left' ? 1 : -1;
      st.fallenRim = {
        x: hoop.rimX,
        y: hoop.rimY,
        vx: launchDir * 240,
        vy: -260,
        rot: 0,
        rotVel: launchDir * 9,
      };
      sfx.rimBreak();
      this.effects.shake(18, 0.35);
      this.effects.flash('#fde047', 0.35);
      this.effects.spawnBurst(hoop.rimX, hoop.rimY, '#f97316', 32, 460, 7);
      this.effects.spawnPixelFx('explosion', hoop.rimX, hoop.rimY, 1.5, 1.3);
      if (attacker) {
        attacker.score += 2;
      }
      this.effects.spawnText(hoop.rimX, hoop.rimY - 50, '💥 扣碎篮筐! +2', '#fde047', 1.25);
    } else {
      this.effects.spawnBurst(hoop.rimX, hoop.rimY, '#fb923c', 12, 240, 5);
    }
  }

  startMatch({ p1Char, p2Char, images, isTwoPlayer, difficulty, duration, itemsEnabled = true }) {
    this.isTwoPlayer = isTwoPlayer;
    this.matchDuration = duration;
    this.timeLeft = duration;
    this.isOvertime = false;
    this.isFeverTime = false;
    this.cutin = null;
    this.lastSecondTick = 11;
    this.ai.setDifficulty(difficulty);
    this.items.setSheet(images.get('__items__') || null);
    this.items.enabled = itemsEnabled;
    this.items.reset();

    const p1 = new Player(0, p1Char, images.get(p1Char.id));
    const p2 = new Player(1, p2Char, images.get(p2Char.id));
    this.players = [p1, p2];

    this.effects.reset();
    this.effects.setPixelFx(images.get('__fx__') || null);
    this.hoopStates = {
      left: this.createHoopState(),
      right: this.createHoopState(),
    };

    this.ball.reset(COURT.centerX, 240);
    this.ball.vy = -120;
    this.resetRoundTimer = 0;
    this.nextBallHolder = null;
    this.showBanner('TIP OFF!', '#fde047', 1.3);

    this.state = 'playing';
    this.lastFrameTime = performance.now();
    this.accumulator = 0;
    if (!this.rafId) {
      this.rafId = requestAnimationFrame((t) => this.loop(t));
    }
  }

  togglePause() {
    if (this.state === 'playing') {
      this.state = 'paused';
      return true;
    }
    if (this.state === 'paused') {
      this.state = 'playing';
      this.lastFrameTime = performance.now();
      return false;
    }
    return false;
  }

  stopToMenu() {
    this.state = 'menu';
  }

  destroy() {
    if (this.rafId) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    this.input.destroy();
    this.state = 'menu';
  }

  showBanner(text, color = '#fde047', duration = 1.2) {
    this.bannerText = text;
    this.bannerColor = color;
    this.bannerTimer = duration;
  }

  loop(now) {
    this.rafId = requestAnimationFrame((t) => this.loop(t));

    if (this.state !== 'playing') {
      if (this.players.length === 2) {
        this.renderer.drawScene(this.ctx, this);
      }
      return;
    }

    const rawDt = Math.min(0.05, (now - this.lastFrameTime) / 1000);
    this.lastFrameTime = now;
    this.accumulator += rawDt;

    while (this.accumulator >= this.fixedDt) {
      this.step(this.fixedDt);
      this.accumulator -= this.fixedDt;
    }

    this.renderer.drawScene(this.ctx, this);
  }

  step(dt) {
    if (this.bannerTimer > 0) {
      this.bannerTimer = Math.max(0, this.bannerTimer - dt);
    }

    // Manga Cut-in dramatic freeze frame
    if (this.cutin) {
      this.cutin.timer -= dt;
      if (this.cutin.timer <= 0) {
        this.cutin = null;
      }
      this.input.endFrame();
      return;
    }

    // Hitstop freeze frame for heavy impact feel
    if (this.effects.hitstop > 0) {
      this.effects.hitstop = Math.max(0, this.effects.hitstop - dt);
      this.effects.update(dt * 0.25);
      this.input.endFrame();
      return;
    }

    this.effects.update(dt);
    this.renderer.update(dt, this.hoopStates);
    this.updateBrokenHoops(dt);

    // Post-score brief celebration pause before inbound reset
    if (this.resetRoundTimer > 0) {
      this.resetRoundTimer -= dt;
      this.ball.update(dt, this.effects, this.hoopStates, () => {}, () => {});
      if (this.resetRoundTimer <= 0) {
        this.startInbound();
      }
      this.input.endFrame();
      return;
    }

    // Countdown timer & Fever Time (last 15s = 2x points + neon lights + fast items!)
    if (!this.isOvertime) {
      this.timeLeft -= dt;
      if (!this.isFeverTime && this.timeLeft <= 15 && this.timeLeft > 0) {
        this.isFeverTime = true;
        sfx.special();
        this.effects.flash('#e879f9', 0.3);
        this.showBanner('🔥 FEVER TIME! 得分 ×2 !!', '#f472b6', 1.8);
      }
      const ceilSec = Math.ceil(this.timeLeft);
      if (ceilSec <= 10 && ceilSec > 0 && ceilSec < this.lastSecondTick) {
        this.lastSecondTick = ceilSec;
        sfx.countdownTick();
      }
      if (this.timeLeft <= 0) {
        this.timeLeft = 0;
        const [p1, p2] = this.players;
        if (p1.score === p2.score) {
          this.isOvertime = true;
          sfx.buzzer();
          this.showBanner('绝杀加时!', '#f97316', 1.8);
          this.startInbound(null);
        } else {
          this.finishMatch();
          this.input.endFrame();
          return;
        }
      }
    }

    const [p1, p2] = this.players;
    const p1Input = this.input.getPlayerInput(0, this.isTwoPlayer);
    const p2Input = this.isTwoPlayer
      ? this.input.getPlayerInput(1, true)
      : this.ai.computeInput(dt, p2, p1, this.ball, this.items);

    p1.update(dt, p1Input, p2, this.ball, this.effects, this);
    p2.update(dt, p2Input, p1, this.ball, this.effects, this);
    this.checkHeadStomp(p1, p2);
    this.checkHeadStomp(p2, p1);
    this.items.update(dt, this.players, this.ball, this.effects, this);

    this.ball.update(
      dt,
      this.effects,
      this.hoopStates,
      (hoopSide, shooter, meta) => this.handleScore(hoopSide, shooter, meta),
      (shooter) => this.handleMiss(shooter)
    );

    this.input.endFrame();
  }

  updateBrokenHoops(dt) {
    for (const side of ['left', 'right']) {
      const st = this.hoopStates[side];
      if (!st.broken) continue;

      st.repairTimer -= dt;
      if (st.fallenRim) {
        const fr = st.fallenRim;
        fr.vy += 1500 * dt;
        fr.x += fr.vx * dt;
        fr.y += fr.vy * dt;
        fr.rot += fr.rotVel * dt;
        if (fr.y >= COURT.floorY - 14) {
          fr.y = COURT.floorY - 14;
          fr.vy = -Math.abs(fr.vy) * 0.55;
          fr.vx *= 0.8;
          fr.rotVel *= 0.82;
        }
        if (fr.x < COURT.leftWall + 30) {
          fr.x = COURT.leftWall + 30;
          fr.vx = Math.abs(fr.vx) * 0.7;
        } else if (fr.x > COURT.rightWall - 30) {
          fr.x = COURT.rightWall - 30;
          fr.vx = -Math.abs(fr.vx) * 0.7;
        }
      }

      if (st.repairTimer <= 0) {
        st.broken = false;
        st.hp = 3;
        st.fallenRim = null;
        const hoop = HOOPS[side];
        sfx.countdownTick();
        this.effects.spawnBurst(hoop.rimX, hoop.rimY, '#4ade80', 18, 260, 5);
        this.effects.spawnText(hoop.rimX, hoop.rimY - 40, '🔧 篮筐修复!', '#4ade80', 0.95);
      }
    }
  }

  checkHeadStomp(attacker, victim) {
    if (
      attacker.vy <= 120 ||
      attacker.isDunking ||
      victim.isDunking ||
      victim.squashTimer > 0 ||
      victim.stompImmuneTimer > 0 ||
      victim.freezeTimer > 0
    ) {
      return;
    }
    const dx = Math.abs(attacker.x - victim.x);
    const topOfVictim = victim.y - 185 * victim.headScale;
    const headMid = victim.y - 105;
    if (dx < 52 && attacker.y >= topOfVictim && attacker.y <= headMid) {
      // Bounce off victim's head with slight horizontal separation to prevent infinite stunlock
      const sepDir = attacker.x >= victim.x ? 1 : -1;
      attacker.vx = sepDir * Math.max(Math.abs(attacker.vx), 240);
      attacker.vy = -900;
      attacker.onGround = false;
      attacker.jumpsLeft = 1;
      attacker.addSuper(15);
      attacker.headVelY -= 200;

      // Squash victim briefly with post-stomp immunity so they can't be chain-locked
      victim.squashTimer = 0.55;
      victim.stunTimer = Math.max(victim.stunTimer, 0.42);
      victim.stompImmuneTimer = 1.6;
      victim.isCharging = false;
      victim.setExpression(EXPR.ANGRY, 4, 1.3);
      if (this.ball.owner === victim) {
        this.ball.launch(victim.x, victim.y - 90, -sepDir * 240, -380, victim, {
          isShot: false,
          pickupLock: 0.3,
        });
      }

      sfx.boing();
      this.effects.shake(8, 0.16);
      this.effects.spawnBurst(victim.x, victim.y - 110, '#fde047', 16, 260, 5);
      this.effects.spawnPixelFx('pow', victim.x, victim.y - 120, 1.25, 1.3);
      this.effects.spawnText(victim.x, victim.y - 210, '🦶 踩头杀!', '#fde047', 1.15);
    }
  }

  handleScore(hoopSide, shooter, meta) {
    // Scoring on right hoop = P1 points; scoring on left hoop = P2 points
    const scorer = hoopSide === 'right' ? this.players[0] : this.players[1];
    const conceded = hoopSide === 'right' ? this.players[1] : this.players[0];

    const basePoints = meta.isThree && !meta.isDunk ? 3 : 2;
    const feverMult = this.isFeverTime ? 2 : 1;
    const goldMult = meta.isDouble ? 2 : 1;
    const points = basePoints * feverMult * goldMult;
    scorer.score += points;
    scorer.streak += 1;
    scorer.missStreak = 0;
    conceded.streak = 0;

    if (scorer.streak >= 2) {
      this.effects.spawnText(scorer.x, scorer.y - 250, `🔥 大头膨胀 x${scorer.streak}!`, '#fb923c', 0.9);
    }

    if (meta.enchant === 'ice_ball') {
      conceded.slowTimer = Math.max(conceded.slowTimer, 3.5);
    }

    if (basePoints === 3) {
      scorer.stats.threes += 1;
      scorer.addSuper(35);
      scorer.setExpression(EXPR.WINK, 3, 2.0);
    } else if (meta.isDunk) {
      scorer.addSuper(30);
      scorer.setExpression(EXPR.ROAR, 4, 1.8);
    } else {
      scorer.addSuper(25);
      scorer.setExpression(EXPR.HAPPY, 2, 1.8);
    }
    // Comeback super meter for conceded player
    conceded.addSuper(15);
    conceded.setExpression(EXPR.SAD, 2, 1.3);

    if (!meta.isDunk) {
      sfx.swish(basePoints === 3 || meta.isDouble);
      this.effects.spawnBurst(
        this.ball.x,
        this.ball.y,
        meta.isDouble ? '#facc15' : basePoints === 3 ? '#38bdf8' : '#fde047',
        26,
        340,
        6
      );
      if (meta.isDouble) {
        this.effects.spawnPixelFx('pickup', this.ball.x, this.ball.y, 2.2, 1.2);
      } else if (basePoints === 3) {
        this.effects.spawnPixelFx('crit', this.ball.x, this.ball.y, 1.4, 1.2);
      }
    }

    const bannerText = meta.isDouble
      ? `🌟 双倍金球 +${points}!`
      : this.isFeverTime
      ? `🔥 FEVER +${points}!`
      : meta.isDunk
      ? `暴扣 +${points}!`
      : basePoints === 3
      ? `三分命中 +3!`
      : meta.swish
      ? `空心入网 +2!`
      : `得分 +2!`;
    this.showBanner(bannerText, meta.isDouble ? '#facc15' : basePoints === 3 ? '#38bdf8' : '#fde047', 1.2);

    if (this.isOvertime) {
      this.finishMatch();
      return;
    }

    this.nextBallHolder = conceded;
    this.resetRoundTimer = 1.05;
  }

  handleMiss(shooter) {
    shooter.streak = 0;
    shooter.missStreak = (shooter.missStreak || 0) + 1;
    shooter.setExpression(EXPR.SAD, 2, 1.1);
    if (shooter.missStreak >= 2 && shooter.tinyHeadTimer <= 0) {
      shooter.missStreak = 0;
      shooter.tinyHeadTimer = 4.5;
      sfx.squeak();
      this.effects.spawnText(shooter.x, shooter.y - 210, '🤏 连打铁缩头!', '#93c5fd', 1.0);
    }
  }

  startInbound(holder = this.nextBallHolder) {
    const [p1, p2] = this.players;
    p1.resetForRound(false);
    p2.resetForRound(false);
    if (holder) {
      this.ball.reset(holder.x, holder.y - 60);
      this.ball.owner = holder;
    } else {
      this.ball.reset(COURT.centerX, 240);
      this.ball.vy = -120;
    }
    this.nextBallHolder = null;
  }

  finishMatch() {
    this.state = 'gameover';
    sfx.buzzer();
    const [p1, p2] = this.players;
    const winner = p1.score >= p2.score ? p1 : p2;
    const loser = winner === p1 ? p2 : p1;
    winner.setExpression(EXPR.HAPPY, 5, 10);
    loser.setExpression(EXPR.SAD, 5, 10);

    this.onMatchEnd?.({
      winner,
      loser,
      p1,
      p2,
      isOvertime: this.isOvertime,
    });
  }
}
