import { COURT, HOOPS, PHYSICS } from './config.js';
import { sfx } from './audio.js';

export class Ball {
  constructor() {
    this.reset(COURT.centerX, 260);
  }

  reset(x, y) {
    this.x = x;
    this.y = y;
    this.prevX = x;
    this.prevY = y;
    this.vx = 0;
    this.vy = 0;
    this.radius = PHYSICS.ballRadius;
    this.rotation = 0;
    this.owner = null;
    this.lastShooter = null;
    this.pickupLock = 0;
    this.pickupLockPlayer = null;
    this.isShot = false;
    this.isThreeShot = false;
    this.isFireball = false;
    this.isDunkShot = false;
    this.enchant = null; // 'fire_ball' | 'ice_ball' | 'lightning_ball' | 'gold_ball'
    this.scoredThisFlight = false;
    this.touchedRim = false;
    this.targetHoop = null;
  }

  launch(x, y, vx, vy, shooter, opts = {}) {
    this.owner = null;
    this.x = x;
    this.y = y;
    this.prevX = x;
    this.prevY = y;
    this.vx = vx;
    this.vy = vy;
    this.lastShooter = shooter;
    this.pickupLock = opts.pickupLock ?? 0.34;
    this.pickupLockPlayer = shooter;
    this.isShot = opts.isShot ?? true;
    this.isThreeShot = opts.isThreeShot ?? false;
    this.isFireball = opts.isFireball ?? false;
    this.isDunkShot = opts.isDunkShot ?? false;
    this.enchant = opts.enchant ?? null;
    this.scoredThisFlight = false;
    this.touchedRim = false;
    this.targetHoop = opts.targetHoop ?? null;
  }

  update(dt, effects, hoopStates, onScore, onMiss) {
    if (this.pickupLock > 0) {
      this.pickupLock = Math.max(0, this.pickupLock - dt);
      if (this.pickupLock === 0) this.pickupLockPlayer = null;
    }

    if (this.owner) {
      // Follow dribbling hand
      const p = this.owner;
      const dribblePhase = p.onGround ? Math.abs(Math.sin(p.dribbleTime * 11)) : 0;
      const dribbleDrop = p.isCharging || p.isDunking ? 0 : (1 - dribblePhase) * 38;
      this.prevX = this.x;
      this.prevY = this.y;

      if (p.isDunking) {
        this.x = p.x + p.facing * 32;
        this.y = p.y - 152;
      } else if (p.isCharging) {
        this.x = p.x + p.facing * 34;
        this.y = p.y - 130 - p.chargeRatio * 18;
      } else {
        this.x = p.x + p.facing * 46;
        this.y = p.y - 54 + dribbleDrop;
      }
      this.vx = p.vx;
      this.vy = p.vy;
      this.rotation += p.vx * dt * 0.025;
      return;
    }

    this.prevX = this.x;
    this.prevY = this.y;

    // Fireball / Lightning / Ice / Gold enchanted trails
    if (this.isFireball && this.targetHoop && !this.scoredThisFlight) {
      const dx = this.targetHoop.rimX - this.x;
      const dy = this.targetHoop.rimY - 12 - this.y;
      if (Math.abs(dx) < 360 && this.vy > -180) {
        this.vx += dx * 2.8 * dt;
        this.vy += dy * 1.4 * dt;
      }
      effects.spawnTrail(this.x, this.y, '#ff5722', 14);
      effects.spawnTrail(this.x, this.y, '#ffd166', 9);
    } else if (this.enchant === 'lightning_ball') {
      effects.spawnTrail(this.x, this.y, '#a855f7', 12);
      effects.spawnTrail(this.x, this.y, '#e9d5ff', 7);
    } else if (this.enchant === 'ice_ball') {
      effects.spawnTrail(this.x, this.y, '#38bdf8', 11);
    } else if (this.enchant === 'gold_ball') {
      effects.spawnTrail(this.x, this.y, '#facc15', 12);
    } else if (this.isShot && Math.hypot(this.vx, this.vy) > 520) {
      effects.spawnTrail(this.x, this.y, 'rgba(255,209,102,0.55)', 7);
    }

    // Integrate physics
    this.vy += PHYSICS.ballGravity * dt;
    this.vx *= Math.pow(PHYSICS.ballAirDrag, dt * 60);
    this.x += this.vx * dt;
    this.y += this.vy * dt;
    this.rotation += this.vx * dt * 0.018;

    // Floor collision
    if (this.y + this.radius >= COURT.floorY) {
      this.y = COURT.floorY - this.radius;
      if (Math.abs(this.vy) > 130) {
        sfx.bounce(Math.min(1.3, Math.abs(this.vy) / 550));
      }
      this.vy = -Math.abs(this.vy) * PHYSICS.ballRestitution;
      this.vx *= 0.88;
      if (Math.abs(this.vy) < 90) this.vy = 0;

      // Shot ended in a miss if it hit floor without scoring
      if (this.isShot && !this.scoredThisFlight && this.lastShooter) {
        this.isShot = false;
        this.isFireball = false;
        this.isDunkShot = false;
        this.enchant = null;
        onMiss?.(this.lastShooter);
      }
    }

    // Ceiling & Side walls
    if (this.y - this.radius < 20) {
      this.y = 20 + this.radius;
      this.vy = Math.abs(this.vy) * 0.6;
    }
    if (this.x - this.radius < COURT.leftWall) {
      this.x = COURT.leftWall + this.radius;
      this.vx = Math.abs(this.vx) * 0.72;
      sfx.bounce(0.6);
    } else if (this.x + this.radius > COURT.rightWall) {
      this.x = COURT.rightWall - this.radius;
      this.vx = -Math.abs(this.vx) * 0.72;
      sfx.bounce(0.6);
    }

    // Collide with both hoops
    this.collideHoop(HOOPS.left, hoopStates.left, effects, onScore);
    this.collideHoop(HOOPS.right, hoopStates.right, effects, onScore);
  }

