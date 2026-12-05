// Uitslagen per gespeelde quiz, voor de hall of fame over meerdere 1CON-edities.
import fs from 'node:fs';
import path from 'node:path';
import { DATA_DIR, newId } from './store.js';

const FILE = path.join(DATA_DIR, 'results.json');
let db = { edition: '1CON', results: [] };
try { db = { ...db, ...JSON.parse(fs.readFileSync(FILE, 'utf8')) }; } catch {}
const save = () => { fs.writeFileSync(FILE + '.tmp', JSON.stringify(db, null, 2)); fs.renameSync(FILE + '.tmp', FILE); };

export const getResults = () => db;

// Eindstand opslaan of bijwerken (bijv. als de quizmaster na afloop nog een antwoord goedkeurt)
export function recordResult({ key, quiz, mode, standings, host }) {
  let r = db.results.find((x) => x.key === key);
  if (!r) { r = { id: newId(4), key, edition: db.edition, at: Date.now() }; db.results.unshift(r); }
  Object.assign(r, {
    quizId: quiz.id, quizTitle: quiz.title, mode, host: host || null,
    standings: standings.map((s) => ({ name: s.name, score: s.score, rank: s.rank })),
  });
  save();
  return r;
}

export function setEdition(name) {
  db.edition = String(name || '').trim().slice(0, 60) || '1CON';
  save();
  return db.edition;
}

export function updateResult(id, data) {
  const r = db.results.find((x) => x.id === id);
  if (!r) throw new Error('Uitslag niet gevonden');
  if (data.edition !== undefined) r.edition = String(data.edition).trim().slice(0, 60) || r.edition;
  if (data.hidden !== undefined) r.hidden = !!data.hidden;
  save();
  return r;
}

export function deleteResult(id) {
  db.results = db.results.filter((x) => x.id !== id);
  save();
}

export function mergeResults(list) {
  let n = 0;
  for (const r of list) {
    if (!r?.key || db.results.some((x) => x.key === r.key)) continue;
    db.results.push(r); n++;
  }
  db.results.sort((a, b) => b.at - a.at);
  save();
  return n;
}
