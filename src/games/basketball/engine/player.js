import { COURT, EXPR, HEAD_SHEET, HOOPS, PHYSICS } from './config.js';
import { solveShotVelocity } from './physics.js';
import { drawItemIcon } from './items.js';
import { sfx } from './audio.js';

export class Player {
  constructor(slot, charData, headImage) {
    this.slot = slot; // 0 = left P1, 1 = right P2
    this.char = charData;
    this.headImage = headImage;
    this.attackHoop = slot === 0 ? HOOPS.right : HOOPS.left;
    this.defendHoop = slot === 0 ? HOOPS.left : HOOPS.right;
    this.resetForRound(true);
  }

  resetForRound(fullReset = false) {
    this.x = this.slot === 0 ? 350 : 930;
    this.y = COURT.floorY;
    this.vx = 0;
    this.vy = 0;
    this.facing = this.slot === 0 ? 1 : -1;
    this.onGround = true;
    this.jumpsLeft = 2;

    // Action states
    this.isCharging = false;
    this.chargeTime = 0;
    this.chargeRatio = 0;
    this.isDunking = false;
    this.dunkTimer = 0;
    this.dunkStartX = 0;
    this.dunkStartY = 0;

    this.dashTimer = 0;
    this.dashCooldown = 0;
    this.crossoverTriggered = false;
    this.stealCooldown = 0;
    this.stealAnimTimer = 0;
    this.stunTimer = 0;
    this.slowTimer = 0;
    this.freezeTimer = 0;
    this.shieldTimer = 0;
    this.wingsTimer = 0;
    this.megaLeapTimer = 0;
    this.shootAnimTimer = 0;
    this.weaponSwing = null;
    this.tinyHeadTimer = 0;
    this.squashTimer = 0;
    this.stompImmuneTimer = 0;
    this.headScale = 1;
    this.missStreak = 0;

    if (fullReset) {
      this.heldItem = null;
      this.ballEnchant = null;
    }

    // Animation & Spring-damper head physics
    this.runCycle = 0;
    this.dribbleTime = 0;
    this.headAngle = 0;
    this.headAngVel = 0;
    this.headOffsetY = 0;
    this.headVelY = 0;

    // Expression state machine
    this.expr = EXPR.NEUTRAL;
    this.exprPriority = 0;
    this.exprTimer = 0;

    if (fullReset) {
      this.score = 0;
      this.superMeter = 0;
      this.streak = 0;
      this.stats = { dunks: 0, threes: 0, blocks: 0, steals: 0 };
    }
  }

  addSuper(amount) {
    this.superMeter = Math.min(100, this.superMeter + amount);
  }

  setExpression(expr, priority = 2, duration = 1.5) {
    if (priority >= this.exprPriority || this.exprTimer <= 0) {
      this.expr = expr;
      this.exprPriority = priority;
      this.exprTimer = duration;
    }
  }

  getActiveExpression(isUrgent) {
    if (this.exprTimer > 0) return this.expr;
    if (this.streak >= 2) return EXPR.COOL;
    if (isUrgent) return EXPR.NERVOUS;
    return EXPR.NEUTRAL;
  }

  getSpeed() {
    const statBonus = 1 + (this.char.stats.speed - 8) * 0.03;
    const megaBonus = this.megaLeapTimer > 0 ? 1.24 : 1;
    const wingsBonus = this.wingsTimer > 0 ? 1.3 : 1;
    const slowPenalty = this.slowTimer > 0 ? 0.48 : 1;
    return PHYSICS.playerBaseSpeed * statBonus * megaBonus * wingsBonus * slowPenalty;
  }

  getJumpVel() {
    const statBonus = 1 + (this.char.stats.jump - 8) * 0.025;
    const megaBonus = this.megaLeapTimer > 0 ? 1.22 : 1;
    const wingsBonus = this.wingsTimer > 0 ? 1.2 : 1;
    return PHYSICS.playerJumpVel * statBonus * megaBonus * wingsBonus;
  }

