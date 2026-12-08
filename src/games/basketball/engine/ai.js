import { COURT } from './config.js';

export class AIController {
  constructor(difficulty = 'normal') {
    this.setDifficulty(difficulty);
    this.decisionTimer = 0;
    this.targetShotCharge = 0.74;
    this.wantShoot = false;
    this.jumpCooldown = 0;
  }

  setDifficulty(diff) {
    this.difficulty = diff;
    const profiles = {
      easy: { react: 0.24, shotSpread: 0.18, stealProb: 0.28, blockProb: 0.25, dashProb: 0.15 },
      normal: { react: 0.12, shotSpread: 0.09, stealProb: 0.55, blockProb: 0.52, dashProb: 0.38 },
      hard: { react: 0.05, shotSpread: 0.035, stealProb: 0.82, blockProb: 0.8, dashProb: 0.65 },
    };
    this.profile = profiles[diff] || profiles.normal;
  }

  computeInput(dt, ai, human, ball, items) {
    const out = {
      left: false,
      right: false,
      jumpPressed: false,
      jumpDown: false,
      actionDown: false,
      actionPressed: false,
      actionReleased: false,
      specialPressed: false,
      itemPressed: false,
      dashPressed: false,
    };

    if (this.jumpCooldown > 0) this.jumpCooldown -= dt;
    this.decisionTimer -= dt;

    const hasBall = ball.owner === ai;
    const humanHasBall = ball.owner === human;
    const hoopX = ai.attackHoop.rimX;
    const distToHoop = Math.abs(ai.x - hoopX);
    const distToHuman = Math.abs(ai.x - human.x);

    // Smart usage of held arcade item
    if (ai.heldItem && this.decisionTimer <= 0) {
      const id = ai.heldItem.id;
      const shouldUse =
        (id === 'magnet' && !hasBall) ||
        (id === 'rocket' && hasBall && distToHoop < 460) ||
        ((id === 'boxing_glove' || id === 'hammer' || id === 'mace') && distToHuman < 135) ||
        ((id === 'water_gun' || id === 'fire_shot' || id === 'ice_cube' || id === 'tornado' || id === 'bomb') &&
          distToHuman < 440) ||
        ((id === 'banana' || id === 'spring' || id === 'trampoline') && ai.onGround);
      if (shouldUse) {
        out.itemPressed = true;
        this.decisionTimer = 0.35;
        return out;
      }
    }

    // Grab nearby pickup if not holding ball and close
    if (items && items.enabled && !hasBall && items.pickups.length > 0) {
      let nearest = null;
      let bestD = 220;
      for (const pk of items.pickups) {
        const d = Math.abs(pk.x - ai.x);
        if (d < bestD) {
          bestD = d;
          nearest = pk;
        }
      }
      if (nearest) {
        out.left = nearest.x < ai.x - 16;
        out.right = nearest.x > ai.x + 16;
        if (nearest.baseY < COURT.floorY - 120 && Math.abs(nearest.x - ai.x) < 60 && ai.onGround) {
          out.jumpPressed = true;
        }
        return out;
      }
    }

    // Special move check
    if (ai.superMeter >= 100 && this.decisionTimer <= 0) {
      const sp = ai.char.special;
      if (
        (sp === 'fireball' && hasBall && distToHoop < 720) ||
        (sp === 'thunder_dunk' && hasBall && distToHoop < 420) ||
        (sp === 'frost_wave' && humanHasBall && Math.abs(ai.x - human.x) < 260) ||
        sp === 'mega_leap'
      ) {
        out.specialPressed = true;
        this.decisionTimer = 0.3;
        return out;
      }
    }

    // Case 1: AI has the ball -> attack hoop, dunk or shoot
    if (hasBall) {
      if (ai.isCharging) {
        out.actionDown = true;
        if (ai.chargeRatio >= this.targetShotCharge) {
          out.actionDown = false;
          out.actionReleased = true;
        }
        return out;
      }

      // Move toward attack hoop
      const dir = hoopX < ai.x ? -1 : 1;
      if (distToHoop > 110) {
        out.left = dir < 0;
        out.right = dir > 0;
      }

      // Dash past defender if opponent is close in front
      const oppBetween = Math.sign(human.x - ai.x) === dir && Math.abs(human.x - ai.x) < 120;
      if (oppBetween && ai.dashCooldown <= 0 && Math.random() < this.profile.dashProb * dt * 5) {
        out.dashPressed = true;
      }

      // Dunk if very close
      if (distToHoop < 155 && ai.onGround && this.jumpCooldown <= 0) {
        out.jumpPressed = true;
        this.jumpCooldown = 0.65;
      } else if (!ai.onGround && distToHoop < 165 && ai.y < COURT.floorY - 45) {
        out.actionPressed = true;
        return out;
      }

      // Shoot from good mid-range or 3pt range
      const goodRange = distToHoop > 190 && distToHoop < 460;
      if (goodRange && this.decisionTimer <= 0 && (!oppBetween || Math.random() < 0.35)) {
        this.decisionTimer = 0.45 + this.profile.react;
        this.targetShotCharge = 0.74 + (Math.random() * 2 - 1) * this.profile.shotSpread;
        out.actionPressed = true;
        out.actionDown = true;
      }
      return out;
    }

    // Case 2: Opponent has the ball -> defend between opponent & own hoop
    if (humanHasBall) {
      const guardX = human.x + Math.sign(ai.defendHoop.rimX - human.x) * 62;
      if (Math.abs(ai.x - guardX) > 22) {
        out.left = guardX < ai.x;
        out.right = guardX > ai.x;
      }

      const distToHuman = Math.abs(ai.x - human.x);
      // Try block when opponent jumps or charges shot
      if (
        (human.isCharging || !human.onGround) &&
        distToHuman < 130 &&
        ai.onGround &&
        this.jumpCooldown <= 0 &&
        Math.random() < this.profile.blockProb
      ) {
        out.jumpPressed = true;
        this.jumpCooldown = 0.55;
      }

      // Try steal when close
      if (
        distToHuman < 82 &&
        ai.stealCooldown <= 0 &&
        this.decisionTimer <= 0
      ) {
        this.decisionTimer = 0.3 + this.profile.react;
        if (Math.random() < this.profile.stealProb) {
          out.actionPressed = true;
        }
      }
      return out;
    }

    // Case 3: Loose ball -> chase it and rebound
    if (Math.abs(ball.x - ai.x) > 18) {
      out.left = ball.x < ai.x;
      out.right = ball.x > ai.x;
    }
    if (
      Math.abs(ball.x - ai.x) < 95 &&
      ball.y < COURT.floorY - 90 &&
      ball.y > COURT.floorY - 260 &&
      ai.onGround &&
      this.jumpCooldown <= 0
    ) {
      out.jumpPressed = true;
      this.jumpCooldown = 0.5;
    }

    return out;
  }
}
