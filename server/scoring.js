// Nakijken en puntentelling.

export function normalize(s) {
  return String(s ?? '')
    .toLowerCase()
    .normalize('NFD').replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9 ]/g, ' ')
    .replace(/\b(de|het|een|the|a|an)\b/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function levenshtein(a, b) {
  if (a === b) return 0;
  const m = a.length, n = b.length;
  if (!m) return n; if (!n) return m;
  let prev = Array.from({ length: n + 1 }, (_, i) => i);
  for (let i = 1; i <= m; i++) {
    const cur = [i];
    for (let j = 1; j <= n; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    prev = cur;
  }
  return prev[n];
}

// Open vraag: tolerant voor hoofdletters, accenten, lidwoorden en kleine typefouten
export function matchOpen(value, accepted = []) {
  const v = normalize(value);
  if (!v) return false;
  return accepted.some((acc) => {
    const a = normalize(acc);
    if (!a) return false;
    if (a === v) return true;
    const tol = a.length <= 4 ? 0 : a.length <= 8 ? 1 : 2;
    return levenshtein(a, v) <= tol;
  });
}

export function parseNumber(v) {
  if (typeof v === 'number') return v;
  const n = parseFloat(String(v ?? '').replace(/\s/g, '').replace(',', '.'));
  return Number.isFinite(n) ? n : null;
}

// Automatisch oordeel (zonder handmatige correctie)
export function autoCorrect(question, value, allAnswers) {
  switch (question.type) {
    case 'multiple':
      return Number(value) === Number(question.correct);
    case 'truefalse':
      return value === question.correct;
    case 'open':
      return matchOpen(value, question.accepted || []);
    case 'estimate': {
      const target = parseNumber(question.correct);
      const mine = parseNumber(value);
      if (target == null || mine == null) return false;
      let best = Infinity;
      for (const a of Object.values(allAnswers)) {
        const n = parseNumber(a.value);
        if (n != null) best = Math.min(best, Math.abs(n - target));
      }
      return Math.abs(mine - target) === best;
    }
    case 'order':
      return orderFraction(question, value) === 1;
    case 'pin':
      return pinHit(question, value);
    default:
      return false;
  }
}

// Volgorde: welk deel van de items staat op de goede plek
export function orderFraction(question, value) {
  const items = question.items || [];
  if (!Array.isArray(value) || !items.length) return 0;
  let ok = 0;
  items.forEach((it, i) => { if (value[i] === it) ok++; });
  return ok / items.length;
}

// Plek aanwijzen: afstand in breedte-eenheden van de afbeelding (aspect = breedte / hoogte)
export function pinDistance(question, value) {
  const t = question.target;
  if (!t || !value || typeof value.x !== 'number') return Infinity;
  const aspect = Number(question.aspect) || 1;
  return Math.hypot(value.x - t.x, (value.y - t.y) / aspect);
}
export function pinHit(question, value) {
  return pinDistance(question, value) <= (Number(question.radius) || 0.08);
}

// Resultaat per speler voor één vraag
export function questionResults(game, question, roundIndex) {
  const answers = game.answers[question.id] || {};
  const base = Number(question.points ?? game.quiz.settings.defaultPoints ?? 1) || 0;
  const time = Number(question.time ?? game.quiz.settings.defaultTime ?? 0);
  const speed = game.quiz.settings.speedBonus && ['multiple', 'truefalse'].includes(question.type) && time > 0;
  const timing = game.timings[question.id];
  const out = {};
  for (const [pid, a] of Object.entries(answers)) {
    const auto = autoCorrect(question, a.value, answers);
    const correct = a.override === true ? true : a.override === false ? false : auto;
    let points = 0;
    // Volgorde met deelpunten: punten naar rato van de goed geplaatste items
    if (!correct && a.override == null && question.type === 'order' && question.partial !== false) {
      points = Math.round(base * orderFraction(question, a.value) * 10) / 10;
      if (game.players[pid]?.jokerRound === roundIndex) points *= 2;
    }
    if (correct) {
      points = base;
      if (speed && timing?.endsAt && timing?.openedAt) {
        const frac = Math.max(0, Math.min(1, (timing.endsAt - a.at) / (timing.endsAt - timing.openedAt)));
        points += Math.round(base * 0.5 * frac * 10) / 10;
      }
      if (game.players[pid]?.jokerRound === roundIndex) points *= 2;
    }
    out[pid] = { correct, auto, override: a.override ?? null, points, value: a.value, at: a.at };
  }
  return out;
}

export function standings(game) {
  const totals = {};
  const roundTotals = {};
  for (const pid of Object.keys(game.players)) { totals[pid] = 0; roundTotals[pid] = 0; }
  game.quiz.rounds.forEach((round, ri) => {
    for (const q of round.questions) {
      if (!game.revealed[q.id]) continue;
      const res = questionResults(game, q, ri);
      for (const [pid, r] of Object.entries(res)) {
        if (!(pid in totals)) continue;
        totals[pid] += r.points;
        if (ri === game.r) roundTotals[pid] += r.points;
      }
    }
  });
  const list = Object.values(game.players).map((p) => ({
    id: p.id, name: p.name, connected: p.connected,
    score: Math.round(totals[p.id] * 10) / 10,
    roundScore: Math.round(roundTotals[p.id] * 10) / 10,
    jokerRound: p.jokerRound ?? null,
  }));
  list.sort((a, b) => b.score - a.score || a.name.localeCompare(b.name));
  let rank = 0, prev = null;
  list.forEach((p, i) => { if (p.score !== prev) { rank = i + 1; prev = p.score; } p.rank = rank; });
  // Stand vóór deze ronde, zodat het scorebord kan laten zien wie stijgt en daalt
  const before = list.map((p) => ({ id: p.id, name: p.name, s: Math.round((p.score - p.roundScore) * 10) / 10 }))
    .sort((a, b) => b.s - a.s || a.name.localeCompare(b.name));
  const prevRank = {}; rank = 0; prev = null;
  before.forEach((p, i) => { if (p.s !== prev) { rank = i + 1; prev = p.s; } prevRank[p.id] = rank; p.pos = i; });
  const prevPos = Object.fromEntries(before.map((p) => [p.id, p.pos]));
  list.forEach((p) => { p.prevScore = Math.round((p.score - p.roundScore) * 10) / 10; p.prevRank = prevRank[p.id]; p.prevPos = prevPos[p.id]; });
  return list;
}
