// 1QUIZ server (pubquiz voor 1CON)
import express from 'express';
import http from 'node:http';
import os from 'node:os';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Server } from 'socket.io';
import multer from 'multer';
import QRCode from 'qrcode';
import AdmZip from 'adm-zip';
import {
  MEDIA_DIR, QUIZ_DIR, DATA_DIR, newId, loadConfig, defaultQuiz, listQuizzes, getQuiz, saveQuiz,
  deleteQuiz, mediaRefs, cloneQuiz, assignOwnerless, transferQuizzes,
} from './store.js';
import * as auth from './auth.js';
import { GameHub } from './game.js';
import { seedDemo, seedTestQuiz } from './seed.js';
import { logActivity as log, readActivity } from './activity.js';
import * as results from './results.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DIST = path.join(__dirname, '..', 'dist');
const PORT = Number(process.env.PORT || 3000);
const config = loadConfig();

const created = auth.ensureAdmin(config.password);
if (created) console.log(`  Beheerder aangemaakt: gebruikersnaam "admin", wachtwoord ${process.env.QUIZ_PASSWORD ? 'uit QUIZ_PASSWORD' : '"' + config.password + '"'}`);
seedDemo();
seedTestQuiz();
assignOwnerless(auth.firstAdmin().id);

const app = express();
app.set('trust proxy', true); // achter een reverse proxy (bijv. Plesk/Apache)
const server = http.createServer(app);
const io = new Server(server, { maxHttpBufferSize: 1e6 });
const hub = new GameHub(io);

app.use(express.json({ limit: '5mb' }));

// ---------- authenticatie (quizmaster/beheer) ----------
const tokenOf = (req) => req.get('x-quiz-key') || req.query.key || '';
const requireAuth = (req, res, next) => {
  req.user = auth.userFromToken(tokenOf(req));
  return req.user ? next() : res.status(401).json({ error: 'Niet ingelogd' });
};
const requireAdmin = (req, res, next) => requireAuth(req, res, () =>
  req.user.role === 'admin' ? next() : res.status(403).json({ error: 'Alleen voor beheerders' }));
const isAdmin = (user) => user?.role === 'admin';
// Toegang tot een quiz: 'owner' (of beheerder), 'edit' (gedeeld: bewerken en hosten), 'host' (gedeeld: alleen hosten)
const accessOf = (user, quiz) => {
  if (!quiz || !user) return null;
  if (isAdmin(user) || quiz.ownerId === user.id) return 'owner';
  const share = (quiz.shares || []).find((s) => s.userId === user.id);
  return share ? (share.role === 'edit' ? 'edit' : 'host') : null;
};
const canAccess = (user, quiz) => !!accessOf(user, quiz);              // zien en hosten
const canEdit = (user, quiz) => ['owner', 'edit'].includes(accessOf(user, quiz));
const canManage = (user, quiz) => accessOf(user, quiz) === 'owner';    // verwijderen, delen, overdragen
const cleanShares = (shares, ownerId) => {
  const seen = new Set();
  return (Array.isArray(shares) ? shares : [])
    .filter((s) => s && auth.getUser(s.userId) && s.userId !== ownerId && !seen.has(s.userId) && seen.add(s.userId))
    .map((s) => ({ userId: s.userId, role: s.role === 'edit' ? 'edit' : 'host' }));
};

