export class EffectsManager {
  constructor() {
    this.particles = [];
    this.floatingTexts = [];
    this.afterimages = [];
    this.pixelFx = [];
    this.fxPack = null;
    this.shakeTime = 0;
    this.shakeIntensity = 0;
    this.hitstop = 0;
    this.flashAlpha = 0;
    this.flashColor = '#ffffff';
  }

  setPixelFx(fxPack) {
    this.fxPack = fxPack;
  }

  reset() {
    this.particles = [];
    this.floatingTexts = [];
    this.afterimages = [];
    this.pixelFx = [];
    this.shakeTime = 0;
    this.shakeIntensity = 0;
    this.hitstop = 0;
    this.flashAlpha = 0;
  }

  spawnPixelFx(key, x, y, scale = 1.5, speed = 1.0, palette = null) {
    if (!this.fxPack) return;
    const def = typeof this.fxPack.get === 'function' ? this.fxPack.get(key, palette) : this.fxPack[key];
    if (!def) return;
    this.pixelFx.push({
      def,
      x,
      y,
      scale,
      speed,
      frame: 0,
    });
  }

  shake(intensity = 8, duration = 0.22) {
    this.shakeIntensity = Math.max(this.shakeIntensity, intensity);
    this.shakeTime = Math.max(this.shakeTime, duration);
  }

  freeze(duration = 0.065) {
    this.hitstop = Math.max(this.hitstop, duration);
  }

  flash(color = '#ffffff', alpha = 0.35) {
    this.flashColor = color;
    this.flashAlpha = Math.max(this.flashAlpha, alpha);
  }

  spawnBurst(x, y, color, count = 18, speed = 320, size = 6) {
    for (let i = 0; i < count; i++) {
      const ang = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.4;
      const spd = speed * (0.4 + Math.random() * 0.85);
      this.particles.push({
        x,
        y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd - 60,
        size: size * (0.6 + Math.random() * 0.8),
        color,
        life: 0.35 + Math.random() * 0.35,
        maxLife: 0.7,
        gravity: 650,
      });
    }
  }

  spawnTrail(x, y, color, size = 10) {
    this.particles.push({
      x: x + (Math.random() - 0.5) * 8,
      y: y + (Math.random() - 0.5) * 8,
      vx: (Math.random() - 0.5) * 40,
      vy: -30 - Math.random() * 50,
      size: size * (0.7 + Math.random() * 0.5),
      color,
      life: 0.22 + Math.random() * 0.14,
      maxLife: 0.36,
      gravity: -40,
    });
  }

  spawnText(x, y, text, color = '#ffd166', scale = 1) {
    this.floatingTexts.push({
      x,
      y,
      vy: -95,
      text,
      color,
      scale,
      life: 1.05,
      maxLife: 1.05,
    });
  }

  spawnAfterimage(x, y, facing, color) {
    this.afterimages.push({
      x,
      y,
      facing,
      color,
      life: 0.22,
      maxLife: 0.22,
    });
  }

  update(dt) {
    if (this.shakeTime > 0) {
      this.shakeTime = Math.max(0, this.shakeTime - dt);
      if (this.shakeTime === 0) this.shakeIntensity = 0;
    }
    if (this.flashAlpha > 0) {
      this.flashAlpha = Math.max(0, this.flashAlpha - dt * 1.8);
    }

    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life -= dt;
      if (p.life <= 0) {
        this.particles.splice(i, 1);
        continue;
      }
      p.vy += p.gravity * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
    }

    for (let i = this.floatingTexts.length - 1; i >= 0; i--) {
      const t = this.floatingTexts[i];
      t.life -= dt;
      if (t.life <= 0) {
        this.floatingTexts.splice(i, 1);
        continue;
      }
      t.y += t.vy * dt;
      t.vy *= 0.94;
    }

    for (let i = this.afterimages.length - 1; i >= 0; i--) {
      const a = this.afterimages[i];
      a.life -= dt;
      if (a.life <= 0) {
        this.afterimages.splice(i, 1);
      }
    }

    for (let i = this.pixelFx.length - 1; i >= 0; i--) {
      const fx = this.pixelFx[i];
      fx.frame += dt * fx.def.fps * fx.speed;
      if (fx.frame >= fx.def.count) {
        this.pixelFx.splice(i, 1);
      }
    }
  }

  getShakeOffset() {
    if (this.shakeTime <= 0) return { x: 0, y: 0 };
    const mag = this.shakeIntensity * (this.shakeTime / 0.25);
    return {
      x: (Math.random() * 2 - 1) * mag,
      y: (Math.random() * 2 - 1) * mag,
    };
  }

  draw(ctx) {
    // Dash afterimages
    for (const a of this.afterimages) {
      const alpha = (a.life / a.maxLife) * 0.35;
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.fillStyle = a.color;
      ctx.beginPath();
      ctx.ellipse(a.x, a.y - 54, 28, 48, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // Particles
    for (const p of this.particles) {
      const alpha = Math.max(0, p.life / p.maxLife);
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size * (0.4 + 0.6 * alpha), 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // Crisp pixel-art burst effects (patch-gg/pixelfx)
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

    // Floating texts
    for (const t of this.floatingTexts) {
      const alpha = Math.min(1, (t.life / t.maxLife) * 1.6);
      const pop = t.life > t.maxLife - 0.14 ? 1 + (t.maxLife - t.life) * 2.2 : 1;
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.translate(t.x, t.y);
      ctx.scale(t.scale * pop, t.scale * pop);
      ctx.font = '900 32px "Impact", "Arial Black", "PingFang SC", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.lineWidth = 6;
      ctx.strokeStyle = '#111827';
      ctx.strokeText(t.text, 0, 0);
      ctx.fillStyle = t.color;
      ctx.fillText(t.text, 0, 0);
      ctx.restore();
    }
  }
}
