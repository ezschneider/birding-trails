const KEY = 'birding-trails.sound';

/** @returns {boolean} persisted sound preference (default on). */
export function getSoundPref() {
  try { return localStorage.getItem(KEY) !== 'off'; } catch { return true; }
}
function saveSoundPref(on) {
  try { localStorage.setItem(KEY, on ? 'on' : 'off'); } catch { /* storage unavailable */ }
}

const rnd = (a, b) => a + Math.random() * (b - a);
const smooth = (a, b, v) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };

/** Looping stereo-less noise buffer (white, or brown-ish when `brown`). */
function noiseBuffer(ctx, seconds, brown) {
  const n = Math.floor(ctx.sampleRate * seconds);
  const buf = ctx.createBuffer(1, n, ctx.sampleRate);
  const d = buf.getChannelData(0);
  let last = 0;
  for (let i = 0; i < n; i++) {
    const w = Math.random() * 2 - 1;
    if (brown) { last = (last + 0.04 * w) / 1.04; d[i] = last * 3.2; } else d[i] = w;
  }
  return buf;
}

/**
 * Synthesised ambience driven by a data preset (see the trail's audio.js) plus spatialised bird songs for
 * stations whose `songs/<song>` file exists. Nothing starts before `start()` (call it from a user gesture).
 * Per-frame `update` is allocation-free.
 * @param {{
 *  preset?: object, trailId: string, terrain?: {water?: {bodies?: any[]}},
 *  stations?: import('../gallery/placement.js').Station[]
 * }} o
 */
