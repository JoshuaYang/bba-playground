import { COURT, EXPR, HOOPS, PHYSICS } from './config.js';
import { sfx } from './audio.js';

export const ITEM_SHEET = {
  cols: 7,
  rows: 3,
  cellSize: 160,
};

// 21 arcade items matching assets/items.webp (row-major 7x3)
export const ITEM_DEFS = [
  // Row 0: Ball Enchants & Special Mobility
  { idx: 0, id: 'fire_ball', name: '火焰球', color: '#ff5722', instant: true, kind: 'enchant' },
  { idx: 1, id: 'ice_ball', name: '冰霜球', color: '#38bdf8', instant: true, kind: 'enchant' },
  { idx: 2, id: 'lightning_ball', name: '雷电球', color: '#a855f7', instant: true, kind: 'enchant' },
  { idx: 3, id: 'gold_ball', name: '双倍金球', color: '#facc15', instant: true, kind: 'enchant' },
  { idx: 4, id: 'magnet', name: '超级磁铁', color: '#ef4444', instant: false, kind: 'utility' },
  { idx: 5, id: 'tornado', name: '龙卷风', color: '#60a5fa', instant: false, kind: 'ranged' },
  { idx: 6, id: 'rocket', name: '火箭冲刺', color: '#f97316', instant: false, kind: 'mobility' },

  // Row 1: Weapons, Traps & Consumables
  { idx: 7, id: 'boxing_glove', name: '拳击手套', color: '#dc2626', instant: false, kind: 'melee' },
  { idx: 8, id: 'hammer', name: '大红木锤', color: '#ef4444', instant: false, kind: 'melee' },
  { idx: 9, id: 'water_gun', name: '高压水枪', color: '#0ea5e9', instant: false, kind: 'ranged' },
  { idx: 10, id: 'mace', name: '流星锤', color: '#94a3b8', instant: false, kind: 'melee' },
  { idx: 11, id: 'banana', name: '香蕉皮', color: '#facc15', instant: false, kind: 'trap' },
  { idx: 12, id: 'potion', name: '能量药水', color: '#22c55e', instant: true, kind: 'buff' },
  { idx: 13, id: 'bomb', name: '定时炸弹', color: '#475569', instant: false, kind: 'ranged' },

  // Row 2: Buffs, Pads & Elemental Projectiles
  { idx: 14, id: 'shield', name: '篮球护盾', color: '#3b82f6', instant: true, kind: 'buff' },
  { idx: 15, id: 'wings', name: '飞翼球鞋', color: '#f43f5e', instant: true, kind: 'buff' },
  { idx: 16, id: 'spring', name: '弹簧踏板', color: '#ef4444', instant: false, kind: 'pad' },
  { idx: 17, id: 'trampoline', name: '超级蹦床', color: '#0284c7', instant: false, kind: 'pad' },
  { idx: 18, id: 'ice_cube', name: '寒冰块', color: '#22d3ee', instant: false, kind: 'ranged' },
  { idx: 19, id: 'fire_shot', name: '烈焰火球', color: '#f97316', instant: false, kind: 'ranged' },
  { idx: 20, id: 'hourglass', name: '时间沙漏', color: '#eab308', instant: true, kind: 'debuff' },
];

export const ITEM_BY_ID = Object.fromEntries(ITEM_DEFS.map((d) => [d.id, d]));

export function drawItemIcon(ctx, sheet, idx, x, y, size) {
  if (!sheet || !sheet.complete || sheet.naturalWidth === 0) return;
  const col = idx % ITEM_SHEET.cols;
  const row = Math.floor(idx / ITEM_SHEET.cols);
  ctx.drawImage(
    sheet,
    col * ITEM_SHEET.cellSize,
    row * ITEM_SHEET.cellSize,
    ITEM_SHEET.cellSize,
    ITEM_SHEET.cellSize,
    x - size / 2,
    y - size / 2,
    size,
    size
  );
}

export class ItemManager {
  constructor(itemSheet) {
    this.sheet = itemSheet;
    this.enabled = true;
    this.reset();
  }

  setSheet(sheet) {
    this.sheet = sheet;
  }

  reset() {
    this.pickups = []; // floating collectibles on court
    this.projectiles = []; // moving attacks (water, fireball, ice, bomb, tornado)
    this.deployables = []; // ground objects (banana, spring, trampoline)
    this.spawnTimer = 4.5;
  }