  update(dt, input, opponent, ball, effects, game) {
    // Cooldowns & timers
    if (this.dashCooldown > 0) this.dashCooldown = Math.max(0, this.dashCooldown - dt);
    if (this.stealCooldown > 0) this.stealCooldown = Math.max(0, this.stealCooldown - dt);
    if (this.stealAnimTimer > 0) this.stealAnimTimer = Math.max(0, this.stealAnimTimer - dt);
    if (this.shootAnimTimer > 0) this.shootAnimTimer = Math.max(0, this.shootAnimTimer - dt);
    if (this.stunTimer > 0) this.stunTimer = Math.max(0, this.stunTimer - dt);
    if (this.slowTimer > 0) this.slowTimer = Math.max(0, this.slowTimer - dt);
    if (this.freezeTimer > 0) this.freezeTimer = Math.max(0, this.freezeTimer - dt);
    if (this.shieldTimer > 0) this.shieldTimer = Math.max(0, this.shieldTimer - dt);
    if (this.tinyHeadTimer > 0) this.tinyHeadTimer = Math.max(0, this.tinyHeadTimer - dt);
    if (this.squashTimer > 0) this.squashTimer = Math.max(0, this.squashTimer - dt);
    if (this.stompImmuneTimer > 0) this.stompImmuneTimer = Math.max(0, this.stompImmuneTimer - dt);

    // Defensive safety clamps so player state can never lock up permanently
    if (!Number.isFinite(this.x) || !Number.isFinite(this.y)) {
      this.x = this.slot === 0 ? 350 : 930;
      this.y = COURT.floorY;
    }
    if (!Number.isFinite(this.vx)) this.vx = 0;
    if (!Number.isFinite(this.vy)) this.vy = 0;
    if (this.stunTimer > 1.5) this.stunTimer = 1.5;
    if (this.freezeTimer > 1.8) this.freezeTimer = 1.8;
    if (this.isDunking && this.dunkTimer > 0.85) {
      this.isDunking = false;
      this.isThunderDunk = false;
    }

    // Smooth head scale: shrinks on tiny-head curse, inflates on hot streak!
    const targetHeadScale =
      this.tinyHeadTimer > 0 ? 0.54 : 1 + Math.min(0.55, this.streak * 0.16);
    this.headScale += (targetHeadScale - this.headScale) * Math.min(1, 10 * dt);
    if (this.wingsTimer > 0) {
      this.wingsTimer = Math.max(0, this.wingsTimer - dt);
      if (Math.random() < 0.45) {
        effects.spawnTrail(this.x, this.y - 16, '#fb7185', 8);
      }
    }
    if (this.weaponSwing) {
      this.weaponSwing.timer -= dt;
      if (this.weaponSwing.timer <= 0) this.weaponSwing = null;
    }
    if (this.megaLeapTimer > 0) {
      this.megaLeapTimer = Math.max(0, this.megaLeapTimer - dt);
      if (Math.random() < 0.45) {
        effects.spawnTrail(this.x, this.y - 50, '#10b981', 9);
      }
    }
    if (this.exprTimer > 0) {
      this.exprTimer = Math.max(0, this.exprTimer - dt);
      if (this.exprTimer === 0) this.exprPriority = 0;
    }

    const hasBall = ball.owner === this;

    // On-fire aura
    if (this.streak >= 2 && Math.random() < 0.35) {
      effects.spawnTrail(this.x, this.y - 12, '#ff6b35', 8);
    }

    // Active Dunk Sequence
    if (this.isDunking) {
      this.updateDunk(dt, ball, effects, game);
      this.updateHeadSpring(dt);
      return;
    }

    // Frozen or Stunned state
    if (this.freezeTimer > 0 || this.stunTimer > 0) {
      this.isCharging = false;
      this.chargeTime = 0;
      this.vx *= Math.pow(0.85, dt * 60);
      this.applyPhysics(dt);
      this.updateHeadSpring(dt);
      return;
    }

    // Use held arcade weapon / item
    if (input.itemPressed && this.heldItem && game.items) {
      game.items.useHeldItem(this, opponent, ball, effects, game);
      if (this.isDunking) return;
    }

    // Special Move activation
    if (input.specialPressed && this.superMeter >= 100) {
      this.triggerSpecial(opponent, ball, effects, game);
      if (this.isDunking) return;
    }

    // Horizontal movement & Crossover Dash
    const moveDir = (input.right ? 1 : 0) - (input.left ? 1 : 0);
    if (input.dashPressed && this.dashCooldown <= 0 && !this.isCharging) {
      const dir = moveDir !== 0 ? moveDir : this.facing;
      this.facing = dir;
      this.dashTimer = PHYSICS.dashDuration;
      this.dashCooldown = PHYSICS.dashCooldown;
      this.crossoverTriggered = false;
      this.vx = dir * PHYSICS.dashSpeed;
      this.headAngVel += dir * 9;
      sfx.dash();
      effects.spawnBurst(this.x, this.y - 30, this.char.jerseyColor, 8, 180, 5);
    }

    if (this.dashTimer > 0) {
      this.dashTimer = Math.max(0, this.dashTimer - dt);
      effects.spawnAfterimage(this.x, this.y, this.facing, this.char.jerseyColor);

      // Crossover ankle-breaker when dashing past opponent with ball
      if (
        hasBall &&
        !this.crossoverTriggered &&
        opponent.stunTimer <= 0 &&
        Math.abs(this.x - opponent.x) < 60 &&
        Math.abs(this.y - opponent.y) < 80
      ) {
        this.crossoverTriggered = true;
        opponent.stunTimer = 0.38;
        opponent.setExpression(EXPR.SURPRISED, 3, 1.1);
        this.addSuper(10);
        effects.spawnBurst(opponent.x, opponent.y - 40, '#facc15', 12, 220, 5);
        effects.spawnText(this.x, this.y - 210, 'CROSSOVER!', '#38bdf8', 0.95);
      }
    } else {
      // Mild body-contact friction when rubbing past defender on ground (never blocks!)
      const rubbing =
        this.onGround &&
        opponent.onGround &&
        Math.abs(this.x - opponent.x) < 48 &&
        Math.abs(this.y - opponent.y) < 70;
      const contactFactor = rubbing ? 0.78 : 1;
      const targetVx = moveDir * this.getSpeed() * contactFactor * (this.isCharging ? 0.35 : 1);
      const accel = this.onGround ? 18 : 10;
      this.vx += (targetVx - this.vx) * Math.min(1, accel * dt);

      if (moveDir !== 0) {
        this.facing = moveDir;
      } else if (hasBall) {
        this.facing = this.attackHoop.rimX > this.x ? 1 : -1;
      } else {
        this.facing = ball.x >= this.x ? 1 : -1;
      }
    }

    // Jump & Double Jump (allows leaping over defenders)
    if (input.jumpPressed && this.jumpsLeft > 0) {
      const isSecondJump = !this.onGround;
      this.vy = this.getJumpVel() * (isSecondJump ? 0.86 : 1);
      this.onGround = false;
      this.jumpsLeft -= 1;
      this.headVelY -= isSecondJump ? 130 : 160;
      this.headAngVel -= this.facing * 5;
      sfx.jump();
      if (isSecondJump) {
        effects.spawnBurst(this.x, this.y - 10, '#e2e8f0', 10, 170, 5);
      }
    }

    // Action button: Shoot / Dunk (with ball) OR Steal / Block (without ball)
    if (hasBall) {
      const distToHoop = Math.abs(this.x - this.attackHoop.rimX);

    // Check for Dunk if airborne near hoop and pressing action (cannot dunk on broken hoop)
      const attackHoopState = game.hoopStates[this.attackHoop.side];
      if (
        input.actionPressed &&
        !this.onGround &&
        distToHoop < 175 &&
        this.y < COURT.floorY - 35 &&
        !attackHoopState?.broken
      ) {
        this.startDunk(false, effects);
        return;
      }

      // Start charging shot
      if (input.actionPressed) {
        this.isCharging = true;
        this.chargeTime = 0;
        this.facing = this.attackHoop.rimX > this.x ? 1 : -1;
      }

      if (this.isCharging) {
        this.chargeTime += dt;
        // Oscillating charge bar or smooth ramp up to 1.05s
        this.chargeRatio = Math.min(1, this.chargeTime / 0.85);
        // Auto jump at sweet spot if player is holding on ground for crisp feel
        if (input.actionReleased || this.chargeTime >= 1.15) {
          this.releaseShot(ball, effects, false);
        }
      }
    } else {
      this.isCharging = false;
      this.chargeTime = 0;

      // Steal attempt on ground or quick swipe in air
      if (input.actionPressed && this.stealCooldown <= 0) {
        this.stealCooldown = PHYSICS.stealCooldown;
        this.stealAnimTimer = 0.22;
        this.trySteal(opponent, ball, effects);
      }
    }

    // Integrate physics
    const wasOnGround = this.onGround;
    this.applyPhysics(dt);

    // Landing squash on head spring
    if (!wasOnGround && this.onGround) {
      this.headVelY += 260;
      this.headAngVel += this.facing * 4;
    }

    // Run & dribble animation clocks
    if (this.onGround && Math.abs(this.vx) > 25) {
      this.runCycle += dt * (Math.abs(this.vx) / 36);
    } else {
      this.runCycle *= 0.85;
    }
    if (hasBall) {
      this.dribbleTime += dt;
    }

    // Pickup loose ball or block opponent's shot
    this.checkBallInteraction(ball, opponent, effects);
    this.updateHeadSpring(dt);
  }

