import type { EmoteId, SurfaceType } from '../../shared/protocol.ts';
import type { ThrowableId, WeaponId } from '../../shared/weapons.ts';

// Процедурный звуковой движок на Web Audio API (без внешних аудиофайлов)
export class WinterAudio {
  private ctx: AudioContext | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private masterGain: GainNode | null = null;
  private windGain: GainNode | null = null;
  private windFilter: BiquadFilterNode | null = null;
  private engineOsc: OscillatorNode | null = null;
  private engineGain: GainNode | null = null;
  private muted = false;
  private masterVolume = 0.85;
  private tropicalMode = false;

  // Секвенсер музыки эмоций (Fortnite-style)
  private activeEmoteMusic: EmoteId | null = null;
  private emoteMusicTimer: number | null = null;
  private emoteStep = 0;
  private emoteVolume = 1.0;

  public init(): void {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') {
        void this.ctx.resume();
      }
      return;
    }

    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    this.ctx = new AudioCtx();
    this.masterGain = this.ctx.createGain();
    this.masterGain.gain.value = this.muted ? 0 : this.masterVolume;
    this.masterGain.connect(this.ctx.destination);

    this.noiseBuffer = this.createNoiseBuffer(2.0);
    this.startAmbientWind();
  }

  private get out(): AudioNode {
    return this.masterGain ?? this.ctx!.destination;
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(muted ? 0 : this.masterVolume, this.ctx.currentTime, 0.06);
    }
    if (muted) {
      this.stopEmoteMusic();
    }
  }

  public setMasterVolume(vol: number): void {
    this.masterVolume = Math.max(0, Math.min(1, vol));
    if (this.masterGain && this.ctx && !this.muted) {
      this.masterGain.gain.setTargetAtTime(this.masterVolume, this.ctx.currentTime, 0.06);
    }
  }

  public getMasterVolume(): number {
    return this.masterVolume;
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public setTropicalMode(tropical: boolean): void {
    this.tropicalMode = tropical;
    if (!this.ctx || !this.windFilter || !this.windGain) return;
    const t = this.ctx.currentTime;
    if (tropical) {
      this.windFilter.frequency.setTargetAtTime(220, t, 0.35);
      this.windGain.gain.setTargetAtTime(0.025, t, 0.35);
    }
  }

  private createNoiseBuffer(seconds: number): AudioBuffer | null {
    if (!this.ctx) return null;
    const length = Math.floor(this.ctx.sampleRate * seconds);
    const buffer = this.ctx.createBuffer(1, length, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let lastOut = 0;
    for (let i = 0; i < length; i++) {
      const white = Math.random() * 2 - 1;
      data[i] = (lastOut + 0.08 * white) / 1.08;
      lastOut = data[i];
      data[i] *= 2.4;
    }
    return buffer;
  }

  private startAmbientWind(): void {
    if (!this.ctx || !this.noiseBuffer) return;

    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    src.loop = true;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 340;
    filter.Q.value = 1.6;

    const gain = this.ctx.createGain();
    gain.gain.value = 0.04;

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.out);
    src.start();

    this.windFilter = filter;
    this.windGain = gain;

    const engOsc = this.ctx.createOscillator();
    engOsc.type = 'sawtooth';
    engOsc.frequency.value = 58;
    const engFilter = this.ctx.createBiquadFilter();
    engFilter.type = 'lowpass';
    engFilter.frequency.value = 240;
    const engGain = this.ctx.createGain();
    engGain.gain.value = 0;
    engOsc.connect(engFilter);
    engFilter.connect(engGain);
    engGain.connect(this.out);
    engOsc.start();
    this.engineOsc = engOsc;
    this.engineGain = engGain;
  }

  public updateEngineHum(active: boolean, speedRatio: number): void {
    if (!this.ctx || !this.engineOsc || !this.engineGain) return;
    const t = this.ctx.currentTime;
    const gain = active && !this.muted ? 0.05 + speedRatio * 0.06 : 0;
    this.engineGain.gain.setTargetAtTime(gain, t, 0.08);
    this.engineOsc.frequency.setTargetAtTime(52 + speedRatio * 88, t, 0.08);
  }

  public updateWind(speedRatio: number, blizzardIntensity: number): void {
    if (!this.ctx || !this.windFilter || !this.windGain || this.muted) return;
    const t = this.ctx.currentTime;
    if (this.tropicalMode) {
      // Мягкий океанский бриз Вайс-Сити
      const targetFreq = 190 + speedRatio * 120;
      const targetGain = 0.02 + speedRatio * 0.015;
      this.windFilter.frequency.setTargetAtTime(targetFreq, t, 0.25);
      this.windGain.gain.setTargetAtTime(targetGain, t, 0.25);
      return;
    }
    const targetFreq = 280 + blizzardIntensity * 420 + speedRatio * 140;
    const targetGain = 0.032 + blizzardIntensity * 0.045 + speedRatio * 0.015;
    this.windFilter.frequency.setTargetAtTime(targetFreq, t, 0.2);
    this.windGain.gain.setTargetAtTime(targetGain, t, 0.2);
  }

  public playFootstep(surface: SurfaceType, isSprint: boolean): void {
    if (!this.ctx || !this.noiseBuffer || this.muted) return;
    const now = this.ctx.currentTime;

    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    src.playbackRate.value =
      surface === 'ice'
        ? 1.55
        : surface === 'deep_snow'
          ? 0.72
          : surface === 'sand'
            ? 1.15 + Math.random() * 0.2
            : surface === 'water'
              ? 1.35 + Math.random() * 0.25
              : 0.95 + Math.random() * 0.18;

    const filter = this.ctx.createBiquadFilter();
    if (surface === 'ice') {
      filter.type = 'highpass';
      filter.frequency.value = 2100 + Math.random() * 500;
    } else if (surface === 'wood') {
      filter.type = 'lowpass';
      filter.frequency.value = 480;
    } else if (surface === 'sand') {
      filter.type = 'bandpass';
      filter.frequency.value = 1850 + Math.random() * 400;
      filter.Q.value = 0.7;
    } else if (surface === 'water') {
      filter.type = 'bandpass';
      filter.frequency.value = 1100 + Math.random() * 650;
      filter.Q.value = 1.4;
    } else {
      filter.type = 'bandpass';
      filter.frequency.value = surface === 'deep_snow' ? 880 : 1250 + Math.random() * 260;
      filter.Q.value = 0.9;
    }

    const gain = this.ctx.createGain();
    const vol = (isSprint ? 0.14 : 0.085) * (surface === 'water' ? 1.35 : 1.0);
    const dur = surface === 'water' ? 0.24 : surface === 'deep_snow' || surface === 'sand' ? 0.16 : 0.11;
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.exponentialRampToValueAtTime(vol, now + 0.018);
    gain.gain.exponentialRampToValueAtTime(0.0008, now + dur);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.out);

    src.start(now, Math.random() * 1.1, dur + 0.02);

    if (surface === 'water') {
      // Всплеск капель
      const drop = this.ctx.createOscillator();
      drop.type = 'sine';
      drop.frequency.setValueAtTime(420 + Math.random() * 260, now + 0.02);
      drop.frequency.exponentialRampToValueAtTime(980, now + 0.12);
      const dGain = this.ctx.createGain();
      dGain.gain.setValueAtTime(isSprint ? 0.06 : 0.035, now + 0.02);
      dGain.gain.exponentialRampToValueAtTime(0.001, now + 0.13);
      drop.connect(dGain);
      dGain.connect(this.out);
      drop.start(now + 0.02);
      drop.stop(now + 0.14);
    }
  }

  public playGunshot(
    weaponId: WeaponId,
    isRemote = false,
    isLastBullet = false,
    suppressed = false,
  ): void {
    if (!this.ctx || !this.noiseBuffer || this.muted) return;
    const now = this.ctx.currentTime;
    const volScale = (isRemote ? 0.45 : 1.0) * (suppressed ? 0.44 : 1.0);

    if (weaponId === 'ice_pick') {
      this.playMeleeSwing();
      return;
    }

    if (weaponId === 'arbalet_yastreb') {
      const twang = this.ctx.createOscillator();
      twang.type = 'triangle';
      twang.frequency.setValueAtTime(340, now);
      twang.frequency.exponentialRampToValueAtTime(108, now + 0.17);
      const tGain = this.ctx.createGain();
      tGain.gain.setValueAtTime(0.26 * volScale, now);
      tGain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
      twang.connect(tGain);
      tGain.connect(this.out);
      twang.start(now);
      twang.stop(now + 0.19);

      const whoosh = this.ctx.createBufferSource();
      whoosh.buffer = this.noiseBuffer;
      const wFilter = this.ctx.createBiquadFilter();
      wFilter.type = 'bandpass';
      wFilter.frequency.setValueAtTime(1900, now);
      wFilter.frequency.exponentialRampToValueAtTime(650, now + 0.12);
      const wGain = this.ctx.createGain();
      wGain.gain.setValueAtTime(0.11 * volScale, now);
      wGain.gain.exponentialRampToValueAtTime(0.001, now + 0.13);
      whoosh.connect(wFilter);
      wFilter.connect(wGain);
      wGain.connect(this.out);
      whoosh.start(now, 0.2, 0.14);
      return;
    }

    // Уникальные звуковые профили под каждое оружие
    let oscType: OscillatorType = 'triangle';
    let fStart = 170;
    let fEnd = 44;
    let oscDur = 0.11;
    let oscAmp = 0.24;
    let cutoffStart = 2400;
    let cutoffEnd = 420;
    let noiseDur = 0.19;
    let noiseAmp = 0.26;
    let crackFreq = 0;

    switch (weaponId) {
      case 'ak_winter':
        // Хлёсткий калашников с металлическим щелчком затвора
        oscType = 'sawtooth';
        fStart = 165;
        fEnd = 42;
        oscDur = 0.12;
        oscAmp = 0.25;
        cutoffStart = 2600;
        cutoffEnd = 460;
        noiseDur = 0.18;
        noiseAmp = 0.27;
        crackFreq = 1650;
        break;
      case 'pp_vityaz':
        // Лёгкий быстрый ПП
        oscType = 'triangle';
        fStart = 240;
        fEnd = 68;
        oscDur = 0.075;
        oscAmp = 0.2;
        cutoffStart = 3100;
        cutoffEnd = 720;
        noiseDur = 0.11;
        noiseAmp = 0.21;
        break;
      case 'saiga_metel':
        // Глубокий дробовик с широким выхлопом
        oscType = 'sawtooth';
        fStart = 135;
        fEnd = 28;
        oscDur = 0.22;
        oscAmp = 0.34;
        cutoffStart = 2200;
        cutoffEnd = 260;
        noiseDur = 0.31;
        noiseAmp = 0.38;
        crackFreq = 980;
        break;
      case 'pkm_buran':
        // Тяжёлый рокот ПКМ 7.62
        oscType = 'sawtooth';
        fStart = 128;
        fEnd = 34;
        oscDur = 0.15;
        oscAmp = 0.3;
        cutoffStart = 2900;
        cutoffEnd = 360;
        noiseDur = 0.22;
        noiseAmp = 0.32;
        crackFreq = 1420;
        break;
      case 'sv_iney':
        // Высокий сверхзвуковой щелчок снайперки
        oscType = 'sawtooth';
        fStart = 195;
        fEnd = 36;
        oscDur = 0.21;
        oscAmp = 0.32;
        cutoffStart = 4200;
        cutoffEnd = 500;
        noiseDur = 0.34;
        noiseAmp = 0.35;
        crackFreq = 2650;
        break;
      case 'hevik_osv':
        // Мощнейший 12.7-мм выстрел ХЕВИКА с эхом дульного тормоза
        oscType = 'sawtooth';
        fStart = 110;
        fEnd = 22;
        oscDur = 0.34;
        oscAmp = 0.44;
        cutoffStart = 3600;
        cutoffEnd = 190;
        noiseDur = 0.48;
        noiseAmp = 0.44;
        crackFreq = 1950;
        break;
      case 'pya_grach':
        // Короткий сухой 9мм пистолет
        oscType = 'triangle';
        fStart = 225;
        fEnd = 58;
        oscDur = 0.085;
        oscAmp = 0.21;
        cutoffStart = 2750;
        cutoffEnd = 580;
        noiseDur = 0.13;
        noiseAmp = 0.22;
        break;
      case 'rsh_buran':
        // Громкий крупнокалиберный револьвер
        oscType = 'sawtooth';
        fStart = 152;
        fEnd = 32;
        oscDur = 0.24;
        oscAmp = 0.36;
        cutoffStart = 3300;
        cutoffEnd = 340;
        noiseDur = 0.29;
        noiseAmp = 0.36;
        crackFreq = 2150;
        break;
    }

    if (suppressed) {
      cutoffStart *= 0.38;
      cutoffEnd *= 0.6;
      noiseDur *= 0.65;
    }

    const osc = this.ctx.createOscillator();
    osc.type = oscType;
    osc.frequency.setValueAtTime(isLastBullet ? fStart + 42 : fStart, now);
    osc.frequency.exponentialRampToValueAtTime(fEnd, now + oscDur);

    const oscGain = this.ctx.createGain();
    oscGain.gain.setValueAtTime(oscAmp * volScale, now);
    oscGain.gain.exponentialRampToValueAtTime(0.001, now + oscDur + 0.02);

    osc.connect(oscGain);
    oscGain.connect(this.out);
    osc.start(now);
    osc.stop(now + oscDur + 0.03);

    const noise = this.ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(cutoffStart, now);
    filter.frequency.exponentialRampToValueAtTime(cutoffEnd, now + noiseDur);

    const nGain = this.ctx.createGain();
    nGain.gain.setValueAtTime(noiseAmp * volScale, now);
    nGain.gain.exponentialRampToValueAtTime(0.001, now + noiseDur + 0.02);

    noise.connect(filter);
    filter.connect(nGain);
    nGain.connect(this.out);
    noise.start(now, Math.random() * 0.8, noiseDur + 0.03);

    if (crackFreq > 0 && !suppressed) {
      const crack = this.ctx.createOscillator();
      crack.type = 'square';
      crack.frequency.setValueAtTime(crackFreq, now);
      crack.frequency.exponentialRampToValueAtTime(crackFreq * 0.28, now + 0.055);
      const cGain = this.ctx.createGain();
      cGain.gain.setValueAtTime(0.11 * volScale, now);
      cGain.gain.exponentialRampToValueAtTime(0.001, now + 0.06);
      crack.connect(cGain);
      cGain.connect(this.out);
      crack.start(now);
      crack.stop(now + 0.065);
    }

    if (weaponId === 'hevik_osv' && !suppressed) {
      // Длинный гулкий шлейф дульного тормоза
      const tail = this.ctx.createOscillator();
      tail.type = 'sine';
      tail.frequency.setValueAtTime(72, now + 0.04);
      tail.frequency.exponentialRampToValueAtTime(28, now + 0.42);
      const tGain = this.ctx.createGain();
      tGain.gain.setValueAtTime(0.22 * volScale, now + 0.04);
      tGain.gain.exponentialRampToValueAtTime(0.001, now + 0.44);
      tail.connect(tGain);
      tGain.connect(this.out);
      tail.start(now + 0.04);
      tail.stop(now + 0.46);
    }

    if (isLastBullet && !isRemote) {
      const chime = this.ctx.createOscillator();
      chime.type = 'sine';
      chime.frequency.setValueAtTime(1480, now);
      chime.frequency.exponentialRampToValueAtTime(980, now + 0.14);
      const cGain = this.ctx.createGain();
      cGain.gain.setValueAtTime(0.11, now);
      cGain.gain.exponentialRampToValueAtTime(0.001, now + 0.15);
      chime.connect(cGain);
      cGain.connect(this.out);
      chime.start(now);
      chime.stop(now + 0.16);
    }
  }

  public playMeleeSwing(): void {
    if (!this.ctx || !this.noiseBuffer || this.muted) return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(750, now);
    filter.frequency.exponentialRampToValueAtTime(240, now + 0.14);

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.16, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.15);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.out);
    src.start(now, 0.1, 0.16);
  }

  public playExplosion(kind: ThrowableId): void {
    if (!this.ctx || !this.noiseBuffer || this.muted) return;
    const now = this.ctx.currentTime;
    if (kind === 'snowball_rock') {
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const filter = this.ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.value = 1100;
      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(0.24, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
      src.connect(filter);
      filter.connect(gain);
      gain.connect(this.out);
      src.start(now, 0.3, 0.24);
      return;
    }

    if (kind === 'smoke') {
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const filter = this.ctx.createBiquadFilter();
      filter.type = 'highpass';
      filter.frequency.value = 1800;
      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(0.22, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 1.1);
      src.connect(filter);
      filter.connect(gain);
      gain.connect(this.out);
      src.start(now, 0.1, 1.15);
      return;
    }

    if (kind === 'molotov') {
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const filter = this.ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(2400, now);
      filter.frequency.exponentialRampToValueAtTime(650, now + 0.55);
      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(0.32, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.75);
      src.connect(filter);
      filter.connect(gain);
      gain.connect(this.out);
      src.start(now, 0.2, 0.8);
      return;
    }

    const osc = this.ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(110, now);
    osc.frequency.exponentialRampToValueAtTime(24, now + 0.55);
    const oscGain = this.ctx.createGain();
    oscGain.gain.setValueAtTime(0.55, now);
    oscGain.gain.exponentialRampToValueAtTime(0.001, now + 0.6);
    osc.connect(oscGain);
    oscGain.connect(this.out);
    osc.start(now);
    osc.stop(now + 0.62);

    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(1400, now);
    filter.frequency.exponentialRampToValueAtTime(180, now + 0.65);
    const nGain = this.ctx.createGain();
    nGain.gain.setValueAtTime(0.42, now);
    nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.68);
    src.connect(filter);
    filter.connect(nGain);
    nGain.connect(this.out);
    src.start(now, 0.1, 0.7);
  }

  public playReload(weaponId: WeaponId = 'ak_winter'): void {
    if (!this.ctx || this.muted) return;
    const now = this.ctx.currentTime;

    const pattern: { delay: number; freq: number; type: OscillatorType }[] =
      weaponId === 'rsh_buran'
        ? [
            { delay: 0.0, freq: 380, type: 'triangle' },
            { delay: 0.24, freq: 620, type: 'square' },
            { delay: 0.52, freq: 620, type: 'square' },
            { delay: 0.85, freq: 440, type: 'triangle' },
          ]
        : weaponId === 'pkm_buran' || weaponId === 'hevik_osv'
          ? [
              { delay: 0.0, freq: 240, type: 'sawtooth' },
              { delay: 0.35, freq: 310, type: 'square' },
              { delay: 0.72, freq: 460, type: 'sawtooth' },
              { delay: 1.05, freq: 580, type: 'square' },
            ]
          : weaponId === 'arbalet_yastreb'
            ? [
                { delay: 0.0, freq: 290, type: 'triangle' },
                { delay: 0.22, freq: 360, type: 'triangle' },
                { delay: 0.48, freq: 450, type: 'triangle' },
              ]
            : [
                { delay: 0.0, freq: 520, type: 'square' },
                { delay: 0.28, freq: 420, type: 'square' },
                { delay: 0.58, freq: 680, type: 'square' },
              ];

    pattern.forEach(({ delay, freq, type }) => {
      if (!this.ctx) return;
      const osc = this.ctx.createOscillator();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, now + delay);
      osc.frequency.exponentialRampToValueAtTime(freq * 0.36, now + delay + 0.048);

      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(0.065, now + delay);
      gain.gain.exponentialRampToValueAtTime(0.001, now + delay + 0.055);

      osc.connect(gain);
      gain.connect(this.out);
      osc.start(now + delay);
      osc.stop(now + delay + 0.06);
    });
  }

  public playEmoteMusic(emoteId: EmoteId, volumeScale = 1.0): void {
    this.init();
    if (!this.ctx || this.muted) return;
    this.emoteVolume = Math.max(0.1, Math.min(1.0, volumeScale));

    if (this.activeEmoteMusic === emoteId && this.emoteMusicTimer !== null) {
      return;
    }
    this.stopEmoteMusic();
    this.activeEmoteMusic = emoteId;
    this.emoteStep = 0;

    // Параметры 16-шагового лупа (16th notes) для каждой эмоции
    const tracks: Record<
      EmoteId,
      {
        stepMs: number;
        bass: (number | null)[];
        lead: (number | null)[];
        leadWave: OscillatorType;
        kickSteps: number[];
        snareSteps: number[];
        hatSteps: number[];
      }
    > = {
      floss: {
        stepMs: 120,
        bass: [130.8, null, 130.8, 155.6, 174.6, null, 155.6, null, 130.8, null, 196, null, 174.6, 155.6, 146.8, null],
        lead: [523.3, null, 622.3, 698.5, null, 622.3, 523.3, null, 784, null, 698.5, 622.3, 523.3, null, 587.3, null],
        leadWave: 'square',
        kickSteps: [0, 4, 8, 12],
        snareSteps: [4, 12],
        hatSteps: [2, 6, 10, 14],
      },
      hype: {
        stepMs: 112,
        bass: [65.4, null, null, 65.4, null, 82.4, 98, null, 65.4, null, 77.8, null, 98, null, 87.3, null],
        lead: [392, 466.2, null, 523.3, null, null, 466.2, 392, null, 349.2, 392, null, 587.3, null, 523.3, null],
        leadWave: 'sawtooth',
        kickSteps: [0, 3, 6, 10, 12],
        snareSteps: [4, 12],
        hatSteps: [0, 2, 4, 5, 6, 8, 10, 11, 12, 14, 15],
      },
      take_the_l: {
        stepMs: 128,
        bass: [110, null, 164.8, null, 146.8, null, 164.8, null, 110, null, 196, null, 174.6, null, 164.8, null],
        lead: [440, 523.3, 659.3, null, 587.3, 523.3, 440, null, 659.3, null, 784, null, 698.5, 659.3, 587.3, null],
        leadWave: 'triangle',
        kickSteps: [0, 4, 8, 12],
        snareSteps: [2, 6, 10, 14],
        hatSteps: [1, 3, 5, 7, 9, 11, 13, 15],
      },
      shuffle: {
        stepMs: 116,
        bass: [98, 98, null, 116.5, 130.8, null, 146.8, null, 98, 98, null, 130.8, 146.8, null, 174.6, null],
        lead: [392, null, 587.3, 466.2, 523.3, null, 698.5, 587.3, 392, null, 698.5, 587.3, 784, null, 698.5, 587.3],
        leadWave: 'sawtooth',
        kickSteps: [0, 4, 8, 12],
        snareSteps: [4, 12],
        hatSteps: [2, 6, 10, 14],
      },
      breakdance: {
        stepMs: 132,
        bass: [82.4, null, 82.4, null, 110, 98, null, 82.4, null, 123.5, 110, null, 98, null, 110, 123.5],
        lead: [329.6, null, 440, 493.9, null, 392, 329.6, null, 493.9, 587.3, null, 440, 392, null, 329.6, null],
        leadWave: 'square',
        kickSteps: [0, 3, 8, 10],
        snareSteps: [4, 12, 15],
        hatSteps: [0, 2, 4, 6, 8, 10, 12, 14],
      },
      salute: {
        stepMs: 142,
        bass: [130.8, null, 130.8, null, 164.8, null, 196, null, 146.8, null, 174.6, null, 196, null, 220, null],
        lead: [523.3, null, 659.3, null, 784, null, 1046.5, null, 880, null, 784, null, 659.3, null, 784, null],
        leadWave: 'sawtooth',
        kickSteps: [0, 6, 8, 12],
        snareSteps: [4, 12],
        hatSteps: [2, 4, 6, 10, 12, 14],
      },
    };

    const spec = tracks[emoteId];
    const playStep = () => {
      if (!this.ctx || this.muted || this.activeEmoteMusic !== emoteId) return;
      const now = this.ctx.currentTime;
      const step = this.emoteStep % 16;
      const v = this.emoteVolume;

      if (spec.kickSteps.includes(step)) {
        const kick = this.ctx.createOscillator();
        kick.type = 'sine';
        kick.frequency.setValueAtTime(145, now);
        kick.frequency.exponentialRampToValueAtTime(38, now + 0.11);
        const kGain = this.ctx.createGain();
        kGain.gain.setValueAtTime(0.28 * v, now);
        kGain.gain.exponentialRampToValueAtTime(0.001, now + 0.13);
        kick.connect(kGain);
        kGain.connect(this.out);
        kick.start(now);
        kick.stop(now + 0.14);
      }

      if (spec.snareSteps.includes(step) && this.noiseBuffer) {
        const sn = this.ctx.createBufferSource();
        sn.buffer = this.noiseBuffer;
        const sf = this.ctx.createBiquadFilter();
        sf.type = 'highpass';
        sf.frequency.value = 1300;
        const sGain = this.ctx.createGain();
        sGain.gain.setValueAtTime(0.14 * v, now);
        sGain.gain.exponentialRampToValueAtTime(0.001, now + 0.11);
        sn.connect(sf);
        sf.connect(sGain);
        sGain.connect(this.out);
        sn.start(now, 0.05, 0.12);
      }

      if (spec.hatSteps.includes(step) && this.noiseBuffer) {
        const hat = this.ctx.createBufferSource();
        hat.buffer = this.noiseBuffer;
        const hf = this.ctx.createBiquadFilter();
        hf.type = 'highpass';
        hf.frequency.value = 5400;
        const hGain = this.ctx.createGain();
        hGain.gain.setValueAtTime(0.055 * v, now);
        hGain.gain.exponentialRampToValueAtTime(0.001, now + 0.045);
        hat.connect(hf);
        hf.connect(hGain);
        hGain.connect(this.out);
        hat.start(now, 0.12, 0.05);
      }

      const bassNote = spec.bass[step];
      if (bassNote) {
        const bOsc = this.ctx.createOscillator();
        bOsc.type = 'sawtooth';
        bOsc.frequency.setValueAtTime(bassNote, now);
        const bf = this.ctx.createBiquadFilter();
        bf.type = 'lowpass';
        bf.frequency.setValueAtTime(620, now);
        bf.frequency.exponentialRampToValueAtTime(180, now + 0.14);
        const bGain = this.ctx.createGain();
        bGain.gain.setValueAtTime(0.14 * v, now);
        bGain.gain.exponentialRampToValueAtTime(0.001, now + 0.15);
        bOsc.connect(bf);
        bf.connect(bGain);
        bGain.connect(this.out);
        bOsc.start(now);
        bOsc.stop(now + 0.16);
      }

      const leadNote = spec.lead[step];
      if (leadNote) {
        const lOsc = this.ctx.createOscillator();
        lOsc.type = spec.leadWave;
        lOsc.frequency.setValueAtTime(leadNote, now);
        const lf = this.ctx.createBiquadFilter();
        lf.type = 'lowpass';
        lf.frequency.value = 2400;
        const lGain = this.ctx.createGain();
        lGain.gain.setValueAtTime(0.08 * v, now);
        lGain.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
        lOsc.connect(lf);
        lf.connect(lGain);
        lGain.connect(this.out);
        lOsc.start(now);
        lOsc.stop(now + 0.17);
      }

      this.emoteStep++;
    };

    playStep();
    this.emoteMusicTimer = window.setInterval(playStep, spec.stepMs);
  }

  public stopEmoteMusic(): void {
    this.activeEmoteMusic = null;
    if (this.emoteMusicTimer !== null) {
      clearInterval(this.emoteMusicTimer);
      this.emoteMusicTimer = null;
    }
  }

  public playHitMarker(headshot: boolean): void {
    if (!this.ctx || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(headshot ? 1280 : 840, now);
    osc.frequency.exponentialRampToValueAtTime(headshot ? 1760 : 620, now + 0.07);

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(headshot ? 0.16 : 0.1, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.085);

    osc.connect(gain);
    gain.connect(this.out);
    osc.start(now);
    osc.stop(now + 0.09);
  }

  public playPurchase(): void {
    if (!this.ctx || this.muted) return;
    const now = this.ctx.currentTime;
    [660, 880].forEach((freq, i) => {
      if (!this.ctx) return;
      const osc = this.ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, now + i * 0.06);
      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(0.09, now + i * 0.06);
      gain.gain.exponentialRampToValueAtTime(0.001, now + i * 0.06 + 0.09);
      osc.connect(gain);
      gain.connect(this.out);
      osc.start(now + i * 0.06);
      osc.stop(now + i * 0.06 + 0.1);
    });
  }

  public playBandage(): void {
    if (!this.ctx || !this.noiseBuffer || this.muted) return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 1800;
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.08, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.25);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.out);
    src.start(now, 0.4, 0.26);
  }

  public playJumpOrLand(isLand: boolean): void {
    if (!this.ctx || !this.noiseBuffer || this.muted) return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = isLand ? 380 : 650;

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(isLand ? 0.16 : 0.07, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + (isLand ? 0.18 : 0.1));

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.out);
    src.start(now, 0.2, 0.2);
  }

  public playGrapple(): void {
    if (!this.ctx || !this.noiseBuffer || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(340, now);
    osc.frequency.exponentialRampToValueAtTime(1180, now + 0.18);
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.14, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
    osc.connect(gain);
    gain.connect(this.out);
    osc.start(now);
    osc.stop(now + 0.25);

    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'highpass';
    filter.frequency.value = 1600;
    const nGain = this.ctx.createGain();
    nGain.gain.setValueAtTime(0.1, now);
    nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
    src.connect(filter);
    filter.connect(nGain);
    nGain.connect(this.out);
    src.start(now, 0.15, 0.18);
  }

  public playPickup(): void {
    if (!this.ctx || this.muted) return;
    const now = this.ctx.currentTime;
    [587, 880, 1174].forEach((freq, i) => {
      if (!this.ctx) return;
      const osc = this.ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + i * 0.05);
      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(0.09, now + i * 0.05);
      gain.gain.exponentialRampToValueAtTime(0.001, now + i * 0.05 + 0.11);
      osc.connect(gain);
      gain.connect(this.out);
      osc.start(now + i * 0.05);
      osc.stop(now + i * 0.05 + 0.12);
    });
  }
}