// Eenvoudige rem op wachtwoord raden
const attempts = new Map();
app.post('/api/login', (req, res) => {
  const ip = req.ip;
  const a = attempts.get(ip) || { n: 0, t: Date.now() };
  if (Date.now() - a.t > 10 * 60e3) { a.n = 0; a.t = Date.now(); }
  if (a.n >= 20) return res.status(429).json({ error: 'Te veel pogingen. Probeer het over een paar minuten opnieuw.' });
  const user = auth.verifyLogin(req.body?.username, req.body?.password);
  if (!user) { a.n++; attempts.set(ip, a); log(null, 'login.failed', { username: String(req.body?.username || '').slice(0, 40), ip }); return res.status(401).json({ error: 'Onjuiste gebruikersnaam of wachtwoord' }); }
  attempts.delete(ip);
  log(user, 'login', { ip });
  res.json({ token: auth.createSession(user.id), user: auth.publicUser(user) });
});
app.post('/api/logout', (req, res) => {
  const u = auth.userFromToken(tokenOf(req));
  if (u) log(u, 'logout');
  auth.endSession(tokenOf(req)); res.json({ ok: true });
});
app.get('/api/me', requireAuth, (req, res) => res.json(auth.publicUser(req.user)));
app.put('/api/me/password', requireAuth, (req, res) => {
  if (!auth.checkPassword(req.user, req.body?.current)) return res.status(400).json({ error: 'Huidig wachtwoord klopt niet' });
  try { auth.updateUser(req.user.id, { password: req.body?.password, keepToken: tokenOf(req) }); log(req.user, 'password.own'); res.json({ ok: true }); }
  catch (e) { res.status(400).json({ error: e.message }); }
});

// ---------- gebruikersbeheer (beheerder) ----------
app.get('/api/users', requireAdmin, (req, res) => {
  const counts = {};
  for (const q of listQuizzes()) counts[q.ownerId] = (counts[q.ownerId] || 0) + 1;
  res.json(auth.listUsers().map((u) => ({ ...u, quizCount: counts[u.id] || 0 })));
});
// Namenlijst om quizzen mee te delen (voor iedere ingelogde gebruiker)
app.get('/api/people', requireAuth, (req, res) => {
  res.json(auth.listUsers().map(({ id, name, username, role }) => ({ id, name, username, role })));
});
app.post('/api/users', requireAdmin, (req, res) => {
  try { const u = auth.createUser(req.body || {}); log(req.user, 'user.create', { target: u.name, role: u.role }); res.json(u); } catch (e) { res.status(400).json({ error: e.message }); }
});
app.put('/api/users/:id', requireAdmin, (req, res) => {
  try {
    const { username, name, role, password } = req.body || {};
    if (req.params.id === req.user.id && role && role !== 'admin') throw new Error('Je kunt jezelf geen beheerder-rol afnemen.');
    const before = auth.getUser(req.params.id);
    const oldRole = before?.role;
    const u = auth.updateUser(req.params.id, { username, name, role, password, keepToken: tokenOf(req) });
    log(req.user, 'user.update', { target: u.name, ...(role && role !== oldRole ? { role } : {}), ...(password ? { password: true } : {}) });
    res.json(u);
  } catch (e) { res.status(400).json({ error: e.message }); }
});
app.delete('/api/users/:id', requireAdmin, (req, res) => {
  try {
    if (req.params.id === req.user.id) throw new Error('Je kunt jezelf niet verwijderen.');
    const target = auth.getUser(req.params.id)?.name;
    transferQuizzes(req.params.id, req.user.id);
    auth.deleteUser(req.params.id);
    log(req.user, 'user.delete', { target });
    res.json({ ok: true });
  } catch (e) { res.status(400).json({ error: e.message }); }
});

// ---------- activiteitenlog (beheerder) ----------
app.get('/api/activity', requireAdmin, (req, res) => {
  res.json(readActivity({ limit: Math.min(2000, Number(req.query.limit) || 500), before: Number(req.query.before) || Infinity }));
});

// ---------- uitslagen en hall of fame ----------
app.get('/api/results', requireAuth, (req, res) => res.json(results.getResults()));
app.put('/api/results/edition', requireAdmin, (req, res) => {
  const ed = results.setEdition(req.body?.edition);
  log(req.user, 'results.edition', { title: ed });
  res.json({ edition: ed });
});
app.put('/api/results/:id', requireAdmin, (req, res) => {
  try { res.json(results.updateResult(req.params.id, req.body || {})); } catch (e) { res.status(404).json({ error: e.message }); }
});
app.delete('/api/results/:id', requireAdmin, (req, res) => {
  const r = results.getResults().results.find((x) => x.id === req.params.id);
  results.deleteResult(req.params.id);
  if (r) log(req.user, 'results.delete', { title: r.quizTitle });
  res.json({ ok: true });
});
// Publiek, voor het beamerscherm /fame: alleen namen en punten
app.get('/api/fame', (req, res) => {
  const db = results.getResults();
  res.json({ edition: db.edition, results: db.results.filter((r) => !r.hidden).map(({ key, host, ...r }) => r) });
});