export function createAudio({ preset = {}, trailId, terrain, stations = [] }) {
  const P = {
    master: 0.8,
    wind: { level: 0.22, lowpass: [380, 1300], gustSpeed: 0.11 },
    stream: { level: 0.5, maxDistance: 20, freq: 1900 },
    insects: { cicada: { level: 0.035, freq: 4300, rate: 34 }, crickets: { level: 0.05, freq: 5200, gap: [0.5, 2.2] } },
    chirps: { level: 0.1, interval: [5, 14], freq: [2200, 5600] },
    songs: { range: 25, gap: [6, 16], gain: 1.2, preload: 45 },
    ...preset,
  };
  let enabled = getSoundPref();
  let ctx = null, master = null, started = false, disposed = false;
  let windFilter, windGain, streamGain, cicadaGain, cricketGain;
  let ctlTimer = 0, tClock = 0, nextChirp = 2, nextCricket = 0, streamLevel = 0, streamTimer = 0;
  const wps = []; // water polyline vertices (x, z pairs)
  for (const b of terrain?.water?.bodies ?? []) {
    const pl = b.polyline;
    if (pl) for (let i = 0; i < pl.count; i++) wps.push(pl.x[i], pl.z[i]);
  }
  const songs = []; // per station with a song: state
  const baseUrl = import.meta.env.BASE_URL + `trails/${trailId}/songs/`;

  function waterDistance(x, z) {
    let m = Infinity;
    for (let i = 0; i < wps.length; i += 2) {
      const dx = wps[i] - x, dz = wps[i + 1] - z, d = dx * dx + dz * dz;
      if (d < m) m = d;
    }
    return Math.sqrt(m);
  }

  function build() {
    ctx = new (window.AudioContext || window.webkitAudioContext)();
    master = ctx.createGain();
    master.gain.value = enabled ? P.master : 0;
    master.connect(ctx.destination);
    const white = noiseBuffer(ctx, 3, false), brown = noiseBuffer(ctx, 4, true);
    const loop = (buf) => { const s = ctx.createBufferSource(); s.buffer = buf; s.loop = true; s.start(); return s; };

    // Wind in leaves: brown noise through a moving low-pass.
    windFilter = ctx.createBiquadFilter(); windFilter.type = 'lowpass'; windFilter.frequency.value = P.wind.lowpass[0]; windFilter.Q.value = 0.6;
    windGain = ctx.createGain(); windGain.gain.value = 0;
    loop(brown).connect(windFilter); windFilter.connect(windGain); windGain.connect(master);
    // A faint leafy rustle on top (high-passed white noise).
    const rustle = ctx.createBiquadFilter(); rustle.type = 'bandpass'; rustle.frequency.value = 3200; rustle.Q.value = 0.5;
    const rustleGain = ctx.createGain(); rustleGain.gain.value = P.wind.level * 0.05;
    loop(white).connect(rustle); rustle.connect(rustleGain); rustleGain.connect(windGain);

    // Stream: band-passed noise, level follows the distance to the water.
    const sBand = ctx.createBiquadFilter(); sBand.type = 'bandpass'; sBand.frequency.value = P.stream.freq; sBand.Q.value = 0.55;
    const sLow = ctx.createBiquadFilter(); sLow.type = 'highpass'; sLow.frequency.value = 500;
    streamGain = ctx.createGain(); streamGain.gain.value = 0;
    loop(white).connect(sBand); sBand.connect(sLow); sLow.connect(streamGain); streamGain.connect(master);

    // Cicadas: buzzing carrier, amplitude-modulated by a fast LFO and a slow swell.
    const c = P.insects.cicada;
    const car = ctx.createOscillator(); car.type = 'sawtooth'; car.frequency.value = c.freq;
    const cBand = ctx.createBiquadFilter(); cBand.type = 'bandpass'; cBand.frequency.value = c.freq; cBand.Q.value = 4;
    const am = ctx.createGain(); am.gain.value = 0.5;
    const lfo = ctx.createOscillator(); lfo.frequency.value = c.rate;
    const lfoDepth = ctx.createGain(); lfoDepth.gain.value = 0.5;
    lfo.connect(lfoDepth); lfoDepth.connect(am.gain);
    cicadaGain = ctx.createGain(); cicadaGain.gain.value = 0;
    car.connect(cBand); cBand.connect(am); am.connect(cicadaGain); cicadaGain.connect(master);
    car.start(); lfo.start();

    // Crickets: sine pulses scheduled in bursts.
    const cr = ctx.createOscillator(); cr.type = 'sine'; cr.frequency.value = P.insects.crickets.freq;
    cricketGain = ctx.createGain(); cricketGain.gain.value = 0;
    cr.connect(cricketGain); cricketGain.connect(master); cr.start();
    nextCricket = ctx.currentTime + 1;

    for (const st of stations) if (st.bird.song) songs.push({ st, state: 'idle', buffer: null, next: 0, panner: null, gain: null });
  }

  function cricketBurst(now) {
    const g = cricketGain.gain, lvl = P.insects.crickets.level * (0.6 + Math.random() * 0.4);
    const pulses = 3 + Math.floor(Math.random() * 3);
    let t = now;
    for (let i = 0; i < pulses; i++) {
      g.setValueAtTime(0, t); g.linearRampToValueAtTime(lvl, t + 0.008); g.linearRampToValueAtTime(0, t + 0.03);
      t += 0.055;
    }
    return t;
  }

  function chirp(now) {
    const [f0, f1] = P.chirps.freq;
    const base = rnd(f0, f1), notes = 2 + Math.floor(Math.random() * 4), pan = ctx.createStereoPanner();
    pan.pan.value = rnd(-0.9, 0.9);
    const g = ctx.createGain(); g.gain.value = 0;
    const o = ctx.createOscillator(); o.type = 'sine';
    o.connect(g); g.connect(pan); pan.connect(master);
    let t = now;
    const dir = Math.random() < 0.5 ? 1 : -1;
    o.frequency.setValueAtTime(base, t);
    for (let i = 0; i < notes; i++) {
      const lvl = P.chirps.level * rnd(0.5, 1), len = rnd(0.07, 0.16);
      o.frequency.setValueAtTime(base * (1 + 0.04 * i * dir), t);
      o.frequency.exponentialRampToValueAtTime(base * (1 + dir * rnd(0.15, 0.4)), t + len);
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(lvl, t + 0.015); g.gain.linearRampToValueAtTime(0, t + len);
      t += len + rnd(0.05, 0.14);
    }
    o.start(now); o.stop(t + 0.1);
    o.onended = () => { o.disconnect(); g.disconnect(); pan.disconnect(); };
    return t;
  }

  /** Checks (once) whether the station's song file exists and decodes it. Silent when missing. */
  async function loadSong(sg) {
    sg.state = 'loading';
    try {
      const url = baseUrl + sg.st.bird.song;
      const head = await fetch(url, { method: 'HEAD' });
      const type = head.headers.get('content-type') || '';
      if (!head.ok || type.includes('text/html')) { sg.state = 'missing'; return; }
      const res = await fetch(url);
      const data = await res.arrayBuffer();
      if (disposed) return;
      sg.buffer = await ctx.decodeAudioData(data);
      sg.panner = new PannerNode(ctx, {
        panningModel: 'HRTF', distanceModel: 'linear', refDistance: 2, maxDistance: P.songs.range, rolloffFactor: 1,
        positionX: sg.st.x, positionY: sg.st.centerY, positionZ: sg.st.z,
      });
      sg.gain = ctx.createGain(); sg.gain.gain.value = P.songs.gain;
      sg.gain.connect(sg.panner); sg.panner.connect(master);
      sg.state = 'ready'; sg.next = ctx.currentTime + rnd(0.5, 2);
    } catch { sg.state = 'missing'; }
  }

  function updateSongs(cx, cz) {
    for (let i = 0; i < songs.length; i++) {
      const sg = songs[i];
      if (sg.state === 'missing') continue;
      const d = Math.hypot(cx - sg.st.x, cz - sg.st.z);
      if (sg.state === 'idle') { if (d < P.songs.preload) loadSong(sg); continue; }
      if (sg.state === 'ready' && d < P.songs.range && ctx.currentTime >= sg.next) {
        const src = ctx.createBufferSource();
        src.buffer = sg.buffer;
        src.connect(sg.gain);
        sg.state = 'playing';
        src.onended = () => { sg.state = 'ready'; sg.next = ctx.currentTime + rnd(P.songs.gap[0], P.songs.gap[1]); };
        src.start();
      }
    }
  }

  const api = {
    get enabled() { return enabled; },
    get started() { return started; },
    /** Creates / resumes the audio context. Call from a user gesture. */
    start() {
      if (disposed) return;
      if (!ctx) { try { build(); } catch { return; } }
      if (enabled && ctx.state === 'suspended') ctx.resume();
      started = true;
    },
    /** Starts (if needed) and fades the master level in from silence (map dive). @param {number} [seconds=2] */
    fadeIn(seconds = 2) {
      api.start();
      if (!ctx || !enabled) return;
      const now = ctx.currentTime;
      master.gain.cancelScheduledValues(now);
      master.gain.setValueAtTime(0, now);
      master.gain.linearRampToValueAtTime(P.master, now + seconds);
    },
    /** @param {boolean} on persisted */
    setEnabled(on) {
      enabled = on;
      saveSoundPref(on);
      if (!ctx) { if (on) api.start(); return; }
      master.gain.setTargetAtTime(on ? P.master : 0, ctx.currentTime, 0.15);
      if (on && ctx.state === 'suspended') ctx.resume();
    },
    /** @param {number} dt @param {number} elapsed @param {import('three').Camera} camera */
    update(dt, elapsed, camera) {
      if (!ctx || !enabled || ctx.state !== 'running') return;
      const now = ctx.currentTime, e = camera.matrixWorld.elements, p = camera.position;
      const L = ctx.listener;
      if (L.positionX) {
        L.positionX.value = p.x; L.positionY.value = p.y; L.positionZ.value = p.z;
        L.forwardX.value = -e[8]; L.forwardY.value = -e[9]; L.forwardZ.value = -e[10];
        L.upX.value = e[4]; L.upY.value = e[5]; L.upZ.value = e[6];
      }
      tClock += dt;
      ctlTimer -= dt;
      const ctl = ctlTimer <= 0;
      if (ctl) ctlTimer = 0.1;
      // Wind: slow incommensurate gusts.
      const g = 0.5 + 0.5 * Math.sin(tClock * P.wind.gustSpeed * 6.28) * Math.sin(tClock * P.wind.gustSpeed * 2.3 + 1.3);
      if (ctl) windGain.gain.setTargetAtTime(P.wind.level * (0.45 + 0.55 * g), now, 0.5);
      if (ctl) windFilter.frequency.setTargetAtTime(P.wind.lowpass[0] + (P.wind.lowpass[1] - P.wind.lowpass[0]) * g, now, 0.5);
      // Stream level from the distance to the water (sampled a few times a second).
      streamTimer -= dt;
      if (streamTimer <= 0 && wps.length) {
        streamTimer = 0.2;
        streamLevel = 1 - smooth(1.5, P.stream.maxDistance, waterDistance(p.x, p.z));
        streamGain.gain.setTargetAtTime(P.stream.level * streamLevel * streamLevel, now, 0.3);
      }
      // Insects: constant bed with slow swells.
      if (ctl) cicadaGain.gain.setTargetAtTime(P.insects.cicada.level * (0.55 + 0.45 * Math.sin(tClock * 0.07 + 2)), now, 0.8);
      if (now >= nextCricket) { const end = cricketBurst(now); nextCricket = end + rnd(P.insects.crickets.gap[0], P.insects.crickets.gap[1]); }
      if (tClock >= nextChirp) { chirp(now); nextChirp = tClock + rnd(P.chirps.interval[0], P.chirps.interval[1]); }
      updateSongs(p.x, p.z);
    },
    dispose() {
      disposed = true;
      ctx?.close?.();
      ctx = null;
    },
  };
  return api;
}
