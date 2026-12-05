// Opslag van quizzen en media in gewone bestanden (geen database nodig).
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, '..', 'data');
export const QUIZ_DIR = path.join(DATA_DIR, 'quizzes');
export const MEDIA_DIR = path.join(DATA_DIR, 'media');
const CONFIG_FILE = path.join(DATA_DIR, 'config.json');

for (const d of [DATA_DIR, QUIZ_DIR, MEDIA_DIR]) fs.mkdirSync(d, { recursive: true });

export const newId = (n = 6) => crypto.randomBytes(n).toString('hex');
const safeId = (id) => /^[a-z0-9-]{4,40}$/i.test(String(id || ''));

export function loadConfig() {
  let cfg = {};
  try { cfg = JSON.parse(fs.readFileSync(CONFIG_FILE, 'utf8')); } catch {}
  if (process.env.QUIZ_PASSWORD) cfg.password = process.env.QUIZ_PASSWORD;
  if (!cfg.password) cfg.password = 'quizmaster';
  return cfg;
}

export function defaultQuiz(title = 'Nieuwe quiz') {
  return {
    id: newId(),
    title,
    description: '',
    theme: { preset: '1quiz' },
    settings: {
      defaultTime: 30,
      defaultPoints: 1,
      speedBonus: false,
      joker: true,
      imagesOnPhones: true,
      defaultMode: 'solo',
    },
    rounds: [
      { id: newId(4), title: 'Ronde 1', description: '', questions: [] },
    ],
    createdAt: Date.now(),
    updatedAt: Date.now(),
  };
}

// Hoeveel YouTube-fragmenten een quiz heeft, en hoeveel daarvan geen reservebestand voor zonder internet
function youtubeStats(q) {
  let youtube = 0, youtubeOffline = 0;
  for (const r of q.rounds || []) for (const x of r.questions || []) for (const m of [x.media, x.answerMedia]) {
    if (m?.type !== 'youtube') continue;
    youtube++; if (m.fallback?.url) youtubeOffline++;
  }
  return { youtube, youtubeOffline };
}

export function listQuizzes() {
  return fs.readdirSync(QUIZ_DIR)
    .filter((f) => f.endsWith('.json'))
    .map((f) => {
      try { return JSON.parse(fs.readFileSync(path.join(QUIZ_DIR, f), 'utf8')); } catch { return null; }
    })
    .filter(Boolean)
    .map((q) => ({
      id: q.id,
      title: q.title,
      description: q.description,
      theme: q.theme,
      roundCount: q.rounds.length,
      questionCount: q.rounds.reduce((n, r) => n + r.questions.length, 0),
      updatedAt: q.updatedAt,
      ownerId: q.ownerId || null,
      shares: Array.isArray(q.shares) ? q.shares : [],
      ...youtubeStats(q),
    }))
    .sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
}

export function getQuiz(id) {
  if (!safeId(id)) return null;
  try { return JSON.parse(fs.readFileSync(path.join(QUIZ_DIR, `${id}.json`), 'utf8')); } catch { return null; }
}

export function saveQuiz(quiz) {
  if (!safeId(quiz.id)) throw new Error('Ongeldig quiz-id');
  quiz.updatedAt = Date.now();
  const file = path.join(QUIZ_DIR, `${quiz.id}.json`);
  fs.writeFileSync(file + '.tmp', JSON.stringify(quiz, null, 2));
  fs.renameSync(file + '.tmp', file);
  return quiz;
}

export function deleteQuiz(id) {
  if (!safeId(id)) return;
  fs.rmSync(path.join(QUIZ_DIR, `${id}.json`), { force: true });
}

// Alle /media/... verwijzingen in een quiz verzamelen (voor export)
export function mediaRefs(obj, out = new Set()) {
  if (typeof obj === 'string') {
    const m = obj.match(/^\/media\/([\w.-]+)$/);
    if (m) out.add(m[1]);
  } else if (obj && typeof obj === 'object') {
    for (const v of Object.values(obj)) mediaRefs(v, out);
  }
  return out;
}

// Quizzen zonder eigenaar (van vóór de gebruikersaccounts) toewijzen
export function assignOwnerless(ownerId) {
  for (const f of fs.readdirSync(QUIZ_DIR).filter((x) => x.endsWith('.json'))) {
    const q = getQuiz(f.replace(/\.json$/, ''));
    if (q && !q.ownerId) { q.ownerId = ownerId; saveQuiz(q); }
  }
}

// Alle quizzen van een gebruiker overdragen
export function transferQuizzes(fromId, toId) {
  for (const f of fs.readdirSync(QUIZ_DIR).filter((x) => x.endsWith('.json'))) {
    const q = getQuiz(f.replace(/\.json$/, ''));
    if (q && q.ownerId === fromId) { q.ownerId = toId; saveQuiz(q); }
  }
}

// Quiz dupliceren met nieuwe ID's
export function cloneQuiz(quiz, title) {
  const copy = JSON.parse(JSON.stringify(quiz));
  copy.id = newId();
  copy.title = title || `${quiz.title} (kopie)`;
  copy.createdAt = Date.now();
  for (const r of copy.rounds) {
    r.id = newId(4);
    for (const q of r.questions) q.id = newId(4);
  }
  return copy;
}
