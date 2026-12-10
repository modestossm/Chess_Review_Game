const SOUND_STORAGE_KEY = 'chess-review-sound-enabled';

class SoundService {
  private ctx: AudioContext | null = null;
  private enabled: boolean;

  constructor() {
    if (typeof window !== 'undefined') {
      this.enabled = window.localStorage.getItem(SOUND_STORAGE_KEY) !== 'false';
    } else {
      this.enabled = true;
    }
  }

  public isEnabled(): boolean {
    return this.enabled;
  }

  public setEnabled(next: boolean): void {
    this.enabled = next;
    if (typeof window !== 'undefined') {
      window.localStorage.setItem(SOUND_STORAGE_KEY, next ? 'true' : 'false');
    }
  }

  private getContext(): AudioContext | null {
    if (!this.enabled || typeof window === 'undefined') {
      return null;
    }
    const AudioCtx = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) {
      return null;
    }
    if (!this.ctx) {
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
    return this.ctx;
  }

  private tone(freq: number, durationSec: number, type: OscillatorType, gainVal: number, delay = 0): void {
    const ctx = this.getContext();
    if (!ctx) {
      return;
    }
    const start = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, start);
    gain.gain.setValueAtTime(gainVal, start);
    gain.gain.exponentialRampToValueAtTime(0.001, start + durationSec);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(start);
    osc.stop(start + durationSec);
  }

  public playMove(): void {
    this.tone(240, 0.06, 'triangle', 0.14);
  }

  public playCapture(): void {
    this.tone(170, 0.08, 'sawtooth', 0.14);
    this.tone(120, 0.07, 'triangle', 0.12, 0.02);
  }

  public playCastle(): void {
    this.tone(240, 0.05, 'triangle', 0.12);
    this.tone(300, 0.06, 'triangle', 0.12, 0.06);
  }

  public playCheck(): void {
    this.tone(520, 0.11, 'sine', 0.16);
    this.tone(660, 0.1, 'sine', 0.12, 0.05);
  }

  public playGameEnd(): void {
    this.tone(392, 0.14, 'triangle', 0.14, 0);
    this.tone(523.25, 0.22, 'triangle', 0.14, 0.11);
  }

  public playBrilliant(): void {
    this.tone(587.33, 0.09, 'sine', 0.13, 0);
    this.tone(783.99, 0.09, 'sine', 0.13, 0.07);
    this.tone(1046.5, 0.18, 'sine', 0.14, 0.14);
  }

  public playBlunder(): void {
    this.tone(196, 0.11, 'sawtooth', 0.1, 0);
    this.tone(130.81, 0.18, 'triangle', 0.13, 0.08);
  }
}

export const soundService = new SoundService();
