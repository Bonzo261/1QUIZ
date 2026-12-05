// Gebruikers en sessies. Rollen: 'admin' (beheert alles en alle gebruikers) en 'quizmaster' (eigen quizzen).
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { DATA_DIR } from './store.js';

const USERS_FILE = path.join(DATA_DIR, 'users.json');
const SESSIONS_FILE = path.join(DATA_DIR, 'sessions.json');
const SESSION_DAYS = 30;

const readJson = (f, fallback) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return fallback; } };
const writeJson = (f, data) => { fs.writeFileSync(f + '.tmp', JSON.stringify(data, null, 2)); fs.renameSync(f + '.tmp', f); };

let users = readJson(USERS_FILE, []);
let sessions = readJson(SESSIONS_FILE, {});
const saveUsers = () => writeJson(USERS_FILE, users);
const saveSessions = () => writeJson(SESSIONS_FILE, sessions);

const hash = (pw, salt) => crypto.scryptSync(String(pw), salt, 64).toString('hex');
const normName = (s) => String(s || '').trim().toLowerCase();

export const publicUser = (u) => u && ({ id: u.id, username: u.username, name: u.name || u.username, role: u.role });

// Eerste start: beheerder aanmaken met het wachtwoord uit QUIZ_PASSWORD (of 'quizmaster')
export function ensureAdmin(defaultPassword) {
  if (users.some((u) => u.role === 'admin')) return null;
  const admin = makeUser({ username: 'admin', name: 'Beheerder', password: defaultPassword, role: 'admin' });
  users.push(admin); saveUsers();
  return admin;
}

export const firstAdmin = () => users.find((u) => u.role === 'admin');
export const listUsers = () => users.map(publicUser);
export const getUser = (id) => users.find((u) => u.id === id);

function makeUser({ username, name, password, role }) {
  const salt = crypto.randomBytes(16).toString('hex');
  return {
    id: crypto.randomBytes(6).toString('hex'),
    username: String(username).trim(),
    name: String(name || username).trim(),
    role: role === 'admin' ? 'admin' : 'quizmaster',
    salt, passHash: hash(password, salt),
    createdAt: Date.now(),
  };
}

function validate({ username, password }, isNew) {
  if (isNew || username !== undefined) {
    if (!/^[\w.-]{2,32}$/.test(String(username || '').trim())) return 'Gebruikersnaam: 2 tot 32 tekens (letters, cijfers, punt, streepje).';
  }
  if (isNew || password) {
    if (String(password || '').length < 6) return 'Wachtwoord moet minstens 6 tekens hebben.';
  }
  return null;
}

export function createUser(data) {
  const err = validate(data, true);
  if (err) throw new Error(err);
  if (users.some((u) => normName(u.username) === normName(data.username))) throw new Error('Deze gebruikersnaam bestaat al.');
  const u = makeUser(data);
  users.push(u); saveUsers();
  return publicUser(u);
}

export function updateUser(id, data) {
  const u = getUser(id);
  if (!u) throw new Error('Gebruiker niet gevonden');
  const err = validate(data, false);
  if (err) throw new Error(err);
  if (data.username !== undefined) {
    if (users.some((x) => x.id !== id && normName(x.username) === normName(data.username))) throw new Error('Deze gebruikersnaam bestaat al.');
    u.username = String(data.username).trim();
  }
  if (data.name !== undefined) u.name = String(data.name).trim() || u.username;
  if (data.role !== undefined) {
    const role = data.role === 'admin' ? 'admin' : 'quizmaster';
    if (u.role === 'admin' && role !== 'admin' && users.filter((x) => x.role === 'admin').length === 1) throw new Error('Er moet minstens één beheerder overblijven.');
    u.role = role;
  }
  if (data.password) {
    u.salt = crypto.randomBytes(16).toString('hex');
    u.passHash = hash(data.password, u.salt);
    // Alle sessies van deze gebruiker beëindigen behalve de huidige
    for (const [t, s] of Object.entries(sessions)) if (s.uid === id && t !== data.keepToken) delete sessions[t];
    saveSessions();
  }
  saveUsers();
  return publicUser(u);
}

export function deleteUser(id) {
  const u = getUser(id);
  if (!u) return;
  if (u.role === 'admin' && users.filter((x) => x.role === 'admin').length === 1) throw new Error('De laatste beheerder kan niet verwijderd worden.');
  users = users.filter((x) => x.id !== id);
  for (const [t, s] of Object.entries(sessions)) if (s.uid === id) delete sessions[t];
  saveUsers(); saveSessions();
}

export function verifyLogin(username, password) {
  const u = users.find((x) => normName(x.username) === normName(username));
  if (!u) { hash(password, 'x'); return null; } // gelijke rekentijd
  const a = Buffer.from(hash(password, u.salt), 'hex');
  const b = Buffer.from(u.passHash, 'hex');
  return a.length === b.length && crypto.timingSafeEqual(a, b) ? u : null;
}

export function checkPassword(user, password) {
  return !!verifyLogin(user.username, password);
}

export function createSession(uid) {
  const token = crypto.randomBytes(24).toString('hex');
  sessions[token] = { uid, expires: Date.now() + SESSION_DAYS * 864e5 };
  // Verlopen sessies opruimen
  for (const [t, s] of Object.entries(sessions)) if (s.expires < Date.now()) delete sessions[t];
  saveSessions();
  return token;
}

export function endSession(token) {
  if (sessions[token]) { delete sessions[token]; saveSessions(); }
}

export function userFromToken(token) {
  const s = token && sessions[token];
  if (!s || s.expires < Date.now()) return null;
  return getUser(s.uid) || null;
}

// Gebruikers uit een back-up toevoegen (bestaande gebruikersnamen blijven ongemoeid)
export function importUsers(list) {
  let n = 0;
  for (const u of Array.isArray(list) ? list : []) {
    if (!u?.id || !u.username || !u.passHash || users.some((x) => x.id === u.id || normName(x.username) === normName(u.username))) continue;
    users.push({ id: u.id, username: u.username, name: u.name || u.username, role: u.role === 'admin' ? 'admin' : 'quizmaster', salt: u.salt, passHash: u.passHash, createdAt: u.createdAt || Date.now() });
    n++;
  }
  if (n) saveUsers();
  return n;
}
