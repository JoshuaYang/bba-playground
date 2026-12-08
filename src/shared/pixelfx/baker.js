import { createFrame, clearFrame, createFx, composite } from './core/fx.js';
import * as cartoonPow from './fx/explosions/cartoon-pow.js';
import * as plasmaExplosion from './fx/explosions/plasma-explosion.js';
import * as critHit from './fx/impacts/crit-hit.js';
import * as zapHit from './fx/lightning/zap-hit.js';
import * as snowflakeBurst from './fx/ice/snowflake-burst.js';
import * as collectBurst from './fx/pickups/collect-burst.js';

const FX_MODULES = {
  pow: cartoonPow,
  explosion: plasmaExplosion,
  crit: critHit,
  zap: zapHit,
  ice: snowflakeBurst,
  pickup: collectBurst,
};

/**
 * Bake a single pixelfx module into an offscreen HTMLCanvasElement sprite sheet
 * so in-game playback is 100% GPU ctx.drawImage with zero per-frame CPU rasterization.
 */
function bakeModule(mod, customOptions = {}) {
  const meta = mod.meta ?? {};
  const [w, h] = meta.size ?? [128, 128];
  const [ox, oy] = meta.origin ?? [Math.floor(w / 2), Math.floor(h / 2)];
  const fps = meta.fps ?? 30;
  const duration = meta.duration ?? 1;
  const count = Math.max(1, Math.round(duration * fps));
  const dt = 1 / fps;

  // Layout frames in a compact grid (max 8 columns to stay well within GPU texture limits)
  const cols = Math.min(8, count);
  const rows = Math.ceil(count / cols);

  const sheet = document.createElement('canvas');
  sheet.width = cols * w;
  sheet.height = rows * h;
  const sctx = sheet.getContext('2d');

  const scratch = document.createElement('canvas');
  scratch.width = w;
  scratch.height = h;
  const xctx = scratch.getContext('2d');
  const imgData = xctx.createImageData(w, h);

  const frame = createFrame(w, h, -ox, -oy);
  const fx = createFx(mod, customOptions);

  for (let i = 0; i < count; i++) {
    clearFrame(frame);
    fx.draw(frame);
    composite(frame, imgData.data, null, 1);
    xctx.putImageData(imgData, 0, 0);

    const col = i % cols;
    const row = Math.floor(i / cols);
    sctx.drawImage(scratch, col * w, row * h);

    fx.update(dt);
  }

  return {
    img: sheet,
    frameW: w,
    frameH: h,
    cols,
    count,
    fps,
  };
}

export class PixelFxBank {
  constructor() {
    this.cache = new Map();
  }

  /** Get or JIT-bake a sprite sheet by key (and optional custom palette). */
  get(key, palette = null) {
    const mod = FX_MODULES[key];
    if (!mod) return null;
    const cacheKey = palette ? `${key}:${palette.join(',')}` : key;
    let entry = this.cache.get(cacheKey);
    if (!entry) {
      entry = bakeModule(mod, palette ? { palette } : {});
      this.cache.set(cacheKey, entry);
    }
    return entry;
  }

  /** Warm up default effects one by one during browser idle time so first trigger never hitches. */
  warmup() {
    const keys = Object.keys(FX_MODULES);
    let idx = 0;
    const step = () => {
      if (idx >= keys.length) return;
      this.get(keys[idx++]);
      if (typeof requestIdleCallback === 'function') {
        requestIdleCallback(step, { timeout: 250 });
      } else {
        setTimeout(step, 24);
      }
    };
    if (typeof requestIdleCallback === 'function') {
      requestIdleCallback(step, { timeout: 200 });
    } else {
      setTimeout(step, 50);
    }
  }
}

export const pixelFxBank = new PixelFxBank();