  applyPhysics(dt) {
    this.vy += PHYSICS.gravity * dt;
    this.x += this.vx * dt;
    this.y += this.vy * dt;

    if (this.y >= COURT.floorY) {
      this.y = COURT.floorY;
      this.vy = 0;
      this.onGround = true;
      this.jumpsLeft = 2;
    }
    const halfW = 30;
    if (this.x < COURT.leftWall + halfW) {
      this.x = COURT.leftWall + halfW;
      this.vx = 0;
    } else if (this.x > COURT.rightWall - halfW) {
      this.x = COURT.rightWall - halfW;
      this.vx = 0;
    }
  }

  updateHeadSpring(dt) {
    // Lean slightly with acceleration/velocity
    const targetAngle = Math.max(-0.22, Math.min(0.22, this.vx * 0.00032));
    const kAngle = 140;
    const dAngle = 14;
    this.headAngVel += ((targetAngle - this.headAngle) * kAngle - this.headAngVel * dAngle) * dt;
    this.headAngle += this.headAngVel * dt;

    const kY = 180;
    const dY = 16;
    this.headVelY += (-this.headOffsetY * kY - this.headVelY * dY) * dt;
    this.headOffsetY += this.headVelY * dt;
    this.headOffsetY = Math.max(-18, Math.min(18, this.headOffsetY));
  }