  update(dt, players, ball, effects, game) {
    if (!this.enabled) return;

    // Periodic item spawn (faster & higher cap during Fever Time!)
    const isFever = game?.isFeverTime;
    const maxPickups = isFever ? 3 : 2;
    this.spawnTimer -= dt;
    if (this.spawnTimer <= 0 && this.pickups.length < maxPickups) {
      this.spawnRandomPickup();
      this.spawnTimer = isFever ? 3.2 + Math.random() * 1.6 : 6.5 + Math.random() * 3.5;
    }

    // Update floating pickups & check player collection
    for (let i = this.pickups.length - 1; i >= 0; i--) {
      const pk = this.pickups[i];
      pk.age += dt;
      pk.life -= dt;
      if (pk.life <= 0) {
        this.pickups.splice(i, 1);
        continue;
      }
      const py = pk.baseY + Math.sin(pk.age * 4) * 10;
      for (const p of players) {
        const dist = Math.hypot(p.x - pk.x, p.y - 80 - py);
        if (dist < 68) {
          this.collectPickup(p, players[1 - p.slot], pk.def, ball, effects);
          this.pickups.splice(i, 1);
          break;
        }
      }
    }

    // Update projectiles
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const pr = this.projectiles[i];
      pr.life -= dt;
      if (pr.life <= 0) {
        if (pr.type === 'bomb') this.explodeBomb(pr, players, ball, effects, game);
        this.projectiles.splice(i, 1);
        continue;
      }

      if (pr.gravity) pr.vy += pr.gravity * dt;
      pr.x += pr.vx * dt;
      pr.y += pr.vy * dt;
      pr.rot += (pr.rotSpeed || 0) * dt;

      // Floor bounce for bomb
      if (pr.type === 'bomb' && pr.y + 22 >= COURT.floorY) {
        pr.y = COURT.floorY - 22;
        pr.vy = -Math.abs(pr.vy) * 0.55;
        pr.vx *= 0.8;
      }

      // Trail particles
      if (pr.trailColor && Math.random() < 0.7) {
        effects.spawnTrail(pr.x, pr.y, pr.trailColor, pr.trailSize || 9);
      }

      // Out of bounds
      if (pr.x < COURT.leftWall - 40 || pr.x > COURT.rightWall + 40) {
        this.projectiles.splice(i, 1);
        continue;
      }

      // Tornado also lifts the loose ball
      if (pr.type === 'tornado' && !ball.owner && Math.hypot(ball.x - pr.x, ball.y - pr.y) < 80) {
        ball.vy = -620;
        ball.vx += pr.vx * 0.25 * dt * 10;
      }

      // Check hit against opponent
      const target = players[1 - pr.owner.slot];
      if (Math.hypot(target.x - pr.x, target.y - 78 - pr.y) < (pr.hitRadius || 54)) {
        if (pr.type === 'bomb') {
          this.explodeBomb(pr, players, ball, effects, game);
          this.projectiles.splice(i, 1);
        } else if (pr.type === 'tornado') {
          if (pr.hitCooldown <= 0) {
            pr.hitCooldown = 0.45;
            this.applyHit(target, pr.owner, ball, effects, {
              vx: Math.sign(pr.vx) * 260,
              vy: -880,
              stun: 0.45,
              dropBall: true,
              label: '🌪️ 卷飞!',
              color: '#60a5fa',
            });
          }
        } else if (pr.type === 'water') {
          this.applyHit(target, pr.owner, ball, effects, {
            vx: Math.sign(pr.vx) * 420,
            vy: -180,
            stun: 0.22,
            dropBall: false,
            interruptCharge: true,
            label: '💦 击退!',
            color: '#38bdf8',
          });
          this.projectiles.splice(i, 1);
        } else if (pr.type === 'ice_cube') {
          if (!this.consumeShield(target, effects)) {
            target.freezeTimer = 1.65;
            target.isCharging = false;
            target.vx = 0;
            target.setExpression(EXPR.SURPRISED, 4, 1.6);
            this.dropBallIfOwned(target, ball, Math.sign(pr.vx));
            sfx.block();
            effects.spawnBurst(target.x, target.y - 70, '#22d3ee', 22, 300, 6);
            effects.spawnPixelFx('ice', target.x, target.y - 80, 1.7, 2.2);
            effects.spawnText(target.x, target.y - 210, '🧊 冰冻!', '#22d3ee', 1.15);
          }
          this.projectiles.splice(i, 1);
        } else if (pr.type === 'fire_shot') {
          this.applyHit(target, pr.owner, ball, effects, {
            vx: Math.sign(pr.vx) * 680,
            vy: -420,
            stun: 0.65,
            dropBall: true,
            label: '☄️ 命中!',
            color: '#f97316',
          });
          effects.shake(10, 0.2);
          effects.spawnPixelFx('explosion', target.x, target.y - 80, 1.2, 1.4);
          this.projectiles.splice(i, 1);
        }
      }

      if (pr.hitCooldown > 0) pr.hitCooldown -= dt;
    }

