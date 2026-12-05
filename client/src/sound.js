// Geluidseffecten voor het beamerscherm, met de Web Audio API opgewekt (geen bestanden nodig).
let ctx = null;
let master = null;

export function unlockSound() {
  try {
    ctx ||= new (window.AudioContext || window.webkitAudioContext)();
    if (!master) { master = ctx.createGain(); master.gain.value = 0.5; master.connect(ctx.destination); }
    if (ctx.state === 'suspended') ctx.resume();
  } catch {}
}

function tone(freq, { at = 0, dur = 0.2, type = 'sine', vol = 0.3, to = null, attack = 0.005 } = {}) {
  if (!ctx) return;
  const t = ctx.currentTime + at;
  const o = ctx.createOscillator(), g = ctx.createGain();
  o.type = type; o.frequency.setValueAtTime(freq, t);
  if (to) o.frequency.exponentialRampToValueAtTime(to, t + dur);
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(vol, t + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g); g.connect(master);
  o.start(t); o.stop(t + dur + 0.05);
}

function noise({ at = 0, dur = 0.5, vol = 0.2, from = 400, to = 4000, q = 1 } = {}) {
  if (!ctx) return;
  const t = ctx.currentTime + at;
  const buf = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * dur), ctx.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  const src = ctx.createBufferSource(); src.buffer = buf;
  const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.Q.value = q;
  f.frequency.setValueAtTime(from, t); f.frequency.exponentialRampToValueAtTime(to, t + dur);
  const g = ctx.createGain();
  g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + dur * 0.6); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  src.connect(f); f.connect(g); g.connect(master);
  src.start(t); src.stop(t + dur + 0.05);
}

const N = (n) => 440 * 2 ** ((n - 69) / 12); // MIDI-noot naar frequentie

export const sfx = {
  join: () => { tone(N(84), { dur: 0.12, vol: 0.15 }); tone(N(91), { at: 0.07, dur: 0.15, vol: 0.12 }); },
  roundIntro: () => { noise({ dur: 0.9, vol: 0.25, from: 300, to: 5000 }); [60, 64, 67, 72].forEach((n, i) => tone(N(n), { at: 0.55 + i * 0.09, dur: 0.5, type: 'triangle', vol: 0.18 })); },
  question: () => { tone(N(76), { dur: 0.18, type: 'triangle', vol: 0.2 }); tone(N(83), { at: 0.1, dur: 0.3, type: 'triangle', vol: 0.2 }); },
  tick: (last) => tone(last ? 1320 : 990, { dur: 0.07, type: 'square', vol: 0.08 }),
  timeUp: () => { tone(180, { dur: 0.6, type: 'sawtooth', vol: 0.2, to: 120 }); tone(186, { dur: 0.6, type: 'sawtooth', vol: 0.15, to: 124 }); },
  reveal: () => [72, 76, 79, 84].forEach((n, i) => tone(N(n), { at: i * 0.08, dur: 0.45, type: 'triangle', vol: 0.2 })),
  standings: () => [67, 72, 76].forEach((n, i) => tone(N(n), { at: i * 0.12, dur: 0.35, type: 'square', vol: 0.07 })),
  drumroll: (seconds) => { for (let t = 0; t < seconds; t += 0.06) noise({ at: t, dur: 0.05, vol: 0.06 + (t / seconds) * 0.1, from: 180, to: 220, q: 0.7 }); },
  podium: () => tone(N(72), { dur: 0.3, type: 'triangle', vol: 0.18 }),
  fanfare: () => {
    [[72, 0, 0.15], [72, 0.15, 0.15], [72, 0.3, 0.15], [77, 0.45, 0.6], [81, 1.05, 0.25], [77, 1.3, 0.25], [84, 1.55, 1.0]]
      .forEach(([n, at, dur]) => { tone(N(n), { at, dur, type: 'sawtooth', vol: 0.1 }); tone(N(n - 12), { at, dur, type: 'triangle', vol: 0.12 }); });
  },
};