  releaseShot(ball, effects, isFireball = false) {
    this.isCharging = false;
    this.shootAnimTimer = 0.28;
    const hoop = this.attackHoop;
    this.facing = hoop.rimX > this.x ? 1 : -1;

    // Give a small hop if shooting from ground
    if (this.onGround && !isFireball) {
      this.vy = -440;
      this.onGround = false;
    }

    const startX = this.x + this.facing * 32;
    const startY = this.y - 138;
    const dist = Math.abs(hoop.rimX - startX);
    const isThree = dist >= COURT.threePtDist;

    // Sweet spot: 0.62 - 0.88 (wider when On Fire or high shoot stat)
    const shootBonus = (this.char.stats.shoot - 7) * 0.03 + (this.streak >= 2 ? 0.08 : 0);
    const sweetMin = Math.max(0.48, 0.62 - shootBonus);
    const sweetMax = Math.min(0.96, 0.88 + shootBonus);
    const isPerfect = isFireball || (this.chargeRatio >= sweetMin && this.chargeRatio <= sweetMax);

    // Compute error offset in target X
    let targetX = hoop.rimX;
    let targetY = hoop.rimY - 10;
    if (!isPerfect) {
      const center = (sweetMin + sweetMax) * 0.5;
      const delta = this.chargeRatio - center; // negative = short, positive = long
      const dirToHoop = Math.sign(hoop.rimX - startX);
      const missScale = 155 + dist * 0.14;
      targetX += dirToHoop * delta * missScale + (Math.random() - 0.5) * 28;
    }

    const enchant = isFireball ? 'fire_ball' : this.ballEnchant;
    if (!isFireball && this.ballEnchant) {
      this.ballEnchant = null;
    }
    const useFire = isFireball || enchant === 'fire_ball';

    const flightTime = Math.max(
      0.46,
      Math.min(1.08, (enchant === 'lightning_ball' ? 0.42 : 0.52) + dist / 1080)
    );
    const { vx, vy } = solveShotVelocity(startX, startY, targetX, targetY, flightTime);

    ball.launch(startX, startY, vx, vy, this, {
      isShot: true,
      isThreeShot: isThree,
      isFireball: useFire,
      isDunkShot: false,
      enchant,
      targetHoop: hoop,
    });

    this.headAngVel -= this.facing * 7;
    if (useFire) {
      sfx.special();
      effects.spawnText(this.x, this.y - 210, '🔥 烈焰流星!', '#ff5722', 1.15);
      this.setExpression(EXPR.ROAR, 4, 1.5);
    } else if (enchant === 'lightning_ball') {
      sfx.special();
      effects.spawnText(this.x, this.y - 210, '⚡ 雷电快球!', '#c084fc', 1.1);
    } else if (enchant === 'gold_ball') {
      sfx.special();
      effects.spawnText(this.x, this.y - 210, '🌟 双倍金球!', '#facc15', 1.1);
    } else {
      sfx.shoot(isPerfect);
      if (isPerfect) {
        effects.spawnText(this.x, this.y - 205, 'PERFECT!', '#4ade80', 0.92);
      }
    }
    this.chargeTime = 0;
    this.chargeRatio = 0;
  }

  startDunk(isThunder = false, effects) {
    this.isCharging = false;
    this.isDunking = true;
    this.isThunderDunk = isThunder;
    this.dunkTimer = 0;
    this.dunkDuration = isThunder ? 0.34 : 0.3;
    this.dunkStartX = this.x;
    this.dunkStartY = this.y;
    this.facing = this.attackHoop.rimX > this.x ? 1 : -1;
    this.setExpression(EXPR.ROAR, 4, 1.6);
    if (isThunder) {
      sfx.special();
      effects.spawnText(this.x, this.y - 170, '⚡ 闪电暴扣!', '#38bdf8', 1.2);
    } else {
      sfx.jump();
    }
  }

