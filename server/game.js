// Live spelverloop. Er kunnen meerdere spellen tegelijk lopen, elk met een eigen spelcode.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { DATA_DIR, newId } from './store.js';
import { getUser } from './auth.js';
import { logActivity } from './activity.js';
import { questionResults, standings, parseNumber, pinDistance } from './scoring.js';
import { recordResult } from './results.js';

const GAMES_FILE = path.join(DATA_DIR, 'games.json');
const OLD_GAME_FILE = path.join(DATA_DIR, 'game.json');
const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

// Fasen: lobby → roundIntro → question → locked → reveal → … → roundEnd → … → final
// Alle lopende spellen
// Vaste husseling op basis van een tekst (zodat iedereen dezelfde volgorde ziet)
function shuffled(arr, seed) {
  let h = 2166136261;
  for (const c of String(seed)) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  const rnd = () => { h ^= h << 13; h ^= h >>> 17; h ^= h << 5; return ((h >>> 0) % 1e6) / 1e6; };
  const out = [...arr];
  for (let i = out.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [out[i], out[j]] = [out[j], out[i]]; }
  // Nooit precies de goede volgorde laten zien
  if (out.length > 1 && out.every((x, i) => x === arr[i])) out.push(out.shift());
  return out;
}

export class GameHub {
  constructor(io) {
    this.io = io;
    this.games = new Map();
    let saved = [];
    try { saved = JSON.parse(fs.readFileSync(GAMES_FILE, 'utf8')); } catch {}
    try { // overstap vanaf de versie met één spel
      const old = JSON.parse(fs.readFileSync(OLD_GAME_FILE, 'utf8'));
      if (old) saved.push(old);
      fs.rmSync(OLD_GAME_FILE, { force: true });
    } catch {}
    for (const state of saved) {
      if (!state?.quiz) continue;
      state.code ||= this.newCode();
      for (const p of Object.values(state.players)) p.connected = false;
      const g = new Game(this, state);
      this.games.set(state.code, g);
      g.armTimer();
    }
    // Vergeten spellen opruimen: na 12 uur zonder activiteit
    setInterval(() => {
      for (const g of [...this.games.values()]) {
        if (Date.now() - (g.game.lastActivity || g.game.startedAt) > 12 * 3600e3) {
          logActivity(null, 'game.cleanup', { code: g.code, title: g.game.quiz.title });
          this.remove(g);
        }
      }
    }, 10 * 60e3).unref();
  }

  newCode() {
    let code;
    do code = Array.from(crypto.randomBytes(4), (b) => CODE_CHARS[b % CODE_CHARS.length]).join('');
    while (this.games.has(code));
    return code;
  }

  get(code) { return this.games.get(String(code || '').trim().toUpperCase()) || null; }

  create(quiz, mode, user) {
    const g = new Game(this, null);
    g.create(quiz, mode, user, this.newCode());
    this.games.set(g.code, g);
    this.persist();
    this.broadcastList();
    g.update();
    return g;
  }

  remove(g) {
    clearTimeout(g.timer);
    this.games.delete(g.code);
    for (const s of this.io.sockets.sockets.values()) {
      if (s.data.code !== g.code) continue;
      s.data.code = null;
      if (s.data.role === 'player') s.data.pid = null;
      s.emit('ended', { code: g.code, title: g.game.quiz.title });
    }
    g.game = null;
    this.persist();
    this.broadcastList();
  }

  persist() {
    clearTimeout(this.saveT);
    this.saveT = setTimeout(() => {
      try {
        const data = [...this.games.values()].map((g) => g.game).filter(Boolean);
        fs.writeFileSync(GAMES_FILE + '.tmp', JSON.stringify(data));
        fs.renameSync(GAMES_FILE + '.tmp', GAMES_FILE);
      } catch (e) { console.error('Opslaan spellen mislukt', e); }
    }, 200);
  }

  // Lijst voor spelers en beamer (geen gevoelige gegevens)
  publicList() {
    return [...this.games.values()].map((g) => ({
      code: g.code, title: g.game.quiz.title, theme: g.game.quiz.theme,
      phase: g.game.phase, playerCount: Object.keys(g.game.players).length,
      ownerName: getUser(g.game.ownerId)?.name || null, startedAt: g.game.startedAt,
    })).sort((a, b) => b.startedAt - a.startedAt);
  }

  // Spellen die deze gebruiker mag besturen
  listFor(user) {
    return this.publicList()
      .filter((x) => this.get(x.code).canControl(user))
      .map((x) => ({ ...x, mine: this.get(x.code).game.ownerId === user.id }));
  }