  collideHoop(hoop, hoopState, effects, onScore) {
    const r = this.radius;

    // Backboard collision (vertical segment)
    const bx = hoop.boardX;
    const withinBoardY = this.y + r > hoop.boardTop && this.y - r < hoop.boardBottom;
    if (withinBoardY) {
      const distX = this.x - bx;
      if (Math.abs(distX) < r + 6) {
        const pushDir = distX >= 0 ? 1 : -1;
        this.x = bx + pushDir * (r + 6);
        this.vx = Math.abs(this.vx) * 0.72 * pushDir;
        this.touchedRim = true;
        sfx.rimHit();
      }
    }

    // If rim has been dunked/blasted off, skip rim collision & scoring until repaired
    if (hoopState.broken) return;

    // Rim edges (two small solid circles at left & right of rim opening)
    const rimLeftX = hoop.rimX - hoop.rimRadius;
    const rimRightX = hoop.rimX + hoop.rimRadius;
    const rimY = hoop.rimY + hoopState.bendY;

    const rimPoints = [
      { x: rimLeftX, y: rimY },
      { x: rimRightX, y: rimY },
    ];

    // Fireball ignores outer rim bounces slightly so it swishes cleanly
    if (!this.isFireball) {
      for (const pt of rimPoints) {
        const dx = this.x - pt.x;
        const dy = this.y - pt.y;
        const dist = Math.hypot(dx, dy);
        const minDist = r + 5;
        if (dist < minDist && dist > 0.001) {
          const nx = dx / dist;
          const ny = dy / dist;
          this.x = pt.x + nx * minDist;
          this.y = pt.y + ny * minDist;
          const dot = this.vx * nx + this.vy * ny;
          if (dot < 0) {
            this.vx = (this.vx - 2 * dot * nx) * 0.72;
            this.vy = (this.vy - 2 * dot * ny) * 0.72;
            this.touchedRim = true;
            hoopState.bendVel += 120;
            sfx.rimHit();
          }
        }
      }
    }

    // Score detection: ball center passes downward through rim plane inside opening
    if (
      !this.scoredThisFlight &&
      this.prevY <= rimY + 6 &&
      this.y > rimY + 6 &&
      this.vy > 0 &&
      Math.abs(this.x - hoop.rimX) < hoop.rimRadius + (this.isFireball ? 12 : 2)
    ) {
      this.scoredThisFlight = true;
      this.isShot = false;
      // Slow ball gently as it passes through the net
      this.vx *= 0.35;
      this.vy = Math.min(this.vy, 360);
      hoopState.netSway = (this.vx >= 0 ? 1 : -1) * 26;
      hoopState.bendVel += this.isDunkShot ? 420 : 180;
      onScore(hoop.side, this.lastShooter, {
        isThree: this.isThreeShot,
        isDunk: this.isDunkShot,
        isFireball: this.isFireball,
        isDouble: this.enchant === 'gold_ball',
        enchant: this.enchant,
        swish: !this.touchedRim,
      });
      this.isFireball = false;
      this.isDunkShot = false;
      this.enchant = null;
    }
  }
}

/**
 * Compute ballistic launch velocity (vx, vy) from (x0, y0) to hoop rim (tx, ty)
 * given desired flight time T.
 */
export function solveShotVelocity(x0, y0, tx, ty, flightTime) {
  const vx = (tx - x0) / flightTime;
  const vy = (ty - y0 - 0.5 * PHYSICS.ballGravity * flightTime * flightTime) / flightTime;
  return { vx, vy };
}
