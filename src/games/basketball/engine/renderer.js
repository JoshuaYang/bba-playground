import { COURT, EXPR, GAME_H, GAME_W, HEAD_SHEET, HOOPS, SPECIAL_LABELS } from './config.js';
import { drawItemIcon, ITEM_BY_ID } from './items.js';

export class Renderer {
  constructor() {
    this.clouds = [
      { x: 180, y: 120, r: 46, spd: 8 },
      { x: 580, y: 92, r: 62, spd: 5 },
      { x: 980, y: 136, r: 50, spd: 7 },
    ];
  }

  update(dt, hoopStates) {
    for (const c of this.clouds) {
      c.x += c.spd * dt;
      if (c.x > GAME_W + 140) c.x = -140;
    }

    // Spring physics for hoop rim bend & net sway
    for (const side of ['left', 'right']) {
      const st = hoopStates[side];
      st.bendVel += (-st.bendY * 220 - st.bendVel * 14) * dt;
      st.bendY += st.bendVel * dt;
      st.netSway *= Math.pow(0.86, dt * 60);
    }
  }

  drawScene(ctx, game) {
    const scaleX = ctx.canvas.width / GAME_W;
    const scaleY = ctx.canvas.height / GAME_H;
    ctx.setTransform(scaleX, 0, 0, scaleY, 0, 0);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';

    const shake = game.effects.getShakeOffset();
    ctx.save();
    ctx.translate(shake.x, shake.y);

    this.drawBackground(ctx, game);
    this.drawCourtFloor(ctx);
    this.drawHoopBack(ctx, HOOPS.left, game.hoopStates.left);
    this.drawHoopBack(ctx, HOOPS.right, game.hoopStates.right);

    // Draw items (pads, traps, pickups, projectiles)
    game.items.draw(ctx);

    // Draw effects behind characters (afterimages)
    game.effects.draw(ctx);

    // Draw players
    const isUrgent = game.timeLeft <= 10 || game.isOvertime;
    const itemSheet = game.items.sheet;
    for (const p of game.players) {
      p.draw(ctx, isUrgent, game.ball.owner === p, itemSheet);
    }

    // Draw basketball
    this.drawBall(ctx, game.ball);

    // Draw rim front & net over ball so ball looks like it passes through net
    this.drawHoopFront(ctx, HOOPS.left, game.hoopStates.left);
    this.drawHoopFront(ctx, HOOPS.right, game.hoopStates.right);

    // Screen flash on dunk / special
    if (game.effects.flashAlpha > 0) {
      ctx.fillStyle = game.effects.flashColor;
      ctx.globalAlpha = game.effects.flashAlpha;
      ctx.fillRect(-20, -20, GAME_W + 40, GAME_H + 40);
      ctx.globalAlpha = 1;
    }

    ctx.restore();

    // Top HUD (not affected by camera shake)
    this.drawHUD(ctx, game);

    // Manga Cut-in overlay on Super / Rocket Dunk
    if (game.cutin) {
      this.drawCutin(ctx, game.cutin);
    }

    // Round banner (TIP OFF / OVERTIME / SCORED)
    if (game.bannerTimer > 0 && game.bannerText) {
      this.drawBanner(ctx, game.bannerText, game.bannerColor, game.bannerTimer);
    }
  }

  drawBackground(ctx, game) {
    // Sunset streetball sky (switches to Neon Club Spotlight during Fever Time!)
    const isFever = game?.isFeverTime;
    const sky = ctx.createLinearGradient(0, 0, 0, COURT.floorY);
    if (isFever) {
      sky.addColorStop(0, '#09051a');
      sky.addColorStop(0.45, '#3b0764');
      sky.addColorStop(0.8, '#9d174d');
      sky.addColorStop(1, '#f43f5e');
    } else {
      sky.addColorStop(0, '#172554');
      sky.addColorStop(0.42, '#4c1d95');
      sky.addColorStop(0.75, '#db2777');
      sky.addColorStop(1, '#fb923c');
    }
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, GAME_W, COURT.floorY);