  idleState(socket) {
    const base = { active: false, serverNow: Date.now() };
    if (socket.data.role === 'host') {
      const u = getUser(socket.data.uid);
      return { ...base, games: u ? this.listFor(u) : [] };
    }
    return { ...base, games: this.publicList() };
  }

  // Wie nog geen spel gekozen heeft, krijgt de actuele lijst
  broadcastList() {
    for (const s of this.io.sockets.sockets.values()) {
      if (s.data.role && !s.data.code) s.emit('state', this.idleState(s));
    }
  }
}

// Eén lopend spel. Fasen: lobby → roundIntro → question → locked → reveal → … → roundEnd → … → final
export class Game {
  constructor(hub, state) {
    this.hub = hub;
    this.io = hub.io;
    this.game = state;
    this.timer = null;
  }

  get code() { return this.game?.code; }

  persist() { this.hub.persist(); }

  // ---------- helpers ----------
  get round() { return this.game?.quiz.rounds[this.game.r]; }
  get question() { return this.round?.questions[this.game.q]; }
  qTime(q) { return Number(q.time ?? this.game.quiz.settings.defaultTime ?? 0) || 0; }
  globalIndex() {
    const g = this.game; let n = 0;
    for (let i = 0; i < g.r; i++) n += g.quiz.rounds[i].questions.length;
    return n + g.q + 1;
  }
  totalQuestions() { return this.game.quiz.rounds.reduce((n, r) => n + r.questions.length, 0); }

  // ---------- lifecycle ----------
  create(quiz, mode, user, code) {
    clearTimeout(this.timer);
    this.game = {
      id: newId(4),
      code,
      quiz: JSON.parse(JSON.stringify(quiz)),
      mode: mode === 'team' ? 'team' : 'solo',
      phase: 'lobby', r: 0, q: 0,
      openedAt: null, endsAt: null,
      players: {}, answers: {}, timings: {}, revealed: {},
      startedAt: Date.now(),
      ownerId: user?.id || null,
      // Wie dit spel mag besturen: de eigenaar van de quiz en iedereen met wie hij gedeeld is
      allowed: [quiz.ownerId, ...(quiz.shares || []).map((s) => s.userId)].filter(Boolean),
    };
  }

  end() { this.hub.remove(this); }

  restart() {
    const g = this.game; if (!g) return;
    clearTimeout(this.timer);
    Object.assign(g, { phase: 'lobby', r: 0, q: 0, openedAt: null, endsAt: null, answers: {}, timings: {}, revealed: {} });
    for (const p of Object.values(g.players)) p.jokerRound = null;
    g.runs = (g.runs || 0) + 1; // nieuwe uitslag bij opnieuw spelen
    this.update();
  }

  // Volgende stap in het spel
  next() {
    const g = this.game; if (!g) return;
    const rounds = g.quiz.rounds;
    switch (g.phase) {
      case 'lobby': {
        const first = rounds.findIndex((r) => r.questions.length);
        if (first < 0) return;
        g.r = first; g.q = 0; g.phase = 'roundIntro';
        break;
      }
      case 'roundIntro': return this.openQuestion(g.r, 0);
      case 'question': return this.lock();
      case 'locked': return this.reveal();
      case 'reveal':
        if (g.q < this.round.questions.length - 1) return this.openQuestion(g.r, g.q + 1);
        g.phase = 'roundEnd';
        break;
      case 'roundEnd': {
        let nr = g.r + 1;
        while (nr < rounds.length && !rounds[nr].questions.length) nr++;
        if (nr < rounds.length) { g.r = nr; g.q = 0; g.phase = 'roundIntro'; }
        else g.phase = 'final';
        break;
      }
      default: return;
    }
    this.update();
  }

  openQuestion(r, q) {
    const g = this.game;
    const question = g.quiz.rounds[r]?.questions[q];
    if (!question) return;
    clearTimeout(this.timer);
    g.r = r; g.q = q; g.phase = 'question';
    const t = this.qTime(question);
    g.openedAt = Date.now();
    g.endsAt = t > 0 ? g.openedAt + t * 1000 : null;
    g.timings[question.id] = { openedAt: g.openedAt, endsAt: g.endsAt };
    delete g.revealed[question.id];
    this.armTimer();
    this.update();
  }

  armTimer() {
    clearTimeout(this.timer);
    const g = this.game;
    if (!g || g.phase !== 'question' || !g.endsAt) return;
    this.timer = setTimeout(() => this.lock(), Math.max(0, g.endsAt - Date.now()) + 300);
  }

