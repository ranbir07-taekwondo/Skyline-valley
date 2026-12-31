
export class AudioEngine {
  constructor() {
    this.ctx = null;
    this.enabled = true;
    this.volume = 0.8;
    this.unlocked = false;
    this.master = null;
    this.limiter = null;
    this.layers = {};
    this.dopplerTimer = 3.2;
    this.hornTimer = 8.5;
    this.tapTimer = 0.6;
    this.lastSnapId = null;

    // Voice cap & cooldown tracking so rapid taps/drags never clip or distort
    this.activeVoices = 0;
    this.maxVoices = 12;
    this._cooldowns = {
      click: 0,
      hover: 0,
      snap: 0,
      drag: 0,
      rotate: 0,
      blocked: 0,
      place: 0,
      bulldoze: 0,
    };
    this._lastRoadDragStep = -1;
  }

  unlock() {
    if (this.unlocked) {
      if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
      return;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    try {
      this.ctx = new AC();
      this.limiter = this.ctx.createDynamicsCompressor();
      this.limiter.threshold.value = -10;
      this.limiter.knee.value = 18;
      this.limiter.ratio.value = 6;
      this.limiter.attack.value = 0.004;
      this.limiter.release.value = 0.14;

      this.master = this.ctx.createGain();
      this.master.gain.value = this.enabled ? this.volume : 0;
      this.master.connect(this.limiter).connect(this.ctx.destination);
      this._buildAmbientBeds();
      this.unlocked = true;
    } catch {
      this.unlocked = false;
    }
  }

  setEnabled(flag) {
    this.enabled = Boolean(flag);
    if (this.enabled && !this.unlocked) this.unlock();
    if (this.ctx && this.master) {
      this.master.gain.setTargetAtTime(this.enabled ? this.volume : 0, this.ctx.currentTime, 0.06);
    }
  }

  setVolume(val) {
    const clamped = Math.max(0, Math.min(1, Number.isFinite(val) ? val : 0.8));
    this.volume = clamped;
    if (this.ctx && this.master) {
      this.master.gain.setTargetAtTime(this.enabled ? clamped : 0, this.ctx.currentTime, 0.05);
    }
  }

  _canPlay(key, minGapMs = 28) {
    if (!this.unlocked || !this.enabled || !this.ctx || this.ctx.state !== 'running') return false;
    if (this.volume <= 0.005) return false;
    if (this.activeVoices >= this.maxVoices) return false;
    const nowMs = performance.now();
    if (nowMs - (this._cooldowns[key] || 0) < minGapMs) return false;
    this._cooldowns[key] = nowMs;
    return true;
  }

  _trackVoice(node) {
    this.activeVoices++;
    node.onended = () => {
      this.activeVoices = Math.max(0, this.activeVoices - 1);
    };
  }

  _makeNoiseBuffer(kind = 'pink', sec = 3.0) {
    const len = Math.floor(this.ctx.sampleRate * sec);
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const d = buf.getChannelData(0);
    if (kind === 'white') {
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    } else if (kind === 'brown') {
      let last = 0;
      for (let i = 0; i < len; i++) {
        last = (last + 0.02 * (Math.random() * 2 - 1)) / 1.02;
        d[i] = Math.max(-1, Math.min(1, last * 3.2));
      }
    } else {
      let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
      for (let i = 0; i < len; i++) {
        const w = Math.random() * 2 - 1;
        b0 = 0.99886 * b0 + w * 0.0555179;
        b1 = 0.99332 * b1 + w * 0.0750759;
        b2 = 0.96900 * b2 + w * 0.1538520;
        b3 = 0.86650 * b3 + w * 0.3104856;
        b4 = 0.55000 * b4 + w * 0.5329522;
        b5 = -0.7616 * b5 - w * 0.0168980;
        d[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362) * 0.095;
        b6 = w * 0.115926;
      }
    }
    return buf;
  }

  _loopNoise(buf, type, freq, q) {
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    src.loop = true;
    const flt = this.ctx.createBiquadFilter();
    flt.type = type;
    flt.frequency.value = freq;
    flt.Q.value = q;
    const g = this.ctx.createGain();
    g.gain.value = 0;
    src.connect(flt).connect(g).connect(this.master);
    src.start();
    return { src, flt, g };
  }

  _buildAmbientBeds() {
    const pink = this._makeNoiseBuffer('pink', 4.0);
    const brown = this._makeNoiseBuffer('brown', 4.0);
    this.whiteBuf = this._makeNoiseBuffer('white', 1.2);
    this.crumbleBuf = this._makeNoiseBuffer('brown', 1.0);

    // 1. High-altitude wind
    this.layers.wind = this._loopNoise(pink, 'bandpass', 360, 0.7);
    // 2. Road tire hum
    this.layers.road = this._loopNoise(brown, 'lowpass', 320, 0.9);
    // 3. District warm murmur / chatter
    this.layers.city = this._loopNoise(pink, 'bandpass', 620, 1.3);
    // 4. Rushing river water
    this.layers.river = this._loopNoise(pink, 'bandpass', 1050, 0.55);

    // 5. Calm warm ambient chord pad (C3 / G3 / D4)
    const padGain = this.ctx.createGain();
    padGain.gain.value = 0;
    const padFilter = this.ctx.createBiquadFilter();
    padFilter.type = 'lowpass';
    padFilter.frequency.value = 520;
    padFilter.connect(padGain).connect(this.master);
    [130.81, 196.0, 293.66].forEach((freq, idx) => {
      const osc = this.ctx.createOscillator();
      osc.type = idx === 0 ? 'sine' : 'triangle';
      osc.frequency.value = freq;
      osc.detune.value = (idx - 1) * 4.5;
      const og = this.ctx.createGain();
      og.gain.value = idx === 0 ? 0.04 : 0.02;
      osc.connect(og).connect(padFilter);
      osc.start();
    });
    this.layers.pad = { g: padGain, flt: padFilter };
  }

  update(dt, { alt = 90, roadDist = 120, bldDist = 120, riverDist = 120, constructing = false, speed = 1 }) {
    if (!this.unlocked || !this.ctx || !this.enabled || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    const altNorm = Math.max(0, Math.min(1, (alt - 22) / 140));
    const roadNear = Math.pow(Math.max(0, 1 - roadDist / 85), 1.6);
    const cityNear = Math.pow(Math.max(0, 1 - bldDist / 78), 1.5);
    const riverNear = Math.pow(Math.max(0, 1 - riverDist / 72), 1.5);

    this.layers.wind.g.gain.setTargetAtTime(0.014 + altNorm * 0.13, now, 0.18);
    this.layers.wind.flt.frequency.setTargetAtTime(260 + altNorm * 260 + Math.sin(now * 0.25) * 45, now, 0.3);

    this.layers.pad.g.gain.setTargetAtTime(0.05 + altNorm * 0.28, now, 0.5);
    this.layers.pad.flt.frequency.setTargetAtTime(420 + Math.sin(now * 0.18) * 140 + altNorm * 240, now, 0.4);

    const spdMul = speed > 0 ? 1 : 0.15;
    this.layers.road.g.gain.setTargetAtTime(roadNear * 0.2 * spdMul, now, 0.16);
    this.layers.road.flt.frequency.setTargetAtTime(210 + roadNear * 310, now, 0.2);

    this.layers.city.g.gain.setTargetAtTime(cityNear * 0.08, now, 0.22);
    this.layers.city.flt.frequency.setTargetAtTime(520 + Math.sin(now * 0.9) * 120, now, 0.2);

    this.layers.river.g.gain.setTargetAtTime(riverNear * 0.18, now, 0.18);
    this.layers.river.flt.frequency.setTargetAtTime(820 + riverNear * 480, now, 0.22);

    // Occasional Doppler vehicle pass near busy roads
    if (speed > 0 && roadNear > 0.28 && this.activeVoices < this.maxVoices - 3) {
      this.dopplerTimer -= dt;
      if (this.dopplerTimer <= 0) {
        this.dopplerTimer = 3.2 + Math.random() * 4.5;
        this._playDopplerPass(roadNear * 0.1);
      }
      this.hornTimer -= dt;
      if (this.hornTimer <= 0 && roadNear > 0.48) {
        this.hornTimer = 11 + Math.random() * 14;
        this._playCarHorn(roadNear * 0.04);
      }
    }

    // Rhythmic construction hammer taps near active sites
    if (speed > 0 && constructing && cityNear > 0.2 && this.activeVoices < this.maxVoices - 2) {
      this.tapTimer -= dt;
      if (this.tapTimer <= 0) {
        this.tapTimer = 0.28 + Math.random() * 0.44;
        this._playHammerTap(cityNear * 0.07);
      }
    }
  }

  _playDopplerPass(vol) {
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(142 + Math.random() * 28, now);
    osc.frequency.exponentialRampToValueAtTime(86 + Math.random() * 14, now + 0.85);
    const flt = this.ctx.createBiquadFilter();
    flt.type = 'bandpass';
    flt.frequency.setValueAtTime(520, now);
    flt.frequency.exponentialRampToValueAtTime(220, now + 0.85);
    flt.Q.value = 1.6;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, now);
    g.gain.exponentialRampToValueAtTime(vol, now + 0.26);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.9);
    osc.connect(flt).connect(g).connect(this.master);
    this._trackVoice(osc);
    osc.start(now);
    osc.stop(now + 0.94);
  }

