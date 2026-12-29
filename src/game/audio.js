// Lightweight WebAudio engine: synthesized cues only, no external files.
export class AudioEngine {
  constructor() {
    this.ctx = null;
    this.enabled = true;
    this.master = null;
    this.heartbeatTimer = 0;
    this.ambientNodes = null;
    this.lastHeartbeat = 0;
    this.listenerPosition = { x: 0, y: 0 };
  }

  init() {
    if (typeof window === "undefined") return;
    if (this.ctx) {
      if (this.ctx.state === "suspended") this.ctx.resume().catch(() => {});
      this.ensureRecordingStream();
      return;
    }
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      this.ctx = new AC();
      this.master = this.ctx.createGain();
      this.master.gain.value = this.enabled ? 0.5 : 0;
      this.master.connect(this.ctx.destination);
      this.ensureRecordingStream();
    } catch (e) {
      this.ctx = null;
    }
  }

  ensureRecordingStream() {
    if (typeof window === "undefined" || !window.__NIGHTFALL_CI__ || !this.ctx || !this.master || !this.ctx.createMediaStreamDestination) return;
    if (!this.recordingDestination) {
      this.recordingDestination = this.ctx.createMediaStreamDestination();
      this.master.connect(this.recordingDestination);
    }
    window.__NIGHTFALL_AUDIO_STREAM__ = this.recordingDestination.stream;
    window.__NIGHTFALL_AUDIO_RESUME__ = async () => {
      if (this.ctx && this.ctx.state !== "running") await this.ctx.resume();
      this.ensureRecordingStream();
      window.__NIGHTFALL_AUDIO_CONTEXT_STATE__ = this.ctx?.state || "unavailable";
      return window.__NIGHTFALL_AUDIO_CONTEXT_STATE__;
    };
    window.__NIGHTFALL_AUDIO_CONTEXT_STATE__ = this.ctx.state;
  }

  setListenerPosition(x, y) {
    this.listenerPosition.x = x; this.listenerPosition.y = y;
  }

  _spatialOutput(source, x, y, volume) {
    if (!this.ctx || !this.master) return null;
    const dx = x - this.listenerPosition.x, dy = y - this.listenerPosition.y;
    const distance = Math.hypot(dx, dy), attenuation = Math.max(0, 1 - distance / 1500) ** 2;
    const gain = this.ctx.createGain(); gain.gain.value = volume * attenuation;
    const pan = this.ctx.createStereoPanner ? this.ctx.createStereoPanner() : null;
    source.connect(gain);
    if (pan) { pan.pan.value = Math.max(-1, Math.min(1, dx / 620)); gain.connect(pan); pan.connect(this.master); }
    else gain.connect(this.master);
    return gain;
  }

  audibleAt(x,y,range=750){return Math.hypot(x-this.listenerPosition.x,y-this.listenerPosition.y)<range;}

  toneAt(freq, dur, type, vol, slideTo, x, y) {
    if (!this.ctx || !this.enabled) return;
    try {
      const t = this.ctx.currentTime, osc = this.ctx.createOscillator();
      osc.type = type; osc.frequency.setValueAtTime(freq, t);
      if (slideTo) osc.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), t + dur);
      const out = this._spatialOutput(osc, x, y, vol);
      if (out) {
        const peak = out.gain.value;
        out.gain.setValueAtTime(0.0001, t);
        out.gain.exponentialRampToValueAtTime(Math.max(0.0001, peak), t + 0.02);
        out.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      }
      osc.start(t); osc.stop(t + dur + 0.02);
    } catch (e) {}
  }

  noiseAt(dur, vol, filterFreq, x, y) {
    if (!this.ctx || !this.enabled) return;
    try {
      const t = this.ctx.currentTime, len = Math.floor(this.ctx.sampleRate * dur);
      const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate), data = buf.getChannelData(0);
      for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
      const src = this.ctx.createBufferSource(), filter = this.ctx.createBiquadFilter();
      src.buffer = buf; filter.type = "lowpass"; filter.frequency.value = filterFreq;
      src.connect(filter); this._spatialOutput(filter, x, y, vol); src.start(t);
    } catch (e) {}
  }

  gateOpeningAt(x, y) {
    this.toneAt(118, 0.34, "sawtooth", 0.16, 72, x, y);
    this.noiseAt(0.32, 0.13, 520, x, y);
  }

  gateOpenedAt(x, y) {
    this.toneAt(330, 0.16, "triangle", 0.2, null, x, y);
    this.toneAt(495, 0.25, "triangle", 0.18, null, x, y);
    this.toneAt(660, 0.32, "triangle", 0.18, null, x, y);
  }

  setEnabled(on) {
    this.enabled = on;
    if (this.master) this.master.gain.value = on ? 0.5 : 0;
    if (!on) this.stopAmbient();
  }

  tone(freq, dur, type = "sine", vol = 0.2, slideTo = null) {
    if (!this.ctx || !this.enabled) return;
    try {
      const t = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, t);
      if (slideTo) osc.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), t + dur);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(vol, t + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      osc.connect(g);
      g.connect(this.master);
      osc.start(t);
      osc.stop(t + dur + 0.02);
    } catch (e) {
      // ignore audio failures
    }
  }

  noise(dur, vol = 0.15, filterFreq = 800) {
    if (!this.ctx || !this.enabled) return;
    try {
      const t = this.ctx.currentTime;
      const len = Math.floor(this.ctx.sampleRate * dur);
      const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
      const src = this.ctx.createBufferSource();
      src.buffer = buf;
      const f = this.ctx.createBiquadFilter();
      f.type = "lowpass";
      f.frequency.value = filterFreq;
      const g = this.ctx.createGain();
      g.gain.value = vol;
      src.connect(f);
      f.connect(g);
      g.connect(this.master);
      src.start(t);
    } catch (e) {
      // ignore
    }
  }

  click() {
    this.tone(520, 0.05, "square", 0.08);
  }
  uiConfirm() {
    this.tone(440, 0.08, "triangle", 0.14);
    setTimeout(() => this.tone(660, 0.12, "triangle", 0.14), 70);
  }
  skillCheckStart() {
    this.tone(880, 0.12, "triangle", 0.18);
  }
  skillSuccess() {
    this.tone(660, 0.08, "triangle", 0.2);
    setTimeout(() => this.tone(990, 0.14, "triangle", 0.2), 70);
  }
  skillFail() {
    this.tone(220, 0.35, "sawtooth", 0.22, 70);
    this.noise(0.35, 0.2, 900);
  }
  genComplete() {
    this.tone(392, 0.12, "triangle", 0.2);
    setTimeout(() => this.tone(523, 0.12, "triangle", 0.2), 110);
    setTimeout(() => this.tone(784, 0.22, "triangle", 0.22), 220);
  }
  hit(x,y) {
    if(Number.isFinite(x)&&Number.isFinite(y)){
      if(!this.audibleAt(x,y))return;
      this.toneAt(140,.18,"sawtooth",.28,60,x,y);
      this.noiseAt(.18,.25,600,x,y);return;
    }
    this.tone(140, 0.18, "sawtooth", 0.28, 60);
    this.noise(0.18, 0.25, 600);
  }
  attackWhoosh() {
    this.noise(0.16, 0.16, 1500);
  }
  hook() {
    this.tone(180, 0.4, "sawtooth", 0.22, 80);
    this.noise(0.3, 0.2, 500);
  }
  palletDrop(x,y) {
    if(Number.isFinite(x)&&Number.isFinite(y)){
      if(!this.audibleAt(x,y,1000))return;
      this.noiseAt(.22,.28,420,x,y);this.toneAt(110,.18,"square",.16,null,x,y);return;
    }
    this.noise(0.22, 0.28, 420);
    this.tone(110, 0.18, "square", 0.16);
  }
  palletBreak(x,y) {
    if(Number.isFinite(x)&&Number.isFinite(y)){
      if(!this.audibleAt(x,y,1000))return;
      this.noiseAt(.35,.3,700,x,y);this.toneAt(90,.25,"square",.2,50,x,y);return;
    }
    this.noise(0.35, 0.3, 700);
    this.tone(90, 0.25, "square", 0.2, 50);
  }
  vault(x,y) {
    if(Number.isFinite(x)&&Number.isFinite(y)){
      if(this.audibleAt(x,y,550))this.noiseAt(.16,.14,1100,x,y);
      return;
    }
    this.noise(0.16, 0.14, 1100);
  }
  lockerAt(x,y){
    if(!this.audibleAt(x,y,420))return;
    this.noiseAt(.16,.10,850,x,y);
    this.toneAt(310,.07,"triangle",.065,210,x,y);
  }
  generatorKickAt(x,y){
    if(!this.audibleAt(x,y,900))return;
    this.noiseAt(.25,.18,1250,x,y);
    this.toneAt(165,.28,"sawtooth",.13,55,x,y);
  }
  footstepAt(x,y,kind,running,local){
    if(!this.audibleAt(x,y,kind==="killer"?460:running?360:190))return;
    const volume=(kind==="killer"?.12:running?.085:.042)*(local?.55:1);
    this.noiseAt(kind==="killer"?.12:.075,volume,kind==="killer"?340:running?660:470,x,y);
  }
  // Integrate distance instead of using frame-count timers. Ignore teleports,
  // animations and inactive actors, and never emit catch-up bursts.
  updateFootsteps(actors,listener,dt,time=0){
    if(!this.ctx||!this.enabled||!listener)return;
    this.steps ||= new Map();
    const active=new Set();
    for(const a of actors){
      active.add(a.id);
      const last=this.steps.get(a.id);this.steps.set(a.id,{x:a.x,y:a.y,travel:last?.travel||0});
      const record=this.steps.get(a.id);
      const mobile=a.kind==="killer"?!["stunned","vaulting"].includes(a.status):["healthy","injured"].includes(a.status);
      if(!last||!mobile||a.vault||a.inLockerId||a.action||(a.pinnedUntil||0)>time){record.travel=0;continue;}
      const moved=Math.hypot(a.x-last.x,a.y-last.y);
      if(moved>80||moved<.1){record.travel=0;continue;}
      const running=moved/Math.max(dt,.001)>105;
      record.travel+=moved;
      const stride=a.kind==="killer"?52:running?47:38;
      if(record.travel>=stride){record.travel%=stride;this.footstepAt(a.x,a.y,a.kind,running,a.id===listener.id);}
    }
    for(const id of this.steps.keys())if(!active.has(id))this.steps.delete(id);
  }
  trapSnap() {
    this.tone(320, 0.06, "square", 0.22, 90);
    this.noise(0.2, 0.26, 1400);
  }
  stun() {
    this.tone(520, 0.25, "sine", 0.18, 180);
  }
  hookStruggle() {
    this.tone(300, 0.06, "square", 0.12);
  }
  sacrifice() {
    this.tone(120, 0.7, "sawtooth", 0.26, 40);
    this.noise(0.6, 0.2, 400);
  }
  escape() {
    this.tone(440, 0.1, "triangle", 0.2);
    setTimeout(() => this.tone(660, 0.1, "triangle", 0.2), 100);
    setTimeout(() => this.tone(880, 0.25, "triangle", 0.22), 200);
  }
  gatePowered() {
    this.tone(330, 0.2, "triangle", 0.2);
    setTimeout(() => this.tone(495, 0.3, "triangle", 0.2), 180);
  }
  heartbeat(intensity) {
    if (!this.ctx || !this.enabled) return;
    const now = performance.now();
    const interval = 900 - Math.min(1, intensity) * 520;
    if (now - this.lastHeartbeat < interval) return;
    this.lastHeartbeat = now;
    const vol = 0.08 + Math.min(1, intensity) * 0.22;
    this.tone(62, 0.12, "sine", vol, 45);
    setTimeout(() => this.tone(54, 0.14, "sine", vol * 0.8, 40), 140);
  }

  startAmbient() {
    if (!this.ctx || !this.enabled || this.ambientNodes) return;
    try {
      const t = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      osc.type = "sine";
      osc.frequency.value = 55;
      const osc2 = this.ctx.createOscillator();
      osc2.type = "sine";
      osc2.frequency.value = 82.5;
      const g = this.ctx.createGain();
      g.gain.value = 0.035;
      const lfo = this.ctx.createOscillator();
      lfo.frequency.value = 0.12;
      const lfoGain = this.ctx.createGain();
      lfoGain.gain.value = 0.02;
      lfo.connect(lfoGain);
      lfoGain.connect(g.gain);
      osc.connect(g);
      osc2.connect(g);
      g.connect(this.master);
      osc.start(t);
      osc2.start(t);
      lfo.start(t);
      this.ambientNodes = { osc, osc2, g, lfo };
    } catch (e) {
      this.ambientNodes = null;
    }
  }

  stopAmbient() {
    if (!this.ambientNodes) return;
    try {
      const { osc, osc2, g, lfo } = this.ambientNodes;
      osc.stop();
      osc2.stop();
      lfo.stop();
      g.disconnect();
    } catch (e) {
      // ignore
    }
    this.ambientNodes = null;
  }

  dispose() {
    this.stopAmbient();
    this.recordingDestination = null;
    this.steps?.clear();
    if (this.ctx) {
      try {
        this.ctx.close();
      } catch (e) {
        // ignore
      }
      this.ctx = null;
    }
  }
}