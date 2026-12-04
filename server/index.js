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
  MEDIA_DIR, newId, loadConfig, defaultQuiz, listQuizzes, getQuiz, saveQuiz,
  deleteQuiz, mediaRefs, cloneQuiz,
} from './store.js';
import { GameManager } from './game.js';
import { seedDemo } from './seed.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DIST = path.join(__dirname, '..', 'dist');
const PORT = Number(process.env.PORT || 3000);
const config = loadConfig();

seedDemo();

const app = express();
const server = http.createServer(app);
const io = new Server(server, { maxHttpBufferSize: 1e6 });
const game = new GameManager(io);

app.use(express.json({ limit: '5mb' }));

// ---------- authenticatie (quizmaster/beheer) ----------
const isAdmin = (req) => req.get('x-quiz-key') === config.password;
const requireAdmin = (req, res, next) => (isAdmin(req) ? next() : res.status(401).json({ error: 'Onjuist wachtwoord' }));

app.post('/api/login', (req, res) => {
  if (req.body?.password === config.password) return res.json({ ok: true });
  res.status(401).json({ error: 'Onjuist wachtwoord' });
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
  res.json({ publicUrl: process.env.PUBLIC_URL || null, lan: lanAddresses(), active: !!game.game });
});

app.get('/api/qr', async (req, res) => {
  const url = String(req.query.url || '').slice(0, 300);
  if (!/^https?:\/\//.test(url)) return res.status(400).end();
  const svg = await QRCode.toString(url, { type: 'svg', margin: 1, errorCorrectionLevel: 'M', color: { dark: '#000000', light: '#ffffff' } });
  res.type('image/svg+xml').send(svg);
});

// ---------- quizzen ----------
app.get('/api/quizzes', requireAdmin, (req, res) => res.json(listQuizzes()));

app.post('/api/quizzes', requireAdmin, (req, res) => {
  res.json(saveQuiz(defaultQuiz(req.body?.title || 'Nieuwe quiz')));
});

app.get('/api/quizzes/:id', requireAdmin, (req, res) => {
  const q = getQuiz(req.params.id);
  q ? res.json(q) : res.status(404).json({ error: 'Quiz niet gevonden' });
});

app.put('/api/quizzes/:id', requireAdmin, (req, res) => {
  if (!getQuiz(req.params.id)) return res.status(404).json({ error: 'Quiz niet gevonden' });
  const quiz = { ...req.body, id: req.params.id };
  if (!Array.isArray(quiz.rounds)) return res.status(400).json({ error: 'Ongeldige quiz' });
  res.json(saveQuiz(quiz));
});

app.delete('/api/quizzes/:id', requireAdmin, (req, res) => { deleteQuiz(req.params.id); res.json({ ok: true }); });

app.post('/api/quizzes/:id/duplicate', requireAdmin, (req, res) => {
  const q = getQuiz(req.params.id);
  if (!q) return res.status(404).json({ error: 'Quiz niet gevonden' });
  res.json(saveQuiz(cloneQuiz(q)));
});

// Export als zip met alle media
app.get('/api/quizzes/:id/export', (req, res) => {
  if (req.query.key !== config.password) return res.status(401).end();
  const q = getQuiz(req.params.id);
  if (!q) return res.status(404).end();
  const zip = new AdmZip();
  zip.addFile('quiz.json', Buffer.from(JSON.stringify(q, null, 2)));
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

app.post('/api/import', requireAdmin, multer({ storage: multer.memoryStorage(), limits: { fileSize: 1024 * 1024 * 1024 } }).single('file'), (req, res) => {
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
    res.json(saveQuiz(cloneQuiz(quiz, quiz.title)));
  } catch (e) {
    res.status(400).json({ error: 'Kon het bestand niet lezen: ' + e.message });
  }
});

// ---------- media ----------
app.post('/api/media', requireAdmin, upload.single('file'), (req, res) => {
  if (!req.file) return res.status(400).json({ error: 'Geen bestand' });
  const mt = req.file.mimetype || '';
  const type = mt.startsWith('image/') ? 'image' : mt.startsWith('audio/') ? 'audio' : mt.startsWith('video/') ? 'video' : 'file';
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
io.on('connection', (socket) => {
  socket.data.role = null;

  socket.on('screen:hello', () => {
    socket.data.role = 'screen';
    socket.join('screen');
    socket.emit('state', game.screenView());
  });

  socket.on('player:hello', ({ token } = {}, ack) => {
    socket.data.role = 'player';
    if (token && game.game) {
      const p = Object.values(game.game.players).find((x) => x.token === token);
      if (p) { socket.data.pid = p.id; game.setConnected(p.id, true); }
    }
    socket.emit('state', game.playerView(socket.data.pid));
    ack?.({ pid: socket.data.pid || null });
  });

  socket.on('player:join', ({ name } = {}, ack) => {
    socket.data.role = 'player';
    const r = game.join(name);
    if (r.error) return ack?.({ error: r.error });
    socket.data.pid = r.player.id;
    game.setConnected(r.player.id, true);
    ack?.({ token: r.player.token, pid: r.player.id });
    socket.emit('state', game.playerView(r.player.id));
  });

  socket.on('player:answer', ({ value } = {}, ack) => ack?.({ ok: game.answer(socket.data.pid, value) }));
  socket.on('player:joker', (_, ack) => ack?.({ ok: game.joker(socket.data.pid) }));
  socket.on('player:leave', () => {
    if (socket.data.pid) game.kick(socket.data.pid);
  });

  socket.on('host:hello', ({ password } = {}, ack) => {
    if (password !== config.password) return ack?.({ error: 'Onjuist wachtwoord' });
    socket.data.role = 'host';
    socket.join('host');
    ack?.({ ok: true });
    socket.emit('state', game.hostView());
  });

  socket.on('host:cmd', (cmd = {}, ack) => {
    if (socket.data.role !== 'host') return ack?.({ error: 'Niet ingelogd' });
    try {
      switch (cmd.action) {
        case 'create': {
          const quiz = getQuiz(cmd.quizId);
          if (!quiz) return ack?.({ error: 'Quiz niet gevonden' });
          game.create(quiz, cmd.mode || quiz.settings?.defaultMode);
          break;
        }
        case 'end': game.end(); break;
        case 'restart': game.restart(); break;
        case 'next': game.next(); break;
        case 'lock': game.lock(); break;
        case 'reveal': game.reveal(); break;
        case 'addTime': game.addTime(Number(cmd.seconds) || 15); break;
        case 'goto': game.goto(cmd.phase, Number(cmd.r), Number(cmd.q)); break;
        case 'judge': game.judge(cmd.qid, cmd.pid, cmd.value); break;
        case 'kick': game.kick(cmd.pid); break;
        case 'rename': game.rename(cmd.pid, cmd.name); break;
        case 'mode': game.setMode(cmd.mode); break;
        case 'media': io.to('screen').emit('media', { action: cmd.media, at: Date.now() }); break;
        case 'reloadQuiz': {
          // Wijzigingen uit de editor doorvoeren in het lopende spel
          const quiz = game.game && getQuiz(game.game.quiz.id);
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
    if (socket.data.role === 'player' && socket.data.pid) {
      const pid = socket.data.pid;
      const still = [...io.sockets.sockets.values()].some((s) => s !== socket && s.data.pid === pid);
      if (!still) game.setConnected(pid, false);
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
  console.log(`  Wachtwoord:  ${process.env.QUIZ_PASSWORD ? '(uit QUIZ_PASSWORD)' : config.password}\n`);
});
