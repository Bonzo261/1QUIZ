// Activiteitenlog voor beheerders: één JSON-regel per gebeurtenis in data/activity.log.
// Verschijnt ook in de containerlog (docker logs / Portainer).
import fs from 'node:fs';
import path from 'node:path';
import { DATA_DIR } from './store.js';

const FILE = path.join(DATA_DIR, 'activity.log');
const MAX_BYTES = 5 * 1024 * 1024; // daarna wordt de oudste helft weggegooid
const throttle = new Map();

export function logActivity(user, action, details = {}, opts = {}) {
  // Gebeurtenissen die vaak gebeuren (zoals automatisch opslaan) hooguit eens per tien minuten
  if (opts.throttleKey) {
    const last = throttle.get(opts.throttleKey) || 0;
    if (Date.now() - last < 10 * 60e3) return;
    throttle.set(opts.throttleKey, Date.now());
  }
  const entry = {
    at: Date.now(), action,
    userId: user?.id || null, user: user ? (user.name || user.username) : (details.username || null),
    ...details,
  };
  try {
    fs.appendFileSync(FILE, JSON.stringify(entry) + '\n');
    if (fs.statSync(FILE).size > MAX_BYTES) {
      const lines = fs.readFileSync(FILE, 'utf8').trim().split('\n');
      fs.writeFileSync(FILE, lines.slice(Math.floor(lines.length / 2)).join('\n') + '\n');
    }
  } catch (e) { console.warn('Log schrijven mislukt:', e.message); }
  console.log(`[log] ${new Date(entry.at).toISOString()} ${entry.user || '-'} ${action}${details.title ? ` "${details.title}"` : ''}${details.code ? ` ${details.code}` : ''}`);
}

export function readActivity({ limit = 500, before = Infinity } = {}) {
  let lines = [];
  try { lines = fs.readFileSync(FILE, 'utf8').trim().split('\n'); } catch { return []; }
  const out = [];
  for (let i = lines.length - 1; i >= 0 && out.length < limit; i--) {
    try { const e = JSON.parse(lines[i]); if (e.at < before) out.push(e); } catch {}
  }
  return out;
}