  lock() {
    const g = this.game; if (!g || g.phase !== 'question') return;
    clearTimeout(this.timer);
    g.phase = 'locked';
    g.endsAt = Math.min(g.endsAt || Date.now(), Date.now());
    if (g.timings[this.question.id]) g.timings[this.question.id].endsAt = g.endsAt;
    this.update();
  }

  reveal() {
    const g = this.game; if (!g || !['locked', 'question'].includes(g.phase)) return;
    if (g.phase === 'question') this.lock();
    g.phase = 'reveal';
    g.revealed[this.question.id] = true;
    this.update();
  }

  addTime(sec) {
    const g = this.game; if (!g) return;
    if (g.phase === 'locked') {          // heropenen
      g.phase = 'question';
      g.endsAt = Date.now() + sec * 1000;
    } else if (g.phase === 'question') {
      g.endsAt = (g.endsAt || Date.now()) + sec * 1000;
    } else return;
    if (g.timings[this.question.id]) g.timings[this.question.id].endsAt = g.endsAt;
    this.armTimer();
    this.update();
  }

  goto(phase, r, q) {
    const g = this.game; if (!g) return;
    if (phase === 'question') return this.openQuestion(r, q);
    if (['roundIntro', 'roundEnd'].includes(phase) && g.quiz.rounds[r]) {
      clearTimeout(this.timer);
      g.r = r; g.q = phase === 'roundEnd' ? Math.max(0, g.quiz.rounds[r].questions.length - 1) : 0;
      g.phase = phase;
    } else if (['lobby', 'final'].includes(phase)) {
      clearTimeout(this.timer);
      g.phase = phase;
    } else return;
    this.update();
  }

  judge(qid, pid, value) {
    const a = this.game?.answers[qid]?.[pid];
    if (!a) return;
    a.override = value === true ? true : value === false ? false : null;
    this.update();
  }

  setMode(mode) { if (this.game) { this.game.mode = mode === 'team' ? 'team' : 'solo'; this.update(); } }

  // ---------- spelers ----------
  join(name, token) {
    const g = this.game;
    if (!g) return { error: 'Er is nog geen quiz gestart.' };
    if (token) {
      const p = Object.values(g.players).find((x) => x.token === token);
      if (p) return { player: p };
    }
    name = String(name || '').trim().slice(0, 24);
    if (!name) return { error: 'Vul een naam in.' };
    if (Object.values(g.players).some((p) => p.name.toLowerCase() === name.toLowerCase()))
      return { error: 'Deze naam is al bezet. Kies een andere.' };
    const player = { id: newId(4), token: crypto.randomBytes(12).toString('hex'), name, connected: true, jokerRound: null, joinedAt: Date.now() };
    g.players[player.id] = player;
    this.update();
    return { player };
  }

  answer(pid, value) {
    const g = this.game;
    if (!g || g.phase !== 'question' || !g.players[pid]) return false;
    if (g.endsAt && Date.now() > g.endsAt + 500) return false;
    const q = this.question;
    let v = value;
    if (q.type === 'multiple') { v = Number(value); if (!(v >= 0 && v < (q.options || []).length)) return false; }
    else if (q.type === 'truefalse') { if (typeof value !== 'boolean') return false; }
    else if (q.type === 'estimate') { if (parseNumber(value) == null) return false; v = String(value).slice(0, 30); }
    else if (q.type === 'order') {
      const items = q.items || [];
      if (!Array.isArray(value) || value.length !== items.length || !value.every((x) => items.includes(x)) || new Set(value).size !== items.length) return false;
      v = value.map(String);
    }
    else if (q.type === 'pin') {
      const x = Number(value?.x), y = Number(value?.y);
      if (!(x >= 0 && x <= 1 && y >= 0 && y <= 1)) return false;
      v = { x: Math.round(x * 1e4) / 1e4, y: Math.round(y * 1e4) / 1e4 };
    }
    else v = String(value ?? '').trim().slice(0, 200);
    if (v === '') return false;
    g.answers[q.id] ||= {};
    g.answers[q.id][pid] = { value: v, at: Date.now(), override: null };
    this.update();
    return true;
  }

  joker(pid) {
    const g = this.game; const p = g?.players[pid];
    if (!p || !g.quiz.settings.joker || p.jokerRound != null) return false;
    // Joker kan alleen tijdens de rondeintro (of lobby voor ronde 1) ingezet worden
    if (!['roundIntro', 'lobby'].includes(g.phase)) return false;
    p.jokerRound = g.phase === 'lobby' ? 0 : g.r;
    this.update();
    return true;
  }

