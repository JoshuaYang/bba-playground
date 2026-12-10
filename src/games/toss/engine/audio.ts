class TossAudio {
  private ctx: AudioContext | null = null;
  public muted = false;

  private ensureCtx(): AudioContext | null {
    if (this.muted) return null;
    if (!this.ctx && typeof window !== 'undefined') {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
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
      osc.frequency.exponentialRampToValueAtTime(Math.max(25, slideTo), now + duration);
    }
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(volume, now + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  private noise(duration: number, volume = 0.1, highpass = 700) {
    const ctx = this.ensureCtx();
    if (!ctx) return;
    const bufSize = Math.floor(ctx.sampleRate * duration);
    const buffer = ctx.createBuffer(1, bufSize, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufSize; i++) data[i] = Math.random() * 2 - 1;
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

  chargeTick(ratio: number) {
    this.tone(280 + ratio * 520, 0.05, 'triangle', 0.07);
  }

  throw(mega = false) {
    this.noise(0.12, 0.09, 1000);
    this.tone(mega ? 220 : 380, 0.16, 'triangle', 0.15, mega ? 520 : 780);
  }

  hit(crit = false) {
    this.noise(crit ? 0.24 : 0.14, crit ? 0.18 : 0.12, 300);
    this.tone(crit ? 150 : 210, crit ? 0.25 : 0.16, 'sawtooth', 0.16, 65);
    if (crit) {
      this.tone(660, 0.12, 'triangle', 0.14, 1100, 0.04);
    }
  }

  selfHit() {
    this.tone(360, 0.14, 'sawtooth', 0.13, 180);
    this.tone(240, 0.22, 'sawtooth', 0.13, 110, 0.12);
  }

  wallThud() {
    this.tone(130, 0.1, 'square', 0.12, 65);
  }

  balloonPop() {
    this.noise(0.08, 0.15, 1600);
    this.tone(720, 0.12, 'triangle', 0.14, 1240);
  }

  heal() {
    this.tone(440, 0.1, 'sine', 0.14);
    this.tone(554, 0.1, 'sine', 0.14, undefined, 0.08);
    this.tone(659, 0.18, 'sine', 0.15, undefined, 0.16);
  }

  skillSelect() {
    this.tone(620, 0.08, 'triangle', 0.12, 860);
  }

  victory() {
    this.tone(523.25, 0.14, 'triangle', 0.16);
    this.tone(659.25, 0.14, 'triangle', 0.16, undefined, 0.12);
    this.tone(783.99, 0.14, 'triangle', 0.16, undefined, 0.24);
    this.tone(1046.5, 0.36, 'triangle', 0.19, undefined, 0.36);
  }
}

export const tossSfx = new TossAudio();