  _playCarHorn(vol) {
    const now = this.ctx.currentTime;
    [0, 0.22].forEach((offset, idx) => {
      [415, 523].forEach((f) => {
        if (this.activeVoices >= this.maxVoices) return;
        const o = this.ctx.createOscillator();
        o.type = 'triangle';
        o.frequency.value = f;
        const g = this.ctx.createGain();
        const t = now + offset;
        g.gain.setValueAtTime(0.0001, t);
        g.gain.linearRampToValueAtTime(vol, t + 0.015);
        g.gain.exponentialRampToValueAtTime(0.0001, t + (idx === 0 ? 0.13 : 0.22));
        o.connect(g).connect(this.master);
        this._trackVoice(o);
        o.start(t); o.stop(t + 0.24);
      });
    });
  }

  _playHammerTap(vol) {
    const now = this.ctx.currentTime;
    const o = this.ctx.createOscillator();
    o.type = 'triangle';
    o.frequency.setValueAtTime(340 + Math.random() * 90, now);
    o.frequency.exponentialRampToValueAtTime(140, now + 0.045);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(vol, now);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.06);
    o.connect(g).connect(this.master);
    this._trackVoice(o);
    o.start(now); o.stop(now + 0.065);
  }

  // Soft mechanical tick on tab/category switch and button tap
  playClick() {
    if (!this._canPlay('click', 32)) return;
    const now = this.ctx.currentTime;
    const p = 0.96 + Math.random() * 0.08;
    const o = this.ctx.createOscillator();
    o.type = 'triangle';
    o.frequency.setValueAtTime(980 * p, now);
    o.frequency.exponentialRampToValueAtTime(420 * p, now + 0.022);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.062, now);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.028);
    o.connect(g).connect(this.master);
    this._trackVoice(o);
    o.start(now); o.stop(now + 0.032);
  }

  // Ultra-subtle mechanical hover tick (desktop pointers only)
  playHover() {
    if (!this._canPlay('hover', 65)) return;
    const now = this.ctx.currentTime;
    const o = this.ctx.createOscillator();
    o.type = 'sine';
    o.frequency.setValueAtTime(1240, now);
    o.frequency.exponentialRampToValueAtTime(860, now + 0.014);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.022, now);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.018);
    o.connect(g).connect(this.master);
    this._trackVoice(o);
    o.start(now); o.stop(now + 0.022);
  }

  // Crisp detent click when snapping road endpoints
  playSnap(nodeId = null) {
    if (nodeId !== null && nodeId === this.lastSnapId) return;
    this.lastSnapId = nodeId;
    if (!this._canPlay('snap', 48)) return;
    const now = this.ctx.currentTime;
    const p = 0.95 + Math.random() * 0.1;
    const o = this.ctx.createOscillator();
    o.type = 'triangle';
    o.frequency.setValueAtTime(1640 * p, now);
    o.frequency.exponentialRampToValueAtTime(780 * p, now + 0.028);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.105, now);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.038);
    o.connect(g).connect(this.master);
    this._trackVoice(o);
    o.start(now); o.stop(now + 0.042);
  }

  // Soft distance tick while dragging out a road segment
  playRoadDragTick(len) {
    const step = Math.floor(len / 14);
    if (step === this._lastRoadDragStep || step < 1) return;
    this._lastRoadDragStep = step;
    if (!this._canPlay('drag', 85)) return;
    const now = this.ctx.currentTime;
    const pitch = Math.min(1.45, 0.92 + step * 0.035);
    const o = this.ctx.createOscillator();
    o.type = 'sine';
    o.frequency.setValueAtTime(640 * pitch, now);
    o.frequency.exponentialRampToValueAtTime(380 * pitch, now + 0.018);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.036, now);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.022);
    o.connect(g).connect(this.master);
    this._trackVoice(o);
    o.start(now); o.stop(now + 0.026);
  }

  // Metallic detent click for 90° structure rotation
  playRotate() {
    if (!this._canPlay('rotate', 55)) return;
    const now = this.ctx.currentTime;
    const o = this.ctx.createOscillator();
    o.type = 'triangle';
    o.frequency.setValueAtTime(1120, now);
    o.frequency.exponentialRampToValueAtTime(1480, now + 0.024);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.068, now);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.038);
    o.connect(g).connect(this.master);
    this._trackVoice(o);
    o.start(now); o.stop(now + 0.044);
  }

  resetSnap() {
    this.lastSnapId = null;
    this._lastRoadDragStep = -1;
  }

  // Grounded low-end thud + subtle harmonic chime when placing a building
  playPlace() {
    if (!this._canPlay('place', 60)) return;
    const now = this.ctx.currentTime;
    const p = 0.94 + Math.random() * 0.12;

    // 1. Concrete impact thud
    const o = this.ctx.createOscillator();
    o.type = 'sine';
    o.frequency.setValueAtTime(138 * p, now);
    o.frequency.exponentialRampToValueAtTime(44 * p, now + 0.15);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.26, now);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.19);
    o.connect(g).connect(this.master);
    this._trackVoice(o);
    o.start(now); o.stop(now + 0.21);

    // 2. Short surface knock
    if (this.whiteBuf && this.activeVoices < this.maxVoices) {
      const ns = this.ctx.createBufferSource();
      ns.buffer = this.whiteBuf;
      const flt = this.ctx.createBiquadFilter();
      flt.type = 'lowpass';
      flt.frequency.value = 620;
      const ng = this.ctx.createGain();
      ng.gain.setValueAtTime(0.075, now);
      ng.gain.exponentialRampToValueAtTime(0.0001, now + 0.075);
      ns.connect(flt).connect(ng).connect(this.master);
      this._trackVoice(ns);
      ns.start(now); ns.stop(now + 0.085);
    }

    // 3. Subtle placement confirmation chime
    if (this.activeVoices < this.maxVoices) {
      const ch = this.ctx.createOscillator();
      ch.type = 'sine';
      ch.frequency.setValueAtTime(587.33 * p, now + 0.025);
      const cg = this.ctx.createGain();
      cg.gain.setValueAtTime(0.0001, now + 0.02);
      cg.gain.linearRampToValueAtTime(0.045, now + 0.036);
      cg.gain.exponentialRampToValueAtTime(0.0001, now + 0.24);
      ch.connect(cg).connect(this.master);
      this._trackVoice(ch);
      ch.start(now + 0.02); ch.stop(now + 0.26);
    }
  }

  // Low short muted buzz when placement is blocked / overlapping
  playBlocked() {
    if (!this._canPlay('blocked', 170)) return;
    const now = this.ctx.currentTime;
    const flt = this.ctx.createBiquadFilter();
    flt.type = 'lowpass';
    flt.frequency.value = 420;
    flt.connect(this.master);

    [0, 0.075].forEach((offset, idx) => {
      if (this.activeVoices >= this.maxVoices) return;
      const t = now + offset;
      const o = this.ctx.createOscillator();
      o.type = 'sawtooth';
      o.frequency.setValueAtTime(idx === 0 ? 116 : 92, t);
      o.frequency.exponentialRampToValueAtTime(idx === 0 ? 96 : 74, t + 0.055);
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(0.11, t + 0.008);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.062);
      o.connect(g).connect(flt);
      this._trackVoice(o);
      o.start(t); o.stop(t + 0.068);
    });
  }

  // Crunchy filtered noise burst on bulldoze / demolish
  playBulldoze() {
    if (!this._canPlay('bulldoze', 75)) return;
    const now = this.ctx.currentTime;
    const p = 0.92 + Math.random() * 0.16;

    if (this.whiteBuf) {
      const ns = this.ctx.createBufferSource();
      ns.buffer = this.whiteBuf;
      const flt = this.ctx.createBiquadFilter();
      flt.type = 'bandpass';
      flt.frequency.setValueAtTime(1450 * p, now);
      flt.frequency.exponentialRampToValueAtTime(190 * p, now + 0.32);
      flt.Q.value = 0.9;
      const ng = this.ctx.createGain();
      ng.gain.setValueAtTime(0.24, now);
      ng.gain.exponentialRampToValueAtTime(0.0001, now + 0.36);
      ns.connect(flt).connect(ng).connect(this.master);
      this._trackVoice(ns);
      ns.start(now); ns.stop(now + 0.38);
    }
    if (this.crumbleBuf && this.activeVoices < this.maxVoices) {
      const cb = this.ctx.createBufferSource();
      cb.buffer = this.crumbleBuf;
      const flt = this.ctx.createBiquadFilter();
      flt.type = 'lowpass';
      flt.frequency.setValueAtTime(480 * p, now);
      flt.frequency.exponentialRampToValueAtTime(120 * p, now + 0.28);
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.2, now);
      g.gain.exponentialRampToValueAtTime(0.0001, now + 0.32);
      cb.connect(flt).connect(g).connect(this.master);
      this._trackVoice(cb);
      cb.start(now); cb.stop(now + 0.34);
    }
    if (this.activeVoices < this.maxVoices) {
      const o = this.ctx.createOscillator();
      o.type = 'triangle';
      o.frequency.setValueAtTime(88 * p, now);
      o.frequency.exponentialRampToValueAtTime(32 * p, now + 0.22);
      const og = this.ctx.createGain();
      og.gain.setValueAtTime(0.14, now);
      og.gain.exponentialRampToValueAtTime(0.0001, now + 0.24);
      o.connect(og).connect(this.master);
      this._trackVoice(o);
      o.start(now); o.stop(now + 0.26);
    }
  }

  // Subtle rising chord on building upgrade / milestone chime
  playUpgrade() {
    this.playChime(true);
  }

  playChime(big = false) {
    if (!this._canPlay('click', 35)) return;
    const now = this.ctx.currentTime;
    const notes = big ? [523.25, 659.25, 783.99, 987.77] : [523.25, 659.25, 783.99];
    notes.forEach((f, i) => {
      if (this.activeVoices >= this.maxVoices) return;
      const t = now + i * (big ? 0.068 : 0.082);
      const o = this.ctx.createOscillator();
      o.type = 'triangle';
      o.frequency.value = f;
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(big ? 0.095 : 0.068, t + 0.016);
      g.gain.exponentialRampToValueAtTime(0.0001, t + (big ? 0.56 : 0.42));
      o.connect(g).connect(this.master);
      this._trackVoice(o);
      o.start(t); o.stop(t + (big ? 0.58 : 0.44));
    });
  }
}
