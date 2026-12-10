class KitchenAudio {
  private ctx: AudioContext | null = null;
  public muted = false;

  private ensureCtx(): AudioContext | null {
    if (this.muted) return null;
    if (!this.ctx && typeof window !== 'undefined') {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) this.ctx = new AudioCtx();
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  private tone(
    freq: number,
    duration: number,
    type: OscillatorType = 'sine',
    volume = 0.14,
    slideTo?: number,
    delay = 0
  ) {
    const ctx = this.ensureCtx();
    if (!ctx) return;
    const now = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (slideTo !== undefined) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), now + duration);
    }
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(volume, now + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  private noise(duration: number, volume = 0.08, highpass = 800) {
    const ctx = this.ensureCtx();
    if (!ctx) return;
    const bufSize = Math.floor(ctx.sampleRate * duration);
    const buffer = ctx.createBuffer(1, bufSize, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufSize; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    const src = ctx.createBufferSource();
    src.buffer = buffer;

    const filter = ctx.createBiquadFilter();
    filter.type = 'highpass';
    filter.frequency.value = highpass;

    const gain = ctx.createGain();
    const now = ctx.currentTime;
    gain.gain.setValueAtTime(volume, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    src.start(now);
  }

  pickup() {
    this.tone(420, 0.07, 'triangle', 0.12, 620);
  }

  drop() {
    this.tone(320, 0.07, 'triangle', 0.1, 200);
  }

  chop() {
    this.noise(0.055, 0.12, 1200);
    this.tone(180, 0.05, 'square', 0.06, 90);
  }

  cookReady() {
    this.tone(880, 0.12, 'sine', 0.15);
    this.tone(1320, 0.18, 'sine', 0.14, undefined, 0.09);
  }

  burnWarn() {
    this.tone(680, 0.08, 'sawtooth', 0.07);
  }

  fireStart() {
    this.noise(0.28, 0.16, 400);
    this.tone(160, 0.25, 'sawtooth', 0.12, 70);
  }

  extinguish() {
    this.noise(0.14, 0.12, 2200);
  }

  serveSuccess(combo: number) {
    const base = 523.25 * Math.min(1.5, 1 + (combo - 1) * 0.06);
    this.tone(base, 0.1, 'triangle', 0.16);
    this.tone(base * 1.25, 0.1, 'triangle', 0.16, undefined, 0.07);
    this.tone(base * 1.5, 0.2, 'triangle', 0.18, undefined, 0.14);
  }

  serveWrong() {
    this.tone(200, 0.14, 'sawtooth', 0.12, 130);
    this.tone(150, 0.16, 'sawtooth', 0.12, 100, 0.1);
  }

  customerAngry() {
    this.tone(280, 0.16, 'sawtooth', 0.14, 150);
    this.tone(190, 0.24, 'sawtooth', 0.14, 95, 0.12);
  }

  dash() {
    this.noise(0.09, 0.09, 1500);
    this.tone(300, 0.09, 'sine', 0.08, 650);
  }

  bump() {
    this.tone(160, 0.11, 'square', 0.13, 75);
  }

  trash() {
    this.tone(240, 0.1, 'triangle', 0.1, 110);
  }

  rushBell() {
    for (let i = 0; i < 4; i++) {
      this.tone(1046, 0.12, 'triangle', 0.15, undefined, i * 0.13);
    }
  }

  gameOver() {
    this.tone(523, 0.15, 'triangle', 0.15);
    this.tone(659, 0.15, 'triangle', 0.15, undefined, 0.13);
    this.tone(784, 0.15, 'triangle', 0.15, undefined, 0.26);
    this.tone(1046, 0.35, 'triangle', 0.18, undefined, 0.39);
  }
}

export const kitchenSfx = new KitchenAudio();