    // Sweeping neon spotlights during Fever Time
    if (isFever) {
      const t = performance.now() * 0.0025;
      ctx.save();
      [
        { bx: 240, ang: Math.sin(t * 1.3) * 0.45, color: 'rgba(56, 189, 248, 0.18)' },
        { bx: 640, ang: Math.cos(t * 1.1) * 0.5, color: 'rgba(244, 114, 182, 0.18)' },
        { bx: 1040, ang: -Math.sin(t * 1.4) * 0.45, color: 'rgba(250, 204, 21, 0.18)' },
      ].forEach((beam) => {
        ctx.save();
        ctx.translate(beam.bx, COURT.floorY);
        ctx.rotate(beam.ang);
        ctx.fillStyle = beam.color;
        ctx.beginPath();
        ctx.moveTo(-26, 0);
        ctx.lineTo(-140, -680);
        ctx.lineTo(140, -680);
        ctx.lineTo(26, 0);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      });
      ctx.restore();
    }

    // Sunset sun glow
    const sunGrad = ctx.createRadialGradient(640, 390, 20, 640, 390, 220);
    sunGrad.addColorStop(0, 'rgba(254, 240, 138, 0.95)');
    sunGrad.addColorStop(0.35, 'rgba(251, 146, 60, 0.55)');
    sunGrad.addColorStop(1, 'rgba(251, 146, 60, 0)');
    ctx.fillStyle = sunGrad;
    ctx.beginPath();
    ctx.arc(640, 390, 220, 0, Math.PI * 2);
    ctx.fill();

    // Drifting clouds
    ctx.fillStyle = 'rgba(255, 255, 255, 0.14)';
    for (const c of this.clouds) {
      ctx.beginPath();
      ctx.arc(c.x, c.y, c.r, 0, Math.PI * 2);
      ctx.arc(c.x + c.r * 0.8, c.y + 6, c.r * 0.72, 0, Math.PI * 2);
      ctx.arc(c.x - c.r * 0.75, c.y + 8, c.r * 0.68, 0, Math.PI * 2);
      ctx.fill();
    }

    // Distant campus / city skyline silhouette
    ctx.fillStyle = 'rgba(23, 19, 48, 0.65)';
    const buildings = [
      [0, 380, 110, 180],
      [100, 330, 120, 230],
      [210, 410, 95, 150],
      [300, 355, 140, 205],
      [430, 420, 110, 140],
      [740, 415, 115, 145],
      [850, 345, 135, 215],
      [980, 395, 100, 165],
      [1070, 325, 125, 235],
      [1185, 375, 110, 185],
    ];
    for (const [bx, by, bw, bh] of buildings) {
      ctx.fillRect(bx, by, bw, bh);
    }

    // Bleachers & fence behind court
    ctx.fillStyle = '#1e1b4b';
    ctx.fillRect(0, 500, GAME_W, COURT.floorY - 500);