  updateDunk(dt, ball, effects, game) {
    this.dunkTimer += dt;
    const t = Math.min(1, this.dunkTimer / this.dunkDuration);
    const hoop = this.attackHoop;
    const targetX = hoop.rimX - this.facing * 26;
    const targetY = hoop.rimY + 72;

    // Smooth parabolic leap toward rim
    this.x = this.dunkStartX + (targetX - this.dunkStartX) * t;
    const arcLift = Math.sin(t * Math.PI) * (this.isThunderDunk ? 160 : 100);
    this.y = this.dunkStartY + (targetY - this.dunkStartY) * t - arcLift;

    if (this.isThunderDunk) {
      effects.spawnTrail(this.x, this.y - 70, '#38bdf8', 13);
      effects.spawnAfterimage(this.x, this.y, this.facing, '#38bdf8');
    }

    if (t >= 1) {
      this.isDunking = false;
      this.vx = -this.facing * 120;
      this.vy = 140;
      this.onGround = false;
      this.stats.dunks += 1;

      // Slam ball straight through rim & damage hoop durability!
      const dunkEnchant = this.ballEnchant;
      this.ballEnchant = null;
      ball.launch(hoop.rimX, hoop.rimY - 12, 0, 520, this, {
        isShot: true,
        isThreeShot: false,
        isFireball: this.isThunderDunk || dunkEnchant === 'fire_ball',
        isDunkShot: true,
        enchant: dunkEnchant,
        targetHoop: hoop,
        pickupLock: 0.55,
      });

      game.damageHoop(hoop.side, this, this.isThunderDunk ? 2 : 1);

      sfx.dunk();
      effects.shake(this.isThunderDunk ? 16 : 11, 0.28);
      effects.freeze(0.085);
      effects.flash(this.isThunderDunk ? '#38bdf8' : '#ffd166', 0.28);
      effects.spawnBurst(
        hoop.rimX,
        hoop.rimY,
        this.isThunderDunk ? '#38bdf8' : '#ff9f1c',
        28,
        420,
        7
      );
      effects.spawnPixelFx(
        this.isThunderDunk ? 'zap' : 'crit',
        hoop.rimX,
        hoop.rimY,
        this.isThunderDunk ? 2.1 : 1.75,
        1.15
      );
      effects.spawnText(
        hoop.rimX,
        hoop.rimY - 65,
        this.isThunderDunk ? '⚡ THUNDER DUNK!' : 'SLAM DUNK!',
        this.isThunderDunk ? '#38bdf8' : '#ff9f1c',
        1.2
      );
      this.isThunderDunk = false;
    }
  }

  trySteal(opponent, ball, effects) {
    if (ball.owner !== opponent || opponent.isDunking) return;
    const dist = Math.hypot(this.x - opponent.x, this.y - opponent.y);
    const reach = this.megaLeapTimer > 0 ? 115 : 88;
    if (dist <= reach) {
      const defChance = 0.58 + (this.char.stats.defense - 7) * 0.07 + (this.megaLeapTimer > 0 ? 0.25 : 0);
      if (Math.random() < defChance) {
        // Knock ball loose and stun opponent
        ball.launch(
          opponent.x + this.facing * 20,
          opponent.y - 75,
          this.facing * 260,
          -340,
          this,
          { isShot: false, pickupLock: 0.16 }
        );
        opponent.stunTimer = PHYSICS.stunDuration;
        opponent.isCharging = false;
        opponent.setExpression(EXPR.SURPRISED, 3, 1.25);
        this.stats.steals += 1;
        this.addSuper(20);
        sfx.steal();
        effects.shake(6, 0.14);
        effects.spawnBurst(opponent.x, opponent.y - 60, '#ffd166', 14, 260, 5);
        effects.spawnText(this.x, this.y - 160, 'STEAL!', '#facc15', 1.0);
      } else {
        sfx.dash();
      }
    }
  }

  checkBallInteraction(ball, opponent, effects) {
    if (ball.owner) return;
    if (ball.pickupLock > 0 && ball.pickupLockPlayer === this) return;

    // Measure distance from ball to closest point along player's full vertical body (feet to head)
    // so a ball resting on the floor is ALWAYS reachable!
    const clampedY = Math.max(this.y - 160, Math.min(this.y - 14, ball.y));
    const dist = Math.hypot(ball.x - this.x, ball.y - clampedY);
    const reach = this.megaLeapTimer > 0 ? 86 : 64;

    if (dist > reach) return;

    // Check for BLOCK if opponent shot it and we're airborne
    if (
      ball.isShot &&
      !ball.scoredThisFlight &&
      !ball.isFireball &&
      ball.lastShooter === opponent &&
      !this.onGround &&
      ball.y < COURT.floorY - 90
    ) {
      // Lightning ball shocks anyone trying to block it!
      if (ball.enchant === 'lightning_ball') {
        this.stunTimer = 0.95;
        this.vx = -this.facing * 380;
        this.setExpression(EXPR.SURPRISED, 4, 1.2);
        sfx.block();
        effects.spawnBurst(this.x, this.y - 90, '#a855f7', 22, 340, 6);
        effects.spawnPixelFx('zap', this.x, this.y - 90, 1.9, 1.2);
        effects.spawnText(this.x, this.y - 210, '⚡ 触电防帽!', '#c084fc', 1.15);
        return;
      }
      // Ice ball freezes blocker's legs
      if (ball.enchant === 'ice_ball') {
        this.slowTimer = Math.max(this.slowTimer, 3.5);
      }
      const swatDir = this.x < opponent.x ? 1 : -1;
      ball.vx = swatDir * 680;
      ball.vy = -340;
      ball.isShot = false;
      ball.pickupLock = 0.25;
      ball.pickupLockPlayer = opponent;
      this.stats.blocks += 1;
      this.addSuper(30);
      opponent.setExpression(EXPR.ANGRY, 3, 1.5);
      this.setExpression(EXPR.ROAR, 3, 1.1);
      sfx.block();
      effects.shake(12, 0.22);
      effects.freeze(0.08);
      effects.spawnBurst(ball.x, ball.y, '#ef4444', 22, 380, 6);
      effects.spawnPixelFx('pow', ball.x, ball.y, 1.45, 1.25);
      effects.spawnText(ball.x, ball.y - 45, 'BLOCKED!', '#ef4444', 1.25);
      return;
    }

    // Pickup ball
    if (ball.pickupLock <= 0 || ball.pickupLockPlayer !== this) {
      ball.owner = this;
      ball.isShot = false;
      ball.isFireball = false;
      ball.isDunkShot = false;
    }
  }

