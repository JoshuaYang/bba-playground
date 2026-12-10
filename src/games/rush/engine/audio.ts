class RushAudio {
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

  private noise(duration: number, volume = 0.09, highpass = 900) {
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

  schoolBell() {
    for (let i = 0; i < 4; i++) {
      this.tone(1180, 0.11, 'triangle', 0.14, undefined, i * 0.11);
    }
  }

  jump(double = false) {
    this.tone(double ? 480 : 320, 0.12, 'triangle', 0.13, double ? 860 : 620);
  }

  slide() {
    this.noise(0.14, 0.1, 1400);
    this.tone(240, 0.12, 'sine', 0.07, 130);
  }

  boost() {
    this.tone(420, 0.16, 'sawtooth', 0.11, 980);
    this.tone(620, 0.18, 'triangle', 0.12, 1280, 0.06);
  }

  pickup() {
    this.tone(580, 0.08, 'triangle', 0.14, 880);
    this.tone(880, 0.12, 'triangle', 0.14, 1180, 0.07);
  }

  trip() {
    this.tone(260, 0.14, 'sawtooth', 0.14, 95);
    this.noise(0.12, 0.1, 500);
  }

  throwItem() {
    this.tone(480, 0.11, 'triangle', 0.12, 260);
  }

  spicy() {
    this.noise(0.22, 0.13, 600);
    this.tone(360, 0.22, 'sawtooth', 0.13, 920);
  }

  freeze() {
    this.tone(1200, 0.12, 'sine', 0.13, 1800);
    this.tone(900, 0.18, 'triangle', 0.12, 420, 0.08);
  }

  shieldBreak() {
    this.tone(680, 0.12, 'triangle', 0.14, 340);
  }

  doorSlam() {
    this.noise(0.18, 0.2, 250);
    this.tone(140, 0.22, 'square', 0.16, 55);
  }

  doorKnock() {
    this.tone(180, 0.07, 'square', 0.1, 100);
  }

  victory() {
    this.tone(523.25, 0.14, 'triangle', 0.16);
    this.tone(659.25, 0.14, 'triangle', 0.16, undefined, 0.12);
    this.tone(783.99, 0.14, 'triangle', 0.16, undefined, 0.24);
    this.tone(1046.5, 0.36, 'triangle', 0.19, undefined, 0.36);
  }
}

export const rushSfx = new RushAudio();
