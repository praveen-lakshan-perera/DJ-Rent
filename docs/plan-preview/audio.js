// Synthesised show audio, so the preview needs no music files or licences.
export function createAudio() {
  let ctx, out, noise, timer, next = 0, stepN = 0, t0 = 0, on = false;
  const S = 60 / 124 / 4;
  function init() {
    if (ctx) return ctx.resume();
    ctx = new (window.AudioContext || window.webkitAudioContext)();
    const comp = ctx.createDynamicsCompressor();
    out = ctx.createGain(); out.gain.value = 0.5; out.connect(comp).connect(ctx.destination);
    noise = ctx.createBuffer(1, ctx.sampleRate * 3, ctx.sampleRate);
    const d = noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  const env = (t, a, dur, peak) => { const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(peak, t + a); g.gain.exponentialRampToValueAtTime(0.0001, t + dur); g.connect(out); return g; };
  function tone(t, f, dur, peak, type = 'sine', to, cut) { const o = ctx.createOscillator(), g = env(t, 0.006, dur, peak); o.type = type; o.frequency.setValueAtTime(f, t); if (to) o.frequency.exponentialRampToValueAtTime(to, t + dur * 0.6); if (cut) { const l = ctx.createBiquadFilter(); l.frequency.value = cut; o.connect(l).connect(g); } else o.connect(g); o.start(t); o.stop(t + dur + 0.02); }
  function hiss(t, dur, peak, type, f, attack = 0.002, to) { const s = ctx.createBufferSource(), b = ctx.createBiquadFilter(); s.buffer = noise; b.type = type; b.frequency.setValueAtTime(f, t); if (to) b.frequency.exponentialRampToValueAtTime(to, t + dur); s.connect(b).connect(env(t, attack, dur, peak)); s.start(t, Math.random()); s.stop(t + dur + 0.02); }
  const roots = [55, 55, 43.65, 49], chords = [[220, 261.6, 329.6], [220, 261.6, 329.6], [174.6, 220, 261.6], [196, 246.9, 293.7]];
  function schedule() {
    while (next < ctx.currentTime + 0.15) {
      const i = stepN % 16, bar = (stepN >> 4) % 4;
      if (i % 4 === 0) tone(next, 145, 0.32, 0.95, 'sine', 42);
      if (i % 4 === 2) hiss(next, 0.09, 0.2, 'highpass', 7500);
      if (i % 8 === 4) hiss(next, 0.17, 0.28, 'bandpass', 1700);
      if (i % 4 !== 0) tone(next, roots[bar], 0.14, 0.34, 'sawtooth', 0, 320);
      if ([0, 3, 6, 10].includes(i)) for (const f of chords[bar]) tone(next, f * 2, 0.24, 0.045, 'sawtooth', 0, 1900);
      next += S; stepN++;
    }
  }
  return {
    get on() { return on; },
    toggle() { init(); on = !on; clearInterval(timer); if (on) { t0 = next = ctx.currentTime + 0.05; stepN = 0; timer = setInterval(schedule, 40); } return on; },
    beat: () => (on ? (((ctx.currentTime - t0) / (S * 4)) % 1 + 1) % 1 : null),
    fx(k) {
      init();
      const t = ctx.currentTime + 0.02;
      if (k === 'spark') hiss(t, 3, 0.22, 'highpass', 5200, 0.1);
      if (k === 'laser') for (let i = 0; i < 6; i++) tone(t + i * 0.13, 2400 - i * 180, 0.12, 0.13, 'square', 260, 4000);
      if (k === 'roar') { hiss(t, 2.9, 0.5, 'bandpass', 900, 0.5, 700); hiss(t, 2.6, 0.22, 'bandpass', 2300, 0.4); }
      if (k === 'drop') { tone(t, 110, 1.7, 1, 'sine', 27); hiss(t, 1.4, 0.4, 'lowpass', 6000, 0.004, 120); }
    },
  };
}
