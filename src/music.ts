import { assetUrl, musicConfig } from './config';

export interface MusicPlayer {
  start(): Promise<void>;
  setMuted(muted: boolean): void;
  readonly muted: boolean;
  dispose(): void;
}

const BEAT = 60 / 68;
const LOOP = 16;

/** 原创的慢速五声音型，不是任何圣诞歌曲。单位是拍。 */
const NOTES: Array<[number, number, number, number]> = [
  [0, 261.63, 3.2, 0.045],
  [0, 329.63, 3.2, 0.03],
  [0, 392.0, 3.2, 0.02],
  [2.5, 659.25, 1.4, 0.05],
  [4, 220.0, 3.2, 0.04],
  [4, 329.63, 3.2, 0.028],
  [5.5, 587.33, 1.2, 0.045],
  [8, 174.61, 3.4, 0.04],
  [8, 349.23, 3.4, 0.026],
  [9.5, 523.25, 1.5, 0.05],
  [12, 196.0, 3.2, 0.04],
  [12, 293.66, 3.2, 0.03],
  [13.5, 783.99, 1.1, 0.04],
  [14.5, 659.25, 1.3, 0.035],
];

function unlockWeChat(resume: () => void): void {
  const win = window as unknown as { WeixinJSBridge?: { invoke: (name: string, data: object, cb: () => void) => void } };
  const invoke = () => {
    const bridge = win.WeixinJSBridge;
    if (!bridge) {
      resume();
      return;
    }
    try {
      bridge.invoke('getNetworkType', {}, () => resume());
    } catch {
      resume();
    }
  };
  if (win.WeixinJSBridge) invoke();
  else document.addEventListener('WeixinJSBridgeReady', invoke, false);
}

class ProceduralMusic implements MusicPlayer {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private timer = 0;
  private next = 0;
  private cursor = 0;
  private hidden = false;
  private _muted: boolean;
  private disposed = false;
  private onHide = (): void => {
    if (document.hidden) {
      window.clearTimeout(this.timer);
      this.applyGain();
      return;
    }
    this.applyGain();
    this.pump();
  };

  constructor() {
    this._muted = !musicConfig.playOnStart;
    document.addEventListener('visibilitychange', this.onHide);
    window.addEventListener('pagehide', this.onHide);
  }

  get muted(): boolean {
    return this._muted;
  }

  async start(): Promise<void> {
    if (this.disposed) return;
    const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!this.ctx) {
      if (!Ctx) throw new Error('no-audio');
      this.ctx = new Ctx();
      this.master = this.ctx.createGain();
      this.master.gain.value = 0;
      this.master.connect(this.ctx.destination);
      this.next = this.ctx.currentTime + 0.08;
      this.pump();
      unlockWeChat(() => {
        void this.ctx?.resume().catch(() => undefined);
      });
    }
    await this.ctx.resume();
    this.applyGain();
  }

  setMuted(muted: boolean): void {
    this._muted = muted;
    this.applyGain();
    if (!muted) void this.start().catch(() => undefined);
  }

  dispose(): void {
    this.disposed = true;
    document.removeEventListener('visibilitychange', this.onHide);
    window.removeEventListener('pagehide', this.onHide);
    window.clearTimeout(this.timer);
    const ctx = this.ctx;
    this.ctx = null;
    if (ctx) void ctx.close().catch(() => undefined);
  }

  private applyGain(): void {
    if (!this.ctx || !this.master) return;
    const now = this.ctx.currentTime;
    const target = this._muted || document.hidden ? 0 : musicConfig.volume;
    this.master.gain.cancelScheduledValues(now);
    this.master.gain.setTargetAtTime(target, now, 0.08);
  }

  private pump = (): void => {
    if (!this.ctx || !this.master || this.disposed || document.hidden) return;
    if (document.hidden !== this.hidden) {
      this.hidden = document.hidden;
      this.applyGain();
    }
    const horizon = this.ctx.currentTime + 0.6;
    while (this.next < horizon) {
      const beatStart = this.cursor;
      for (const [beat, freq, dur, gain] of NOTES) {
        if (beat >= beatStart && beat < beatStart + 2) {
          this.bell(this.next + (beat - beatStart) * BEAT, freq, dur * BEAT, gain);
        }
      }
      this.cursor = (this.cursor + 2) % LOOP;
      this.next += 2 * BEAT;
    }
    this.timer = window.setTimeout(this.pump, 250);
  };

  private bell(time: number, freq: number, dur: number, gain: number): void {
    if (!this.ctx || !this.master) return;
    const osc = this.ctx.createOscillator();
    const amp = this.ctx.createGain();
    const filter = this.ctx.createBiquadFilter();
    osc.type = 'sine';
    osc.frequency.value = freq;
    filter.type = 'lowpass';
    filter.frequency.value = 1800;
    amp.gain.setValueAtTime(0.0001, time);
    amp.gain.exponentialRampToValueAtTime(gain, time + 0.03);
    amp.gain.exponentialRampToValueAtTime(0.0001, time + dur);
    osc.connect(filter);
    filter.connect(amp);
    amp.connect(this.master);
    osc.start(time);
    osc.stop(time + dur + 0.05);
  }
}

class FileMusic implements MusicPlayer {
  private audio: HTMLAudioElement;
  private _muted: boolean;

  constructor(src: string) {
    this.audio = new Audio(assetUrl(src));
    this.audio.loop = true;
    this.audio.preload = 'auto';
    this._muted = !musicConfig.playOnStart;
    this.audio.volume = this._muted ? 0 : musicConfig.volume;
    unlockWeChat(() => {
      void this.audio.play().catch(() => undefined);
    });
  }

  get muted(): boolean {
    return this._muted;
  }

  start(): Promise<void> {
    this.audio.volume = this._muted || document.hidden ? 0 : musicConfig.volume;
    const played = this.audio.play();
    return played ? played.then(() => undefined) : Promise.resolve();
  }

  setMuted(muted: boolean): void {
    this._muted = muted;
    this.audio.volume = muted ? 0 : musicConfig.volume;
    if (!muted) void this.start().catch(() => undefined);
  }

  dispose(): void {
    this.audio.pause();
    this.audio.src = '';
  }
}

export function createMusic(): MusicPlayer {
  if (musicConfig.src) return new FileMusic(musicConfig.src);
  return new ProceduralMusic();
}