// ---------- back-up (beheerder) ----------
const BACKUP_SKIP = new Set(['sessions.json', 'games.json', 'game.json']);
app.get('/api/backup', requireAdmin, (req, res) => {
  const zip = new AdmZip();
  const walk = (dir, rel = '') => {
    for (const f of fs.readdirSync(dir, { withFileTypes: true })) {
      const p = path.join(dir, f.name), r = rel ? `${rel}/${f.name}` : f.name;
      if (f.isDirectory()) walk(p, r);
      else if (!BACKUP_SKIP.has(r) && !f.name.endsWith('.tmp')) zip.addLocalFile(p, rel);
    }
  };
  walk(DATA_DIR);
  zip.addFile('1quiz-backup.json', Buffer.from(JSON.stringify({ app: '1QUIZ', at: Date.now(), quizzes: listQuizzes().length })));
  log(req.user, 'backup.download', { quizzes: listQuizzes().length });
  const d = new Date().toISOString().slice(0, 10);
  res.set('Content-Disposition', `attachment; filename="1quiz-backup-${d}.zip"`);
  res.type('application/zip').send(zip.toBuffer());
});

// Terugzetten: voegt toe wat ontbreekt, overschrijft nooit bestaande quizzen of gebruikers
app.post('/api/restore', requireAdmin, multer({ storage: multer.memoryStorage(), limits: { fileSize: 4 * 1024 ** 3 } }).single('file'), (req, res) => {
  try {
    const zip = new AdmZip(req.file?.buffer);
    if (!zip.getEntry('1quiz-backup.json')) throw new Error('Dit is geen 1QUIZ-back-up.');
    const out = { quizzes: 0, skipped: 0, media: 0, users: 0, results: 0 };
    const usersEntry = zip.getEntry('users.json');
    if (usersEntry && req.query.users === '1') out.users = auth.importUsers(JSON.parse(usersEntry.getData().toString('utf8')));
    for (const e of zip.getEntries()) {
      if (e.isDirectory) continue;
      let m = e.entryName.match(/^media\/([\w.-]+)$/);
      if (m) { const p = path.join(MEDIA_DIR, m[1]); if (!fs.existsSync(p)) { fs.writeFileSync(p, e.getData()); out.media++; } continue; }
      m = e.entryName.match(/^quizzes\/([\w-]+)\.json$/);
      if (m) {
        if (getQuiz(m[1])) { out.skipped++; continue; }
        const q = JSON.parse(e.getData().toString('utf8'));
        if (!q.ownerId || !auth.getUser(q.ownerId)) q.ownerId = req.user.id;
        q.shares = (q.shares || []).filter((s) => auth.getUser(s.userId));
        saveQuiz(q); out.quizzes++;
      }
    }
    const resEntry = zip.getEntry('results.json');
    if (resEntry) out.results = results.mergeResults(JSON.parse(resEntry.getData().toString('utf8')).results || []);
    log(req.user, 'backup.restore', out);
    res.json(out);
  } catch (e) { res.status(400).json({ error: 'Terugzetten mislukt: ' + e.message }); }
});

// ---------- publieke info ----------
const IN_DOCKER = fs.existsSync('/.dockerenv');
function lanAddresses() {
  const out = [];
  if (IN_DOCKER) return out; // container-IP's zijn van buitenaf niet bereikbaar
  for (const list of Object.values(os.networkInterfaces())) {
    for (const a of list || []) if (a.family === 'IPv4' && !a.internal) out.push(`http://${a.address}:${PORT}`);
  }
  return out;
}