  triggerSpecial(opponent, ball, effects, game) {
    const type = this.char.special;
    const hasBall = ball.owner === this;

    if (type === 'fireball') {
      if (!hasBall) {
        effects.spawnText(this.x, this.y - 160, '需持球释放!', '#fca5a5', 0.8);
        return;
      }
      this.superMeter = 0;
      game.triggerCutin(this, '🔥 烈焰流星 !!', '#ff5722');
      this.releaseShot(ball, effects, true);
      effects.shake(9, 0.2);
      effects.flash('#ff5722', 0.22);
    } else if (type === 'thunder_dunk') {
      if (!hasBall) {
        effects.spawnText(this.x, this.y - 160, '需持球释放!', '#fca5a5', 0.8);
        return;
      }
      if (game.hoopStates[this.attackHoop.side]?.broken) {
        effects.spawnText(this.x, this.y - 160, '篮筐维修中!', '#fde047', 0.85);
        return;
      }
      if (Math.abs(this.x - this.attackHoop.rimX) > 480) {
        effects.spawnText(this.x, this.y - 160, '再靠近篮筐!', '#93c5fd', 0.85);
        return;
      }
      this.superMeter = 0;
      game.triggerCutin(this, '⚡ 闪电暴扣 !!', '#38bdf8');
      this.startDunk(true, effects);
    } else if (type === 'frost_wave') {
      this.superMeter = 0;
      game.triggerCutin(this, '❄️ 冰霜冲击 !!', '#06b6d4');
      sfx.special();
      this.setExpression(EXPR.ROAR, 4, 1.4);
      effects.flash('#06b6d4', 0.26);
      effects.shake(10, 0.22);
      effects.spawnBurst(this.x, this.y - 60, '#22d3ee', 34, 480, 7);
      effects.spawnPixelFx('ice', this.x, this.y - 70, 2.0, 2.2);
      effects.spawnText(this.x, this.y - 170, '❄️ 冰霜冲击!', '#22d3ee', 1.15);

      const pushDir = opponent.x >= this.x ? 1 : -1;
      opponent.vx = pushDir * 640;
      opponent.vy = -340;
      opponent.onGround = false;
      opponent.stunTimer = 0.75;
      opponent.slowTimer = 3.5;
      opponent.isCharging = false;
      opponent.setExpression(EXPR.SURPRISED, 4, 1.5);

      if (ball.owner === opponent) {
        ball.owner = this;
      }
    } else if (type === 'mega_leap') {
      this.superMeter = 0;
      game.triggerCutin(this, '🌀 引力狂飙 !!', '#10b981');
      this.megaLeapTimer = 5.5;
      sfx.special();
      this.setExpression(EXPR.ROAR, 4, 1.5);
      effects.flash('#10b981', 0.22);
      effects.shake(8, 0.18);
      effects.spawnBurst(this.x, this.y - 60, '#10b981', 26, 360, 6);
      effects.spawnText(this.x, this.y - 170, '🌀 引力狂飙!', '#34d399', 1.15);
    }
  }