    // Update deployables (banana, spring, trampoline)
    for (let i = this.deployables.length - 1; i >= 0; i--) {
      const dep = this.deployables[i];
      dep.age += dt;
      dep.life -= dt;
      if (dep.bounceAnim > 0) dep.bounceAnim = Math.max(0, dep.bounceAnim - dt * 4);
      if (dep.life <= 0) {
        this.deployables.splice(i, 1);
        continue;
      }

      for (const p of players) {
        // Banana doesn't trip owner for first 1.1s
        if (dep.type === 'banana' && p === dep.owner && dep.age < 1.1) continue;

        const dx = Math.abs(p.x - dep.x);
        const dy = Math.abs(p.y - COURT.floorY);

        if (dep.type === 'banana' && dx < 42 && dy < 24) {
          this.applyHit(p, dep.owner, ball, effects, {
            vx: (p.vx >= 0 ? 1 : -1) * 460,
            vy: -520,
            stun: 0.85,
            dropBall: true,
            tinyHead: true,
            label: '🍌 滑倒变小头!',
            color: '#facc15',
          });
          this.deployables.splice(i, 1);
          break;
        }

        if ((dep.type === 'spring' || dep.type === 'trampoline') && dx < dep.radius && p.y >= COURT.floorY - 28 && p.vy >= -40) {
          p.vy = dep.type === 'spring' ? -1180 : -1060;
          p.onGround = false;
          p.jumpsLeft = 2;
          p.headVelY -= 260;
          dep.bounceAnim = 1;
          sfx.jump();
          effects.spawnBurst(dep.x, COURT.floorY - 12, dep.type === 'spring' ? '#ef4444' : '#38bdf8', 12, 240, 5);
          effects.spawnText(p.x, p.y - 190, dep.type === 'spring' ? '⬆️ 超级弹射!' : '🔵 蹦床起飞!', '#fde047', 0.9);
        }
      }
    }
  }

  spawnRandomPickup() {
    const def = ITEM_DEFS[Math.floor(Math.random() * ITEM_DEFS.length)];
    const x = 310 + Math.random() * 660;
    const baseY = Math.random() < 0.5 ? COURT.floorY - 58 : COURT.floorY - 195;
    this.pickups.push({
      def,
      x,
      baseY,
      age: 0,
      life: 14,
    });
  }

  collectPickup(player, opponent, def, ball, effects) {
    sfx.countdownTick();
    effects.spawnBurst(player.x, player.y - 80, def.color, 16, 260, 5);
    effects.spawnPixelFx('pickup', player.x, player.y - 90, 1.8, 1.3);

    if (def.instant) {
      this.activateInstant(player, opponent, def, effects);
    } else {
      player.heldItem = def;
      effects.spawnText(player.x, player.y - 220, `获得 ${def.name}!`, def.color, 0.95);
    }
  }

  activateInstant(player, opponent, def, effects) {
    switch (def.id) {
      case 'fire_ball':
      case 'ice_ball':
      case 'lightning_ball':
      case 'gold_ball':
        player.ballEnchant = def.id;
        effects.spawnText(player.x, player.y - 220, `${def.name} 附魔!`, def.color, 1.05);
        break;
      case 'potion':
        player.addSuper(50);
        player.slowTimer = 0;
        player.freezeTimer = 0;
        player.stunTimer = 0;
        sfx.special();
        effects.spawnText(player.x, player.y - 220, '🧪 怒气 +50%!', '#4ade80', 1.05);
        break;
      case 'shield':
        player.shieldTimer = 8.0;
        sfx.special();
        effects.spawnText(player.x, player.y - 220, '🛡️ 护盾开启!', '#60a5fa', 1.05);
        break;
      case 'wings':
        player.wingsTimer = 7.0;
        sfx.special();
        effects.spawnText(player.x, player.y - 220, '👟 飞翼加速!', '#fb7185', 1.05);
        break;
      case 'hourglass':
        if (!this.consumeShield(opponent, effects)) {
          opponent.slowTimer = Math.max(opponent.slowTimer, 4.5);
          opponent.setExpression(EXPR.NERVOUS, 3, 2.0);
          sfx.special();
          effects.spawnText(opponent.x, opponent.y - 220, '⏳ 龟速减速!', '#facc15', 1.1);
        }
        break;
    }
  }

  useHeldItem(player, opponent, ball, effects, game) {
    const def = player.heldItem;
    if (!def) return false;
    player.heldItem = null;

    const dir = opponent.x >= player.x ? 1 : -1;
    player.facing = dir;

    switch (def.id) {
      case 'magnet': {
        sfx.special();
        ball.owner = player;
        ball.isShot = false;
        ball.pickupLock = 0;
        effects.spawnBurst(player.x, player.y - 80, '#ef4444', 20, 320, 6);
        effects.spawnText(player.x, player.y - 220, '🧲 隔空吸球!', '#f87171', 1.1);
        break;
      }
      case 'tornado': {
        sfx.dash();
        this.projectiles.push({
          type: 'tornado',
          idx: def.idx,
          owner: player,
          x: player.x + dir * 56,
          y: COURT.floorY - 64,
          vx: dir * 420,
          vy: 0,
          size: 110,
          hitRadius: 68,
          hitCooldown: 0,
          life: 2.6,
          rot: 0,
          trailColor: '#93c5fd',
        });
        effects.spawnText(player.x, player.y - 220, '🌪️ 龙卷风!', '#60a5fa', 1.05);
        break;
      }
      case 'rocket': {
        sfx.special();
        if (ball.owner === player && !game?.hoopStates?.[player.attackHoop.side]?.broken) {
          game?.triggerCutin(player, '🚀 火箭飞扣 !!', '#f97316');
          player.startDunk(true, effects);
          effects.spawnText(player.x, player.y - 225, '🚀 火箭飞扣!', '#fb923c', 1.2);
        } else {
          player.dashTimer = 0.34;
          player.vx = dir * 1280;
          player.vy = -220;
          player.onGround = false;
          effects.spawnBurst(player.x, player.y - 60, '#f97316', 24, 380, 7);
          effects.spawnText(player.x, player.y - 220, '🚀 火箭突进!', '#fb923c', 1.1);
          if (Math.abs(opponent.x - player.x) < 220) {
            this.applyHit(opponent, player, ball, effects, {
              vx: dir * 640,
              vy: -420,
              stun: 0.6,
              dropBall: true,
              label: '🚀 撞飞!',
              color: '#fb923c',
            });
          }
        }
        break;
      }
      case 'boxing_glove':
      case 'hammer':
      case 'mace': {
        player.weaponSwing = {
          id: def.id,
          idx: def.idx,
          timer: 0.34,
          duration: 0.34,
        };
        sfx.block();
        const reach = def.id === 'mace' ? 165 : 130;
        const dist = Math.hypot(opponent.x - player.x, opponent.y - player.y);
        if (dist <= reach) {
          const knockX = def.id === 'mace' ? 840 : def.id === 'boxing_glove' ? 760 : 420;
          const knockY = def.id === 'hammer' ? -240 : -460;
          const stun = def.id === 'hammer' ? 1.35 : 0.72;
          const label =
            def.id === 'boxing_glove'
              ? '🥊 KO 重拳!'
              : def.id === 'hammer'
              ? '🔨 砸晕!'
              : '⚔️ 流星重击!';
          this.applyHit(opponent, player, ball, effects, {
            vx: dir * knockX,
            vy: knockY,
            stun,
            dropBall: true,
            tinyHead: def.id === 'hammer',
            label,
            color: def.color,
          });
          effects.shake(13, 0.25);
          effects.freeze(0.07);
          effects.spawnPixelFx('pow', opponent.x, opponent.y - 90, 1.5, 1.2);
        }
        break;
      }
      case 'water_gun': {
        sfx.dash();
        for (let k = 0; k < 3; k++) {
          this.projectiles.push({
            type: 'water',
            idx: def.idx,
            owner: player,
            x: player.x + dir * (48 + k * 28),
            y: player.y - 84 + (k - 1) * 10,
            vx: dir * (780 + k * 60),
            vy: 0,
            size: 38,
            hitRadius: 42,
            life: 1.2,
            rot: 0,
            trailColor: '#38bdf8',
            trailSize: 7,
            isWaterDrop: true,
          });
        }
        effects.spawnText(player.x, player.y - 220, '🔫 高压水枪!', '#38bdf8', 1.0);
        break;
      }
      case 'banana': {
        sfx.bounce(0.7);
        this.deployables.push({
          type: 'banana',
          idx: def.idx,
          owner: player,
          x: player.x - dir * 24,
          radius: 42,
          size: 58,
          age: 0,
          life: 18,
          bounceAnim: 0,
        });
        effects.spawnText(player.x, player.y - 210, '🍌 放下香蕉皮!', '#facc15', 0.95);
        break;
      }
      case 'bomb': {
        sfx.shoot(false);
        this.projectiles.push({
          type: 'bomb',
          idx: def.idx,
          owner: player,
          x: player.x + dir * 34,
          y: player.y - 115,
          vx: dir * 520,
          vy: -480,
          gravity: 1350,
          size: 56,
          hitRadius: 44,
          life: 1.55,
          rot: 0,
          rotSpeed: dir * 7,
          trailColor: '#fb923c',
          trailSize: 6,
        });
        break;
      }
      case 'spring':
      case 'trampoline': {
        sfx.bounce(0.9);
        this.deployables.push({
          type: def.id,
          idx: def.idx,
          owner: player,
          x: player.x + dir * 48,
          radius: def.id === 'trampoline' ? 68 : 48,
          size: def.id === 'trampoline' ? 96 : 68,
          age: 0,
          life: def.id === 'trampoline' ? 16 : 14,
          bounceAnim: 0,
        });
        effects.spawnText(
          player.x,
          player.y - 215,
          def.id === 'spring' ? '🟥 放置弹簧板!' : '🔵 放置蹦床!',
          def.color,
          0.95
        );
        break;
      }
      case 'ice_cube': {
        sfx.shoot(false);
        this.projectiles.push({
          type: 'ice_cube',
          idx: def.idx,
          owner: player,
          x: player.x + dir * 44,
          y: player.y - 90,
          vx: dir * 760,
          vy: -40,
          size: 56,
          hitRadius: 48,
          life: 1.4,
          rot: 0,
          rotSpeed: dir * 5,
          trailColor: '#22d3ee',
        });
        break;
      }
      case 'fire_shot': {
        sfx.special();
        this.projectiles.push({
          type: 'fire_shot',
          idx: def.idx,
          owner: player,
          x: player.x + dir * 44,
          y: player.y - 90,
          vx: dir * 880,
          vy: 0,
          size: 62,
          hitRadius: 50,
          life: 1.4,
          rot: 0,
          trailColor: '#ff5722',
          trailSize: 12,
        });
        break;
      }
    }
    return true;
  }

  explodeBomb(pr, players, ball, effects, game) {
    sfx.dunk();
    effects.shake(16, 0.32);
    effects.flash('#fb923c', 0.32);
    effects.spawnBurst(pr.x, pr.y, '#ff5722', 36, 520, 9);
    effects.spawnBurst(pr.x, pr.y, '#fde047', 22, 360, 7);
    effects.spawnPixelFx('explosion', pr.x, pr.y - 30, 1.65, 1.35);
    effects.spawnText(pr.x, pr.y - 50, '💥 BOOM!', '#fde047', 1.35);

    // Blast can damage nearby hoops!
    if (game) {
      for (const side of ['left', 'right']) {
        const hoop = HOOPS[side];
        if (Math.hypot(hoop.rimX - pr.x, hoop.rimY - pr.y) < 230) {
          game.damageHoop(side, pr.owner, 1);
        }
      }
    }

    for (const p of players) {
      const dist = Math.hypot(p.x - pr.x, p.y - 70 - pr.y);
      if (dist < 190) {
        const pushDir = p.x >= pr.x ? 1 : -1;
        this.applyHit(p, pr.owner, ball, effects, {
          vx: pushDir * 720,
          vy: -560,
          stun: 0.85,
          dropBall: true,
          label: '',
          color: '#ff5722',
        });
      }
    }
    if (!ball.owner && Math.hypot(ball.x - pr.x, ball.y - pr.y) < 210) {
      ball.vx = (ball.x >= pr.x ? 1 : -1) * 560;
      ball.vy = -680;
    }
  }

  consumeShield(target, effects) {
    if (target.shieldTimer > 0) {
      target.shieldTimer = 0;
      sfx.rimHit();
      effects.spawnBurst(target.x, target.y - 80, '#60a5fa', 18, 280, 6);
      effects.spawnText(target.x, target.y - 220, '🛡️ 护盾抵挡!', '#60a5fa', 1.05);
      return true;
    }
    return false;
  }

  dropBallIfOwned(target, ball, dir) {
    if (ball.owner === target) {
      ball.launch(target.x, target.y - 95, dir * 260, -420, target, {
        isShot: false,
        pickupLock: 0.35,
      });
    }
  }

  applyHit(target, attacker, ball, effects, opts) {
    if (this.consumeShield(target, effects)) return;
    target.vx = opts.vx;
    target.vy = opts.vy;
    target.onGround = false;
    if (opts.stun) target.stunTimer = Math.max(target.stunTimer, opts.stun);
    if (opts.interruptCharge || opts.dropBall) target.isCharging = false;
    if (opts.dropBall) this.dropBallIfOwned(target, ball, Math.sign(opts.vx || 1));
    if (opts.tinyHead) {
      target.tinyHeadTimer = 5.0;
      sfx.squeak();
    }
    target.setExpression(EXPR.ANGRY, 4, 1.4);
    effects.spawnBurst(target.x, target.y - 80, opts.color, 18, 320, 6);
    if (opts.label) {
      effects.spawnText(target.x, target.y - 215, opts.label, opts.color, 1.1);
    }
  }

  draw(ctx) {
    if (!this.enabled) return;

    // 1. Deployables on floor
    for (const dep of this.deployables) {
      ctx.save();
      const scaleY = 1 + dep.bounceAnim * 0.35;
      const scaleX = 1 - dep.bounceAnim * 0.15;
      ctx.translate(dep.x, COURT.floorY);
      ctx.scale(scaleX, scaleY);
      drawItemIcon(ctx, this.sheet, dep.idx, 0, -dep.size * 0.42, dep.size);
      ctx.restore();
    }

    // 2. Floating Pickups
    for (const pk of this.pickups) {
      const y = pk.baseY + Math.sin(pk.age * 4) * 10;
      const pulse = 1 + Math.sin(pk.age * 7) * 0.08;
      ctx.save();
      // Glowing aura ring
      const glow = ctx.createRadialGradient(pk.x, y, 8, pk.x, y, 48);
      glow.addColorStop(0, pk.def.color);
      glow.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.globalAlpha = 0.55;
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(pk.x, y, 48, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 1;

      // White ring
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.8)';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(pk.x, y, 34 * pulse, 0, Math.PI * 2);
      ctx.stroke();

      drawItemIcon(ctx, this.sheet, pk.def.idx, pk.x, y, 64 * pulse);

      // Name pill below pickup
      ctx.font = '800 14px "PingFang SC", sans-serif';
      ctx.textAlign = 'center';
      ctx.lineWidth = 4;
      ctx.strokeStyle = '#0f172a';
      ctx.strokeText(pk.def.name, pk.x, y + 48);
      ctx.fillStyle = '#fef08a';
      ctx.fillText(pk.def.name, pk.x, y + 48);
      ctx.restore();
    }

    // 3. Projectiles
    for (const pr of this.projectiles) {
      ctx.save();
      ctx.translate(pr.x, pr.y);
      ctx.rotate(pr.rot);
      if (pr.isWaterDrop) {
        ctx.fillStyle = '#38bdf8';
        ctx.strokeStyle = '#e0f2fe';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.ellipse(0, 0, 18, 9, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      } else {
        if (pr.vx < 0 && pr.type === 'fire_shot') ctx.scale(-1, 1);
        drawItemIcon(ctx, this.sheet, pr.idx, 0, 0, pr.size);
      }
      ctx.restore();
    }
  }
}