  kick(pid) {
    const g = this.game; if (!g?.players[pid]) return;
    delete g.players[pid];
    for (const a of Object.values(g.answers)) delete a[pid];
    for (const s of this.io.sockets.sockets.values()) {
      if (s.data.code === this.code && s.data.pid === pid) { s.data.pid = null; s.emit('kicked'); }
    }
    this.update();
  }

  rename(pid, name) {
    const p = this.game?.players[pid]; if (!p) return;
    name = String(name || '').trim().slice(0, 24);
    if (name) { p.name = name; this.update(); }
  }

  setConnected(pid, on) {
    const p = this.game?.players[pid]; if (!p) return;
    if (p.connected !== on) { p.connected = on; this.update(); }
  }

  // ---------- views ----------
  publicQuestion(q, withAnswer) {
    if (!q) return null;
    const out = {
      id: q.id, type: q.type, text: q.text, media: q.media || null,
      options: q.type === 'multiple' ? q.options : undefined,
      // Volgorde: items in een vaste, door elkaar gehusselde volgorde (zelfde voor iedereen)
      items: q.type === 'order' ? shuffled(q.items || [], q.id) : undefined,
      aspect: q.type === 'pin' ? Number(q.aspect) || 1 : undefined,
      points: Number(q.points ?? this.game.quiz.settings.defaultPoints ?? 1),
      time: this.qTime(q), unit: q.unit || '',
    };
    if (withAnswer) {
      out.correct = q.correct;
      out.accepted = q.accepted;
      out.explanation = q.explanation || '';
      out.answerMedia = q.answerMedia || null;
      if (q.type === 'order') { out.correctItems = q.items || []; out.partial = q.partial !== false; }
      if (q.type === 'pin') { out.target = q.target || null; out.radius = Number(q.radius) || 0.08; }
    }
    return out;
  }

  base() {
    const g = this.game;
    const round = this.round;
    return {
      active: true,
      gameId: g.id,
      code: g.code,
      serverNow: Date.now(),
      quiz: { id: g.quiz.id, title: g.quiz.title, description: g.quiz.description, theme: g.quiz.theme, settings: g.quiz.settings },
      mode: g.mode,
      phase: g.phase,
      r: g.r, q: g.q,
      roundCount: g.quiz.rounds.length,
      round: round ? { title: round.title, description: round.description, index: g.r, questionCount: round.questions.length } : null,
      questionNumber: this.globalIndex(),
      totalQuestions: this.totalQuestions(),
      openedAt: g.openedAt, endsAt: g.endsAt,
      playerCount: Object.keys(g.players).length,
    };
  }

  distribution(q) {
    const answers = Object.values(this.game.answers[q.id] || {});
    if (q.type === 'multiple') return (q.options || []).map((_, i) => answers.filter((a) => a.value === i).length);
    if (q.type === 'truefalse') return [answers.filter((a) => a.value === true).length, answers.filter((a) => a.value === false).length];
    return null;
  }

  screenView() {
    const g = this.game;
    if (!g) return { active: false, serverNow: Date.now() };
    const v = this.base();
    const inQ = ['question', 'locked', 'reveal'].includes(g.phase);
    const q = this.question;
    v.players = Object.values(g.players).map((p) => ({ id: p.id, name: p.name, connected: p.connected, jokerRound: p.jokerRound }));
    if (inQ && q) {
      v.question = this.publicQuestion(q, g.phase === 'reveal');
      v.answerCount = Object.keys(g.answers[q.id] || {}).length;
      if (g.phase === 'reveal') {
        v.distribution = this.distribution(q);
        const res = questionResults(g, q, g.r);
        v.winners = Object.entries(res).filter(([, r]) => r.correct).map(([pid]) => g.players[pid]?.name).filter(Boolean);
        if (q.type === 'estimate') {
          v.estimates = Object.entries(g.answers[q.id] || {})
            .map(([pid, a]) => ({ name: g.players[pid]?.name, value: a.value, correct: res[pid]?.correct }))
            .filter((e) => e.name)
            .sort((a, b) => Math.abs(parseNumber(a.value) - parseNumber(q.correct)) - Math.abs(parseNumber(b.value) - parseNumber(q.correct)))
            .slice(0, 8);
        }
        if (q.type === 'pin') {
          v.pins = Object.entries(g.answers[q.id] || {})
            .map(([pid, a]) => ({ name: g.players[pid]?.name, x: a.value.x, y: a.value.y, correct: !!res[pid]?.correct, d: pinDistance(q, a.value) }))
            .filter((e) => e.name).sort((a, b) => a.d - b.d);
        }
        if (q.type === 'order') {
          v.orderScores = Object.entries(res).map(([pid, r]) => ({ name: g.players[pid]?.name, points: r.points, correct: r.correct }))
            .filter((e) => e.name).sort((a, b) => b.points - a.points).slice(0, 12);
        }
      }
    }
    if (['roundEnd', 'final', 'reveal', 'roundIntro'].includes(g.phase)) v.standings = standings(g);
    return v;
  }