app.get('/api/info', (req, res) => {
  res.json({ publicUrl: process.env.PUBLIC_URL || null, castAppId: (process.env.CAST_APP_ID || '').trim() || null, lan: lanAddresses(), active: hub.games.size > 0 });
});

app.get('/api/qr', async (req, res) => {
  const url = String(req.query.url || '').slice(0, 300);
  if (!/^https?:\/\//.test(url)) return res.status(400).end();
  const svg = await QRCode.toString(url, { type: 'svg', margin: 1, errorCorrectionLevel: 'M', color: { dark: '#000000', light: '#ffffff' } });
  res.type('image/svg+xml').send(svg);
});

// ---------- quizzen ----------
app.get('/api/quizzes', requireAuth, (req, res) => {
  const names = Object.fromEntries(auth.listUsers().map((u) => [u.id, u.name]));
  res.json(listQuizzes()
    .filter((q) => canAccess(req.user, q))
    .map((q) => {
      const share = q.shares.find((s) => s.userId === req.user.id);
      return {
        ...q, ownerName: names[q.ownerId] || 'Onbekend', mine: q.ownerId === req.user.id,
        access: accessOf(req.user, q), sharedRole: q.ownerId !== req.user.id && share ? share.role : null,
        shares: q.shares.filter((x) => names[x.userId]).map((x) => ({ ...x, name: names[x.userId] })),
      };
    }));
});

app.post('/api/quizzes', requireAuth, (req, res) => {
  const q = saveQuiz({ ...defaultQuiz(req.body?.title || 'Nieuwe quiz'), ownerId: req.user.id });
  log(req.user, 'quiz.create', { quizId: q.id, title: q.title });
  res.json(q);
});

app.get('/api/quizzes/:id', requireAuth, (req, res) => {
  const q = getQuiz(req.params.id);
  canAccess(req.user, q) ? res.json({ ...q, access: accessOf(req.user, q) }) : res.status(404).json({ error: 'Quiz niet gevonden' });
});

app.put('/api/quizzes/:id', requireAuth, (req, res) => {
  const existing = getQuiz(req.params.id);
  if (!canAccess(req.user, existing)) return res.status(404).json({ error: 'Quiz niet gevonden' });
  if (!canEdit(req.user, existing)) return res.status(403).json({ error: 'Je mag deze quiz alleen hosten, niet bewerken.' });
  const quiz = { ...req.body, id: req.params.id };
  delete quiz.access;
  // Alleen een beheerder mag de eigenaar wijzigen; delen alleen door eigenaar of beheerder
  quiz.ownerId = isAdmin(req.user) && req.body?.ownerId && auth.getUser(req.body.ownerId) ? req.body.ownerId : existing.ownerId;
  quiz.shares = cleanShares(existing.shares, quiz.ownerId); // delen gaat via /shares
  if (!Array.isArray(quiz.rounds)) return res.status(400).json({ error: 'Ongeldige quiz' });
  if (quiz.ownerId !== existing.ownerId) log(req.user, 'quiz.transfer', { quizId: quiz.id, title: quiz.title, target: auth.getUser(quiz.ownerId)?.name });
  log(req.user, 'quiz.edit', { quizId: quiz.id, title: quiz.title }, { throttleKey: `${req.user.id}:${quiz.id}` });
  res.json(saveQuiz(quiz));
});

// Delen met andere quizmasters
app.put('/api/quizzes/:id/shares', requireAuth, (req, res) => {
  const q = getQuiz(req.params.id);
  if (!canAccess(req.user, q)) return res.status(404).json({ error: 'Quiz niet gevonden' });
  if (!canManage(req.user, q)) return res.status(403).json({ error: 'Alleen de eigenaar of een beheerder kan delen.' });
  q.shares = cleanShares(req.body?.shares, q.ownerId);
  saveQuiz(q);
  log(req.user, 'quiz.share', { quizId: q.id, title: q.title, shares: q.shares.map((x) => `${auth.getUser(x.userId)?.name} (${x.role === 'edit' ? 'bewerken' : 'hosten'})`) });
  res.json({ ok: true, shares: q.shares });
});

app.delete('/api/quizzes/:id', requireAuth, (req, res) => {
  const dq = getQuiz(req.params.id);
  if (!canAccess(req.user, dq)) return res.status(404).json({ error: 'Quiz niet gevonden' });
  if (!canManage(req.user, dq)) return res.status(403).json({ error: 'Alleen de eigenaar of een beheerder kan deze quiz verwijderen.' });
  deleteQuiz(req.params.id);
  log(req.user, 'quiz.delete', { quizId: dq.id, title: dq.title });
  res.json({ ok: true });
});

app.post('/api/quizzes/:id/duplicate', requireAuth, (req, res) => {
  const q = getQuiz(req.params.id);
  if (!canAccess(req.user, q)) return res.status(404).json({ error: 'Quiz niet gevonden' });
  if (!canEdit(req.user, q)) return res.status(403).json({ error: 'Je mag deze quiz alleen hosten.' });
  const copy = saveQuiz({ ...cloneQuiz(q), ownerId: req.user.id, shares: [] });
  log(req.user, 'quiz.duplicate', { quizId: copy.id, title: copy.title, from: q.title });
  res.json(copy);
});

// Export als zip met alle media
app.get('/api/quizzes/:id/export', requireAuth, (req, res) => {
  const q = getQuiz(req.params.id);
  if (!canEdit(req.user, q)) return res.status(404).end();
  log(req.user, 'quiz.export', { quizId: q.id, title: q.title });
  const zip = new AdmZip();
  const { ownerId, shares, ...portable } = q;
  zip.addFile('quiz.json', Buffer.from(JSON.stringify(portable, null, 2)));
  for (const f of mediaRefs(q)) {
    const p = path.join(MEDIA_DIR, f);
    if (fs.existsSync(p)) zip.addLocalFile(p, 'media');
  }
  const name = (q.title || 'quiz').replace(/[^\w-]+/g, '_');
  res.set('Content-Disposition', `attachment; filename="${name}.1conquiz.zip"`);
  res.type('application/zip').send(zip.toBuffer());
});

const upload = multer({
  storage: multer.diskStorage({
    destination: MEDIA_DIR,
    filename: (req, file, cb) => {
      const ext = path.extname(file.originalname).toLowerCase().replace(/[^.\w]/g, '').slice(0, 6);
      cb(null, `${Date.now().toString(36)}-${newId(4)}${ext}`);
    },
  }),
  limits: { fileSize: 500 * 1024 * 1024 },
  fileFilter: (req, file, cb) => cb(null, /^(image|audio|video)\//.test(file.mimetype || '')),
});

app.post('/api/import', requireAuth, multer({ storage: multer.memoryStorage(), limits: { fileSize: 1024 * 1024 * 1024 } }).single('file'), (req, res) => {
  try {
    const buf = req.file?.buffer;
    if (!buf) return res.status(400).json({ error: 'Geen bestand' });
    let quiz;
    if (buf[0] === 0x7b) { // los JSON-bestand
      quiz = JSON.parse(buf.toString('utf8'));
    } else {
      const zip = new AdmZip(buf);
      const entry = zip.getEntry('quiz.json');
      if (!entry) return res.status(400).json({ error: 'quiz.json ontbreekt in het bestand' });
      quiz = JSON.parse(entry.getData().toString('utf8'));
      for (const e of zip.getEntries()) {
        const m = e.entryName.match(/^media\/([\w.-]+)$/);
        if (m && !fs.existsSync(path.join(MEDIA_DIR, m[1]))) fs.writeFileSync(path.join(MEDIA_DIR, m[1]), e.getData());
      }
    }
    if (!Array.isArray(quiz.rounds)) return res.status(400).json({ error: 'Ongeldig quizbestand' });
    const imported = saveQuiz({ ...cloneQuiz(quiz, quiz.title), ownerId: req.user.id, shares: [] });
    log(req.user, 'quiz.import', { quizId: imported.id, title: imported.title });
    res.json(imported);
  } catch (e) {
    res.status(400).json({ error: 'Kon het bestand niet lezen: ' + e.message });
  }
});

// ---------- media ----------
app.post('/api/media', requireAuth, upload.single('file'), (req, res) => {
  if (!req.file) return res.status(400).json({ error: 'Geen bestand' });
  const mt = req.file.mimetype || '';
  const type = mt.startsWith('image/') ? 'image' : mt.startsWith('audio/') ? 'audio' : mt.startsWith('video/') ? 'video' : 'file';
  log(req.user, 'media.upload', { file: req.file.originalname, size: req.file.size, type });
  res.json({ url: `/media/${req.file.filename}`, type, name: req.file.originalname });
});
app.use('/media', express.static(MEDIA_DIR, { maxAge: '1h' }));

// ---------- frontend ----------
if (fs.existsSync(DIST)) {
  app.use(express.static(DIST, { index: false }));
  app.get(/^\/(?!api|media|socket\.io).*/, (req, res) => res.sendFile(path.join(DIST, 'index.html')));
} else {
  app.get('/', (req, res) => res.send('Frontend nog niet gebouwd. Draai eerst: npm run build'));
}

// ---------- realtime ----------
// Elke socket hoort bij hooguit één spel (socket.data.code).
io.on('connection', (socket) => {
  socket.data.role = null;
  socket.data.code = null;
  const current = () => hub.get(socket.data.code);

  socket.on('screen:hello', ({ code } = {}, ack) => {
    socket.data.role = 'screen';
    const g = hub.get(code);
    socket.data.code = g?.code || null;
    socket.emit('state', g ? g.screenView() : hub.idleState(socket));
    ack?.({ code: socket.data.code });
  });

  socket.on('player:hello', ({ code, token } = {}, ack) => {
    socket.data.role = 'player';
    socket.data.pid = null;
    const g = hub.get(code);
    socket.data.code = g?.code || null;
    if (g && token) {
      const p = Object.values(g.game.players).find((x) => x.token === token);
      if (p) { socket.data.pid = p.id; g.setConnected(p.id, true); }
    }
    socket.emit('state', g ? g.playerView(socket.data.pid) : hub.idleState(socket));
    ack?.({ code: socket.data.code, pid: socket.data.pid });
  });

  socket.on('player:join', ({ name, code } = {}, ack) => {
    socket.data.role = 'player';
    const g = hub.get(code || socket.data.code);
    if (!g) return ack?.({ error: 'Deze spelcode bestaat niet (meer). Controleer de code op het grote scherm.' });
    const r = g.join(name);
    if (r.error) return ack?.({ error: r.error });
    socket.data.code = g.code;
    socket.data.pid = r.player.id;
    log(null, 'player.join', { code: g.code, title: g.game.quiz.title, player: r.player.name, ip: socket.handshake.headers['x-forwarded-for']?.split(',')[0].trim() || socket.handshake.address });
    g.setConnected(r.player.id, true);
    ack?.({ token: r.player.token, pid: r.player.id, code: g.code });
    socket.emit('state', g.playerView(r.player.id));
    hub.broadcastList();
  });

  socket.on('player:answer', ({ value } = {}, ack) => ack?.({ ok: !!current()?.answer(socket.data.pid, value) }));
  socket.on('player:joker', (_, ack) => ack?.({ ok: !!current()?.joker(socket.data.pid) }));

  // Quizmaster: zonder code krijg je het overzicht, met code bestuur je dat spel
  const hostUser = () => (socket.data.role === 'host' ? auth.getUser(socket.data.uid) : null);
  const watch = (user, code) => {
    const g = hub.get(code);
    if (g && g.canControl(user)) {
      socket.data.code = g.code;
      socket.emit('state', g.hostViewFor(user));
      return g.code;
    }
    socket.data.code = null;
    socket.emit('state', hub.idleState(socket));
    return null;
  };

  socket.on('host:hello', ({ token, code } = {}, ack) => {
    const user = auth.userFromToken(token);
    if (!user) return ack?.({ error: 'Niet ingelogd' });
    socket.data.role = 'host';
    socket.data.uid = user.id;
    const watching = watch(user, code);
    ack?.({ ok: true, user: auth.publicUser(user), code: watching });
  });

  socket.on('host:watch', ({ code } = {}, ack) => {
    const user = hostUser();
    if (!user) return ack?.({ error: 'Niet ingelogd' });
    ack?.({ code: watch(user, code) });
  });

  socket.on('host:cmd', (cmd = {}, ack) => {
    const user = hostUser();
    if (!user) return ack?.({ error: 'Niet ingelogd' });
    try {
      if (cmd.action === 'create') {
        const quiz = getQuiz(cmd.quizId);
        if (!canAccess(user, quiz)) return ack?.({ error: 'Quiz niet gevonden' });
        const g = hub.create(quiz, cmd.mode || quiz.settings?.defaultMode, user);
        log(user, 'game.start', { code: g.code, title: quiz.title, quizId: quiz.id });
        return ack?.({ ok: true, code: watch(user, g.code) });
      }
      const game = current();
      if (!game) return ack?.({ error: 'Dit spel bestaat niet meer' });
      if (!game.canControl(user)) return ack?.({ error: 'Je mag dit spel niet besturen' });
      switch (cmd.action) {
        case 'end': log(user, 'game.end', { code: game.code, title: game.game.quiz.title, players: Object.keys(game.game.players).length }); game.end(); socket.emit('state', hub.idleState(socket)); break;
        case 'restart': log(user, 'game.restart', { code: game.code, title: game.game.quiz.title }); game.restart(); break;
        case 'next': game.next(); break;
        case 'lock': game.lock(); break;
        case 'reveal': game.reveal(); break;
        case 'addTime': game.addTime(Number(cmd.seconds) || 15); break;
        case 'goto': game.goto(cmd.phase, Number(cmd.r), Number(cmd.q)); break;
        case 'judge': game.judge(cmd.qid, cmd.pid, cmd.value); break;
        case 'kick': log(user, 'game.kick', { code: game.code, title: game.game.quiz.title, target: game.game.players[cmd.pid]?.name }); game.kick(cmd.pid); break;
        case 'rename': game.rename(cmd.pid, cmd.name); break;
        case 'mode': game.setMode(cmd.mode); break;
        case 'media':
          for (const s of io.sockets.sockets.values()) {
            if (s.data.role === 'screen' && s.data.code === game.code) s.emit('media', { action: cmd.media, at: Date.now() });
          }
          break;
        case 'reloadQuiz': {
          // Wijzigingen uit de editor doorvoeren in het lopende spel
          const quiz = getQuiz(game.game.quiz.id);
          if (quiz) { game.game.quiz = quiz; game.update(); }
          break;
        }
        default: return ack?.({ error: 'Onbekende actie' });
      }
      ack?.({ ok: true });
    } catch (e) {
      console.error(e);
      ack?.({ error: e.message });
    }
  });

  socket.on('disconnect', () => {
    const g = current();
    if (g && socket.data.role === 'player' && socket.data.pid) {
      const pid = socket.data.pid;
      const still = [...io.sockets.sockets.values()].some((s) => s !== socket && s.data.code === g.code && s.data.pid === pid);
      if (!still) g.setConnected(pid, false);
    }
  });
});

server.listen(PORT, () => {
  console.log('\n  🍺  1QUIZ draait!\n');
  console.log(`  Op deze computer:  http://localhost:${PORT}`);
  for (const a of lanAddresses()) console.log(`  In het netwerk:    ${a}`);
  console.log(`\n  Beheer:      /admin`);
  console.log(`  Quizmaster:  /host`);
  console.log(`  Beamer:      /screen`);
  console.log(`  Inloggen:    gebruikers beheren via /admin (eerste beheerder: "admin")\n`);
});