  draw(ctx, isUrgent, hasBall, itemSheet) {
    ctx.save();

    // Ground shadow
    const heightAboveFloor = Math.max(0, COURT.floorY - this.y);
    const shadowScale = Math.max(0.35, 1 - heightAboveFloor / 420);
    ctx.fillStyle = 'rgba(0, 0, 0, 0.34)';
    ctx.beginPath();
    ctx.ellipse(this.x, COURT.floorY + 4, 46 * shadowScale, 12 * shadowScale, 0, 0, Math.PI * 2);
    ctx.fill();

    // Mega leap / Super ready aura ring
    if (this.megaLeapTimer > 0) {
      ctx.strokeStyle = 'rgba(16, 185, 129, 0.75)';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.ellipse(this.x, COURT.floorY + 3, 56, 15, 0, 0, Math.PI * 2);
      ctx.stroke();
    } else if (this.superMeter >= 100) {
      ctx.strokeStyle = 'rgba(250, 204, 21, 0.85)';
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.ellipse(this.x, COURT.floorY + 3, 52, 14, 0, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Frost tint if slowed
    const slowed = this.slowTimer > 0;

    ctx.translate(this.x, this.y);

    // Slight body tilt when running or dunking
    const bodyTilt = this.isDunking
      ? this.facing * 0.26
      : Math.max(-0.14, Math.min(0.14, this.vx * 0.00022));
    ctx.rotate(bodyTilt);

    // Scale up whole character for bold arcade proportions (+ pancake squash when stomped!)
    const bodyScale = 1.26;
    const sq = this.squashTimer > 0 ? Math.min(1, this.squashTimer / 0.25) : 0;
    const squashX = 1 + sq * 0.45;
    const squashY = 1 - sq * 0.62;
    ctx.save();
    ctx.scale(this.facing * bodyScale * squashX, bodyScale * squashY);

    // Legs animation
    const stride = this.onGround ? Math.sin(this.runCycle) * 14 : 10;
    const kneeLift = this.onGround ? Math.max(0, Math.cos(this.runCycle)) * 8 : 12;

    this.drawLeg(ctx, -10, -24, -10 - stride, -2 - (this.onGround ? 0 : 8), slowed);
    this.drawLeg(ctx, 10, -24, 10 + stride, -2 - kneeLift, slowed);

    // Back arm
    this.drawArm(ctx, -14, -62, hasBall ? 14 : -18, hasBall ? -46 : -34, slowed);

    // Shorts
    ctx.fillStyle = slowed ? '#38bdf8' : this.char.shortsColor;
    ctx.strokeStyle = '#111827';
    ctx.lineWidth = 3;
    this.roundRect(ctx, -20, -38, 40, 20, 6);
    ctx.fill();
    ctx.stroke();

    // Torso (Jersey)
    ctx.fillStyle = slowed ? '#67e8f9' : this.char.jerseyColor;
    this.roundRect(ctx, -21, -72, 42, 38, 10);
    ctx.fill();
    ctx.stroke();

    // Jersey side stripe & collar
    ctx.fillStyle = this.char.jerseySecondary;
    ctx.fillRect(-19, -68, 6, 30);
    ctx.beginPath();
    ctx.arc(0, -72, 9, 0, Math.PI);
    ctx.fill();

    // Jersey number (counter-flip text so digits read correctly when facing left)
    ctx.save();
    ctx.translate(2, -52);
    ctx.scale(this.facing, 1);
    ctx.fillStyle = '#ffffff';
    ctx.strokeStyle = '#111827';
    ctx.lineWidth = 3;
    ctx.font = '900 18px "Impact", "Arial Black", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.strokeText(this.char.number, 0, 0);
    ctx.fillText(this.char.number, 0, 0);
    ctx.restore();

    // Front arm (dribbling / shooting / dunking / stealing)
    let handX = 20;
    let handY = -42;
    if (this.isDunking) {
      handX = 24;
      handY = -114;
    } else if (this.isCharging || this.shootAnimTimer > 0) {
      handX = 24;
      handY = -98;
    } else if (this.stealAnimTimer > 0) {
      handX = 38;
      handY = -58;
    } else if (hasBall) {
      handX = 32;
      handY = -46 + (1 - Math.abs(Math.sin(this.dribbleTime * 11))) * 14;
    }
    this.drawArm(ctx, 14, -62, handX, handY, slowed);

    // Active melee weapon swing attached to front hand
    if (this.weaponSwing && itemSheet) {
      const p = 1 - this.weaponSwing.timer / this.weaponSwing.duration;
      ctx.save();
      ctx.translate(handX + 8, handY);
      const swingAngle = -1.35 + p * 2.7;
      ctx.rotate(swingAngle);
      drawItemIcon(ctx, itemSheet, this.weaponSwing.idx, 36, -12, 72);
      ctx.restore();
    }

    // Big Head mounted on neck anchor with spring-damper physics
    const neckX = 0;
    const neckY = -72 + this.headOffsetY;
    ctx.save();
    ctx.translate(neckX, neckY);
    ctx.rotate(this.headAngle * this.facing);

    const headDrawSize = 122 * this.headScale;
    const exprIdx = this.getActiveExpression(isUrgent);
    if (this.headImage && this.headImage.complete && this.headImage.naturalWidth > 0) {
      const col = exprIdx % HEAD_SHEET.cols;
      const row = Math.floor(exprIdx / HEAD_SHEET.cols);
      const sx = col * HEAD_SHEET.cellSize;
      const sy = row * HEAD_SHEET.cellSize;
      ctx.drawImage(
        this.headImage,
        sx,
        sy,
        HEAD_SHEET.cellSize,
        HEAD_SHEET.cellSize,
        -headDrawSize / 2,
        -headDrawSize + 10,
        headDrawSize,
        headDrawSize
      );
    } else {
      // Fallback circle head if image missing
      ctx.fillStyle = this.char.skinTone;
      ctx.beginPath();
      ctx.arc(0, -48, 44, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
    ctx.restore();

    ctx.restore(); // end facing & bodyScale

    // Shield bubble visual
    if (this.shieldTimer > 0) {
      ctx.save();
      ctx.strokeStyle = 'rgba(96, 165, 250, 0.9)';
      ctx.fillStyle = 'rgba(59, 130, 246, 0.16)';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.ellipse(0, -108, 66, 108, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }

    // Frozen ice block visual
    if (this.freezeTimer > 0) {
      ctx.save();
      ctx.fillStyle = 'rgba(34, 211, 238, 0.35)';
      ctx.strokeStyle = 'rgba(165, 243, 252, 0.92)';
      ctx.lineWidth = 4;
      this.roundRect(ctx, -56, -205, 112, 205, 16);
      ctx.fill();
      ctx.stroke();
      if (itemSheet) {
        ctx.globalAlpha = 0.72;
        drawItemIcon(ctx, itemSheet, 18, 0, -90, 128);
      }
      ctx.restore();
    }

    // Stun stars above head
    if (this.stunTimer > 0) {
      const t = performance.now() * 0.012;
      for (let i = 0; i < 3; i++) {
        const ang = t + (i * Math.PI * 2) / 3;
        ctx.fillStyle = '#fde047';
        ctx.beginPath();
        ctx.arc(Math.cos(ang) * 34, -242 + Math.sin(ang) * 8, 6, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Shot charge meter above head
    if (this.isCharging) {
      const barW = 92;
      const barH = 13;
      const bx = -barW / 2;
      const by = -254;
      ctx.fillStyle = 'rgba(15, 23, 42, 0.85)';
      this.roundRect(ctx, bx - 2, by - 2, barW + 4, barH + 4, 6);
      ctx.fill();

      // Sweet spot green zone highlight
      const shootBonus = (this.char.stats.shoot - 7) * 0.03 + (this.streak >= 2 ? 0.08 : 0);
      const sweetMin = Math.max(0.48, 0.62 - shootBonus);
      const sweetMax = Math.min(0.96, 0.88 + shootBonus);
      ctx.fillStyle = 'rgba(74, 222, 128, 0.45)';
      ctx.fillRect(bx + barW * sweetMin, by, barW * (sweetMax - sweetMin), barH);

      // Current fill
      const inSweet = this.chargeRatio >= sweetMin && this.chargeRatio <= sweetMax;
      ctx.fillStyle = inSweet ? '#4ade80' : this.chargeRatio > sweetMax ? '#ef4444' : '#facc15';
      ctx.fillRect(bx, by, barW * this.chargeRatio, barH);
    }

    // Player tag (P1 / P2 + Name)
    ctx.font = '800 18px "PingFang SC", "Microsoft YaHei", sans-serif';
    ctx.textAlign = 'center';
    const label = `${this.slot === 0 ? '1P' : '2P'} ${this.char.name}`;
    const labelY = this.isCharging ? -274 : -248;
    ctx.fillStyle = 'rgba(15, 23, 42, 0.8)';
    const tw = ctx.measureText(label).width + 20;
    this.roundRect(ctx, -tw / 2, labelY - 14, tw, 28, 8);
    ctx.fill();
    ctx.fillStyle = this.slot === 0 ? '#60a5fa' : '#f87171';
    ctx.fillText(label, 0, labelY + 6);

    ctx.restore();
  }

  drawLeg(ctx, x1, y1, x2, y2, slowed) {
    ctx.strokeStyle = '#111827';
    ctx.lineWidth = 11;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2 - 6);
    ctx.stroke();

    ctx.strokeStyle = slowed ? '#bae6fd' : this.char.skinTone;
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2 - 6);
    ctx.stroke();

    // Sneaker
    ctx.fillStyle = this.char.shoeColor;
    ctx.strokeStyle = '#111827';
    ctx.lineWidth = 2.5;
    this.roundRect(ctx, x2 - 7, y2 - 9, 20, 10, 4);
    ctx.fill();
    ctx.stroke();
  }

  drawArm(ctx, x1, y1, x2, y2, slowed) {
    ctx.strokeStyle = '#111827';
    ctx.lineWidth = 11;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();

    ctx.strokeStyle = slowed ? '#bae6fd' : this.char.skinTone;
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();
  }

  roundRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }
}