  playerView(pid) {
    const g = this.game;
    if (!g) return { active: false, serverNow: Date.now() };
    const v = this.base();
    const p = g.players[pid];
    if (!p) { v.me = null; return v; }
    const st = standings(g);
    const mine = st.find((s) => s.id === pid);
    v.me = { id: p.id, name: p.name, score: mine?.score ?? 0, rank: mine?.rank ?? null, jokerRound: p.jokerRound };
    const q = this.question;
    if (['question', 'locked', 'reveal'].includes(g.phase) && q) {
      const pq = this.publicQuestion(q, g.phase === 'reveal');
      if (pq.media?.type === 'image' && !g.quiz.settings.imagesOnPhones && q.type !== 'pin') pq.media = { type: 'image', hidden: true };
      v.question = pq;
      const a = g.answers[q.id]?.[pid];
      v.myAnswer = a ? a.value : null;
      if (g.phase === 'reveal') {
        const res = questionResults(g, q, g.r)[pid];
        v.result = res ? { correct: res.correct, points: res.points } : { correct: false, points: 0 };
      }
    }
    if (['roundEnd', 'final'].includes(g.phase)) v.standings = st.slice(0, 10);
    return v;
  }

  hostView() {
    const g = this.game;
    if (!g) return { active: false, serverNow: Date.now() };
    const v = this.base();
    v.outline = g.quiz.rounds.map((r) => ({
      title: r.title,
      questions: r.questions.map((q) => ({ id: q.id, type: q.type, text: q.text, revealed: !!g.revealed[q.id], answered: Object.keys(g.answers[q.id] || {}).length })),
    }));
    const q = this.question;
    if (q && ['question', 'locked', 'reveal'].includes(g.phase)) {
      v.question = this.publicQuestion(q, true);
      const res = questionResults(g, q, g.r);
      v.answers = Object.entries(res).map(([pid, r]) => ({ pid, name: g.players[pid]?.name || '?', ...r }))
        .sort((a, b) => a.at - b.at);
      v.distribution = this.distribution(q);
    }
    v.standings = standings(g);
    return v;
  }

  // Mag deze gebruiker dit spel besturen?
  canControl(user) {
    return !!user && !!this.game && (user.role === 'admin' || this.game.ownerId === user.id || (this.game.allowed || []).includes(user.id));
  }

  hostViewFor(user) {
    if (!this.game || this.canControl(user)) {
      const v = this.hostView();
      if (this.game) v.ownerName = getUser(this.game.ownerId)?.name || null;
      return v;
    }
    return {
      active: true, blocked: true, serverNow: Date.now(),
      quiz: { title: this.game.quiz.title, theme: this.game.quiz.theme },
      ownerName: getUser(this.game.ownerId)?.name || 'een andere quizmaster',
    };
  }

  // Alles naar alle clients sturen
  update() {
    if (!this.game) return;
    this.game.lastActivity = Date.now();
    if (this.game.phase === 'final' && Object.keys(this.game.players).length) {
      try {
        recordResult({ key: `${this.game.id}:${this.game.runs || 0}`, quiz: this.game.quiz, mode: this.game.mode,
          standings: standings(this.game), host: getUser(this.game.ownerId)?.name });
      } catch (e) { console.warn('Uitslag opslaan mislukt:', e.message); }
    }
    this.persist();
    let hv = null, sv = null;
    for (const s of this.io.sockets.sockets.values()) {
      if (s.data.code !== this.code) continue;
      if (s.data.role === 'screen') s.emit('state', (sv ||= this.screenView()));
      else if (s.data.role === 'player') s.emit('state', this.playerView(s.data.pid));
      else if (s.data.role === 'host') {
        const u = getUser(s.data.uid);
        if (!u) continue;
        if (this.canControl(u)) { hv ||= this.hostViewFor(u); s.emit('state', hv); }
        else s.emit('state', this.hostViewFor(u));
      }
    }
  }
}