    // Chain-link fence pattern
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.12)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    for (let x = 0; x < GAME_W; x += 28) {
      ctx.moveTo(x, 455);
      ctx.lineTo(x + 48, 520);
      ctx.moveTo(x + 48, 455);
      ctx.lineTo(x, 520);
    }
    ctx.stroke();

    // Fence top bar
    ctx.fillStyle = '#334155';
    ctx.fillRect(0, 450, GAME_W, 8);

    // Court banner wall
    const wallGrad = ctx.createLinearGradient(0, 520, 0, COURT.floorY);
    wallGrad.addColorStop(0, '#0f172a');
    wallGrad.addColorStop(1, '#1e293b');
    ctx.fillStyle = wallGrad;
    ctx.fillRect(0, 520, GAME_W, COURT.floorY - 520);

    // Stylized CRAZY BALL graffiti watermark on back wall
    ctx.save();
    ctx.font = '900 44px "Impact", "Arial Black", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(255, 255, 255, 0.08)';
    ctx.fillText('CRAZY BALL  •  CAMPUS STREETBALL', GAME_W / 2, 578);
    ctx.restore();
  }

  drawCourtFloor(ctx) {
    // Hardwood / outdoor court floor
    const floorGrad = ctx.createLinearGradient(0, COURT.floorY, 0, GAME_H);
    floorGrad.addColorStop(0, '#d97706');
    floorGrad.addColorStop(0.22, '#b45309');
    floorGrad.addColorStop(1, '#78350f');
    ctx.fillStyle = floorGrad;
    ctx.fillRect(0, COURT.floorY, GAME_W, GAME_H - COURT.floorY);

    // Top floor highlight edge
    ctx.fillStyle = '#fde68a';
    ctx.fillRect(0, COURT.floorY, GAME_W, 4);

    // Paint keys (left & right)
    ctx.fillStyle = 'rgba(30, 58, 138, 0.45)';
    ctx.fillRect(COURT.leftWall, COURT.floorY + 4, 210, GAME_H - COURT.floorY - 4);
    ctx.fillRect(COURT.rightWall - 210, COURT.floorY + 4, 210, GAME_H - COURT.floorY - 4);

    // Center court line & circle
    ctx.fillStyle = 'rgba(255, 255, 255, 0.75)';
    ctx.fillRect(COURT.centerX - 3, COURT.floorY + 4, 6, GAME_H - COURT.floorY - 4);

    // 3-Point markers on floor
    const left3X = HOOPS.left.rimX + COURT.threePtDist;
    const right3X = HOOPS.right.rimX - COURT.threePtDist;
    [left3X, right3X].forEach((x) => {
      ctx.fillStyle = '#fef08a';
      ctx.fillRect(x - 3, COURT.floorY + 4, 6, 44);
      ctx.font = '900 15px "Impact", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = '#fef08a';
      ctx.fillText('3PT', x, COURT.floorY + 66);
    });
  }

  drawHoopBack(ctx, hoop, state) {
    const isLeft = hoop.side === 'left';
    const bendY = state.bendY;

    // Steel support pole
    ctx.fillStyle = '#334155';
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 3;
    ctx.fillRect(hoop.postX - 10, 290, 20, COURT.floorY - 290);
    ctx.strokeRect(hoop.postX - 10, 290, 20, COURT.floorY - 290);

    // Horizontal arm connecting pole to backboard
    const armX = isLeft ? hoop.postX : hoop.boardX;
    const armW = Math.abs(hoop.boardX - hoop.postX);
    ctx.fillStyle = '#475569';
    ctx.fillRect(armX, 292, armW, 14);
    ctx.strokeRect(armX, 292, armW, 14);

    // Backboard
    ctx.fillStyle = 'rgba(241, 245, 249, 0.92)';
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 4;
    ctx.fillRect(hoop.boardX - 6, hoop.boardTop, 12, hoop.boardBottom - hoop.boardTop);
    ctx.strokeRect(hoop.boardX - 6, hoop.boardTop, 12, hoop.boardBottom - hoop.boardTop);

    // Red shooter's square stripe on backboard
    ctx.fillStyle = '#ef4444';
    ctx.fillRect(hoop.boardX - 4, hoop.rimY - 36, 8, 34);

    // Rim connector bracket
    const brX = isLeft ? hoop.boardX + 6 : hoop.rimX + hoop.rimRadius;
    const brW = Math.abs((isLeft ? hoop.rimX - hoop.rimRadius : hoop.boardX - 6) - brX);
    ctx.fillStyle = '#ea580c';
    ctx.fillRect(brX, hoop.rimY - 4 + bendY * 0.5, brW, 8);
  }

  drawHoopFront(ctx, hoop, state) {
    // Draw fallen rim bouncing on the floor if broken!
    if (state.broken) {
      if (state.fallenRim) {
        const fr = state.fallenRim;
        ctx.save();
        ctx.translate(fr.x, fr.y);
        ctx.rotate(fr.rot);
        ctx.strokeStyle = '#9a3412';
        ctx.lineWidth = 10;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(-hoop.rimRadius, 0);
        ctx.lineTo(hoop.rimRadius, 0);
        ctx.stroke();
        ctx.strokeStyle = '#f97316';
        ctx.lineWidth = 6;
        ctx.beginPath();
        ctx.moveTo(-hoop.rimRadius, 0);
        ctx.lineTo(hoop.rimRadius, 0);
        ctx.stroke();
        ctx.restore();
      }

      // Repair countdown badge at broken backboard
      ctx.save();
      ctx.font = '900 18px "PingFang SC", sans-serif';
      ctx.textAlign = 'center';
      ctx.lineWidth = 4;
      ctx.strokeStyle = '#0f172a';
      const txt = `🔧 ${Math.ceil(state.repairTimer)}s`;
      ctx.strokeText(txt, hoop.rimX, hoop.rimY);
      ctx.fillStyle = '#fde047';
      ctx.fillText(txt, hoop.rimX, hoop.rimY);
      ctx.restore();
      return;
    }

    const rimY = hoop.rimY + state.bendY;
    const leftX = hoop.rimX - hoop.rimRadius;
    const rightX = hoop.rimX + hoop.rimRadius;
    const sway = state.netSway;
    const tiltDir = hoop.side === 'left' ? 1 : -1;
    const dmgTilt = state.hp === 2 ? 0.13 * tiltDir : state.hp === 1 ? 0.28 * tiltDir : 0;

    ctx.save();
    if (dmgTilt !== 0) {
      const pivotX = hoop.side === 'left' ? leftX : rightX;
      ctx.translate(pivotX, rimY);
      ctx.rotate(dmgTilt);
      ctx.translate(-pivotX, -rimY);
    }

    // Net strings
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.88)';
    ctx.lineWidth = 2.5;
    const netBottomY = rimY + 52;
    const topPts = 6;
    for (let i = 0; i <= topPts; i++) {
      const t = i / topPts;
      const xTop = leftX + t * (rightX - leftX);
      const xBot = leftX + 10 + t * (rightX - leftX - 20) + sway;
      ctx.beginPath();
      ctx.moveTo(xTop, rimY + 3);
      ctx.quadraticCurveTo((xTop + xBot) / 2 + sway * 0.35, rimY + 26, xBot, netBottomY);
      ctx.stroke();
    }
    // Cross net weave
    for (let row = 1; row <= 3; row++) {
      const f = row / 4;
      const y = rimY + f * 52;
      const inset = f * 10;
      ctx.beginPath();
      ctx.moveTo(leftX + inset + sway * f, y);
      ctx.lineTo(rightX - inset + sway * f, y);
      ctx.stroke();
    }

    // Bright orange rim bar
    ctx.strokeStyle = '#9a3412';
    ctx.lineWidth = 10;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(leftX, rimY);
    ctx.lineTo(rightX, rimY);
    ctx.stroke();

    ctx.strokeStyle = '#f97316';
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.moveTo(leftX, rimY);
    ctx.lineTo(rightX, rimY);
    ctx.stroke();
    ctx.restore();

    // Show hoop durability pips when damaged
    if (state.hp < 3) {
      for (let i = 0; i < 3; i++) {
        ctx.fillStyle = i < state.hp ? '#fb923c' : 'rgba(15, 23, 42, 0.7)';
        ctx.fillRect(hoop.rimX - 20 + i * 15, hoop.boardTop - 16, 11, 7);
      }
    }
  }

  drawBall(ctx, ball) {
    ctx.save();
    ctx.translate(ball.x, ball.y);

    // Enchanted ball outer glow (Fire / Ice / Lightning / Gold)
    const activeEnchant = ball.enchant || (ball.owner ? ball.owner.ballEnchant : null);
    if (ball.isFireball || activeEnchant) {
      const glowColors = {
        fire_ball: ['rgba(255,237,74,0.9)', 'rgba(255,87,34,0.65)'],
        ice_ball: ['rgba(186,230,253,0.95)', 'rgba(56,189,248,0.6)'],
        lightning_ball: ['rgba(233,213,255,0.95)', 'rgba(168,85,247,0.65)'],
        gold_ball: ['rgba(254,240,138,0.95)', 'rgba(234,179,8,0.7)'],
      };
      const [c0, c1] = glowColors[activeEnchant] || glowColors.fire_ball;
      const glow = ctx.createRadialGradient(0, 0, ball.radius * 0.5, 0, 0, ball.radius * 2.1);
      glow.addColorStop(0, c0);
      glow.addColorStop(0.5, c1);
      glow.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(0, 0, ball.radius * 2.1, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.rotate(ball.rotation);

    // Basketball body
    const isGold = activeEnchant === 'gold_ball';
    const grad = ctx.createRadialGradient(-6, -6, 4, 0, 0, ball.radius);
    grad.addColorStop(0, isGold ? '#fef08a' : ball.isFireball ? '#fde047' : '#fb923c');
    grad.addColorStop(0.7, isGold ? '#eab308' : ball.isFireball ? '#ef4444' : '#ea580c');
    grad.addColorStop(1, isGold ? '#854d0e' : '#9a3412');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(0, 0, ball.radius, 0, Math.PI * 2);
    ctx.fill();

    // Seams
    ctx.strokeStyle = '#1c1917';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.arc(0, 0, ball.radius, 0, Math.PI * 2);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(-ball.radius, 0);
    ctx.lineTo(ball.radius, 0);
    ctx.moveTo(0, -ball.radius);
    ctx.lineTo(0, ball.radius);
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(-ball.radius * 0.65, 0, ball.radius * 0.72, -0.95, 0.95);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(ball.radius * 0.65, 0, ball.radius * 0.72, Math.PI - 0.95, Math.PI + 0.95);
    ctx.stroke();

    ctx.restore();
  }

  drawHUD(ctx, game) {
    const [p1, p2] = game.players;

    // Top scoreboard backdrop
    ctx.save();
    ctx.fillStyle = 'rgba(15, 23, 42, 0.88)';
    this.roundRect(ctx, 140, 12, 1000, 88, 18);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.2)';
    ctx.lineWidth = 2.5;
    ctx.stroke();

    // Center clock box
    const isUrgent = game.timeLeft <= 10 || game.isOvertime;
    ctx.fillStyle = isUrgent ? '#dc2626' : '#1e293b';
    this.roundRect(ctx, 560, 22, 160, 68, 14);
    ctx.fill();

    ctx.font = '900 38px "Impact", "Arial Black", monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#ffffff';
    if (game.isOvertime) {
      ctx.fillText('绝杀!', 640, 56);
    } else {
      const secs = Math.ceil(Math.max(0, game.timeLeft));
      const mm = Math.floor(secs / 60);
      const ss = String(secs % 60).padStart(2, '0');
      ctx.fillText(`${mm}:${ss}`, 640, 56);
    }

    // Fever Time ×2 glowing badge under clock
    if (game.isFeverTime && !game.isOvertime) {
      ctx.fillStyle = '#ec4899';
      this.roundRect(ctx, 578, 92, 124, 24, 12);
      ctx.fill();
      ctx.font = '900 13px "Impact", "PingFang SC", sans-serif';
      ctx.fillStyle = '#ffffff';
      ctx.fillText('🔥 FEVER ×2', 640, 105);
    }

    // P1 Left side
    this.drawPlayerHUD(ctx, p1, true, game);
    // P2 Right side
    this.drawPlayerHUD(ctx, p2, false, game);

    ctx.restore();
  }

  drawPlayerHUD(ctx, p, isLeft, game) {
    const sp = SPECIAL_LABELS[p.char.special] || { name: '必杀', color: '#facc15', icon: '⚡' };
    const ready = p.superMeter >= 100;

    // Score
    ctx.font = '900 54px "Impact", "Arial Black", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = isLeft ? '#60a5fa' : '#f87171';
    ctx.fillText(String(p.score), isLeft ? 500 : 780, 56);

    // Name + jersey number
    ctx.font = '900 24px "PingFang SC", "Microsoft YaHei", sans-serif';
    ctx.textAlign = isLeft ? 'left' : 'right';
    ctx.fillStyle = '#f8fafc';
    const title = `#${p.char.number} ${p.char.name}${p.streak >= 2 ? ' 🔥' : ''}`;
    ctx.fillText(title, isLeft ? 168 : 1112, 36);

    // Super bar
    const barX = isLeft ? 168 : 842;
    const barY = 58;
    const barW = 270;
    const barH = 24;
    ctx.fillStyle = '#0f172a';
    this.roundRect(ctx, barX, barY, barW, barH, 12);
    ctx.fill();

    const fillW = (barW * p.superMeter) / 100;
    if (fillW > 0) {
      const pulse = ready ? 0.78 + 0.22 * Math.sin(performance.now() * 0.015) : 1;
      ctx.fillStyle = ready ? '#facc15' : sp.color;
      ctx.globalAlpha = pulse;
      const fx = isLeft ? barX : barX + barW - fillW;
      this.roundRect(ctx, fx, barY, Math.max(14, fillW), barH, 12);
      ctx.fill();
      ctx.globalAlpha = 1;
    }

    ctx.font = '800 14px "PingFang SC", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = ready ? '#111827' : '#f8fafc';
    const spText = ready ? `${sp.icon} ${sp.name} [就绪!]` : `${sp.icon} 怒气 ${Math.floor(p.superMeter)}%`;
    ctx.fillText(spText, barX + barW / 2, barY + 13);

    // Held Item / Active Enchant slot beside scoreboard
    if (game.items && game.items.enabled) {
      const slotX = isLeft ? 74 : 1206;
      const slotY = 56;
      const slotSize = 74;
      const displayDef = p.heldItem || (p.ballEnchant ? ITEM_BY_ID[p.ballEnchant] : null);

      ctx.fillStyle = 'rgba(15, 23, 42, 0.88)';
      this.roundRect(ctx, slotX - slotSize / 2, slotY - slotSize / 2, slotSize, slotSize, 16);
      ctx.fill();
      ctx.strokeStyle = displayDef ? displayDef.color : 'rgba(255, 255, 255, 0.2)';
      ctx.lineWidth = displayDef ? 3.5 : 2;
      ctx.stroke();

      if (displayDef && game.items.sheet) {
        drawItemIcon(ctx, game.items.sheet, displayDef.idx, slotX, slotY - 4, 54);
        ctx.font = '800 12px "PingFang SC", sans-serif';
        ctx.textAlign = 'center';
        ctx.fillStyle = '#fef08a';
        const keyHint = p.heldItem ? (isLeft ? '[E] 释放' : game.isTwoPlayer ? '[P/0] 释放' : 'AI道具') : '附魔中';
        ctx.fillText(keyHint, slotX, slotY + 30);
      } else {
        ctx.font = '700 13px "PingFang SC", sans-serif';
        ctx.textAlign = 'center';
        ctx.fillStyle = '#64748b';
        ctx.fillText('道具槽', slotX, slotY + 4);
      }
    }
  }

  drawCutin(ctx, cutin) {
    const progress = 1 - cutin.timer / cutin.duration;
    const slideIn = Math.min(1, progress * 4.5);
    const fadeOut = cutin.timer < 0.1 ? cutin.timer / 0.1 : 1;

    ctx.save();
    ctx.globalAlpha = fadeOut;

    // Dramatic dark dim behind strip
    ctx.fillStyle = 'rgba(5, 7, 20, 0.68)';
    ctx.fillRect(0, 0, GAME_W, GAME_H);

    // Diagonal manga speed-line strip
    ctx.translate(GAME_W / 2, GAME_H * 0.48);
    ctx.rotate(-0.07);

    const stripH = 210;
    const grad = ctx.createLinearGradient(-720, 0, 720, 0);
    grad.addColorStop(0, '#0f172a');
    grad.addColorStop(0.5, cutin.color || '#ef4444');
    grad.addColorStop(1, '#0f172a');
    ctx.fillStyle = grad;
    ctx.fillRect(-760, -stripH / 2, 1520, stripH);

    // Top & bottom bold manga border bars
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(-760, -stripH / 2 - 6, 1520, 8);
    ctx.fillRect(-760, stripH / 2 - 2, 1520, 8);

    // High-speed horizontal manga action lines
    ctx.fillStyle = 'rgba(255, 255, 255, 0.28)';
    const offset = (performance.now() * 1.4) % 240;
    for (let i = -4; i <= 4; i++) {
      const ly = i * 22;
      ctx.fillRect(-700 + ((offset + i * 97) % 300), ly, 360, i % 2 === 0 ? 4 : 2);
      ctx.fillRect(80 + ((offset + i * 71) % 300), ly + 6, 420, 3);
    }

    // Giant roaring student portrait sliding in from side
    const p = cutin.player;
    if (p.headImage && p.headImage.complete) {
      const col = EXPR.ROAR % HEAD_SHEET.cols;
      const row = Math.floor(EXPR.ROAR / HEAD_SHEET.cols);
      const px = -290 - (1 - slideIn) * 320;
      ctx.drawImage(
        p.headImage,
        col * HEAD_SHEET.cellSize,
        row * HEAD_SHEET.cellSize,
        HEAD_SHEET.cellSize,
        HEAD_SHEET.cellSize,
        px - 140,
        -150,
        280,
        280
      );
    }

    // Huge bold manga skill name
    const tx = 140 + (1 - slideIn) * 280;
    ctx.font = '900 72px "Impact", "Arial Black", "PingFang SC", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineWidth = 12;
    ctx.strokeStyle = '#090d1f';
    ctx.strokeText(cutin.title, tx, -10);
    ctx.fillStyle = '#fef08a';
    ctx.fillText(cutin.title, tx, -10);

    ctx.font = '900 28px "PingFang SC", sans-serif';
    ctx.lineWidth = 6;
    const sub = `#${p.char.number} ${p.char.name}`;
    ctx.strokeText(sub, tx, 56);
    ctx.fillStyle = '#ffffff';
    ctx.fillText(sub, tx, 56);

    ctx.restore();
  }

  drawBanner(ctx, text, color, timer) {
    ctx.save();
    const alpha = Math.min(1, timer * 2.5);
    ctx.globalAlpha = alpha;
    ctx.translate(GAME_W / 2, GAME_H * 0.32);
    ctx.font = '900 62px "Impact", "Arial Black", "PingFang SC", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineWidth = 10;
    ctx.strokeStyle = '#0f172a';
    ctx.strokeText(text, 0, 0);
    ctx.fillStyle = color;
    ctx.fillText(text, 0, 0);
    ctx.restore();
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
