class SantaAudioEngine {
  private ctx: AudioContext | null = null;
  private muted = false;

  setMuted(muted: boolean): void {
    this.muted = muted;
  }

  isMuted(): boolean {
    return this.muted;
  }

  private ensureContext(): AudioContext | null {
    if (this.muted || typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
    return this.ctx;
  }

  private playTone(
    freq: number,
    startOffset: number,
    duration: number,
    gainPeak: number,
    type: OscillatorType = 'sine'
  ): void {
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime + startOffset;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(gainPeak, now + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    osc.connect(gain);
    gain.connect(ctx.destination);

    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  playTapBell(multiplier: 1 | 2 | 3 | 5): void {
    const baseByMult: Record<1 | 2 | 3 | 5, number> = {
      1: 1046.5, // C6
      2: 1174.66, // D6
      3: 1318.51, // E6
      5: 1567.98, // G6
    };
    const jitter = 0.96 + Math.random() * 0.08;
    const freq = baseByMult[multiplier] * jitter;
    this.playTone(freq, 0, 0.16, 0.07, 'triangle');
    this.playTone(freq * 1.5, 0.015, 0.12, 0.035, 'sine');
  }

  playTurboActivated(): void {
    const notes = [523.25, 659.25, 783.99, 1046.5, 1318.51];
    notes.forEach((freq, i) => {
      this.playTone(freq, i * 0.055, 0.22, 0.075, 'triangle');
    });
  }

  playTakeoverFanfare(): void {
    const chime = [783.99, 987.77, 1174.66, 1567.98];
    chime.forEach((freq, i) => {
      this.playTone(freq, i * 0.08, 0.34, 0.09, 'triangle');
      this.playTone(freq * 2, i * 0.08 + 0.02, 0.2, 0.03, 'sine');
    });
  }
}

export const santaAudio = new SantaAudioEngine();
