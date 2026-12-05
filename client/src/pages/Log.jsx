import { useEffect, useState } from 'react';
import { api } from '../api.js';
import { Login, useAdminLogin, Icon } from '../components/common.jsx';
import { AdminTop } from './Admin.jsx';

// Omschrijving per soort gebeurtenis
const ACTIONS = {
  'login': ['Ingelogd', 'account'],
  'login.failed': ['Inloggen mislukt', 'account'],
  'logout': ['Uitgelogd', 'account'],
  'password.own': ['Eigen wachtwoord gewijzigd', 'account'],
  'user.create': ['Gebruiker aangemaakt', 'users'],
  'user.update': ['Gebruiker gewijzigd', 'users'],
  'user.delete': ['Gebruiker verwijderd', 'users'],
  'quiz.create': ['Quiz aangemaakt', 'quiz'],
  'quiz.edit': ['Quiz bewerkt', 'quiz'],
  'quiz.delete': ['Quiz verwijderd', 'quiz'],
  'quiz.duplicate': ['Quiz gedupliceerd', 'quiz'],
  'quiz.import': ['Quiz geïmporteerd', 'quiz'],
  'quiz.export': ['Quiz geëxporteerd', 'quiz'],
  'quiz.share': ['Delen aangepast', 'quiz'],
  'quiz.transfer': ['Quiz overgedragen', 'quiz'],
  'media.upload': ['Bestand geüpload', 'quiz'],
  'game.start': ['Live quiz gestart', 'game'],
  'game.end': ['Live quiz beëindigd', 'game'],
  'game.restart': ['Live quiz opnieuw begonnen', 'game'],
  'game.kick': ['Speler verwijderd', 'game'],
  'game.cleanup': ['Live quiz automatisch opgeruimd', 'game'],
  'player.join': ['Speler doet mee', 'game'],
  'results.edition': ['Editie ingesteld', 'quiz'],
  'results.delete': ['Uitslag verwijderd', 'quiz'],
  'backup.download': ['Back-up gedownload', 'users'],
  'backup.restore': ['Back-up teruggezet', 'users'],
};
const CATS = [['all', 'Alles'], ['account', 'Inloggen'], ['quiz', 'Quizzen'], ['game', 'Live quizzen'], ['users', 'Gebruikers']];

const when = (t) => new Date(t).toLocaleString('nl-NL', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', second: '2-digit' });
const kb = (n) => (n > 1048576 ? `${(n / 1048576).toFixed(1)} MB` : `${Math.round(n / 1024)} kB`);

function detail(e) {
  const parts = [];
  if (e.title) parts.push(`"${e.title}"`);
  if (e.code) parts.push(`code ${e.code}`);
  if (e.player) parts.push(e.player);
  if (e.target) parts.push(e.action.startsWith('quiz.transfer') ? `naar ${e.target}` : e.target);
  if (e.role) parts.push(`rol ${e.role === 'admin' ? 'beheerder' : 'quizmaster'}`);
  if (e.password) parts.push('nieuw wachtwoord');
  if (e.from) parts.push(`kopie van "${e.from}"`);
  if (e.players != null) parts.push(`${e.players} ${e.players === 1 ? 'speler' : 'spelers'}`);
  if (e.shares) parts.push(e.shares.length ? `met ${e.shares.join(', ')}` : 'met niemand meer');
  if (e.file) parts.push(`${e.file} (${kb(e.size || 0)})`);
  if (e.action === 'backup.restore') parts.push(`${e.quizzes} quizzen, ${e.media} media, ${e.results} uitslagen`);
  else if (e.quizzes != null) parts.push(`${e.quizzes} quizzen`);
  if (e.action === 'login.failed' && e.username) parts.push(`als "${e.username}"`);
  return parts.join(' · ');
}

export default function Log() {
  const [ok, onLogin, user] = useAdminLogin();
  if (ok === null) return null;
  if (!ok) return <Login onOk={onLogin} title="Quizbeheer" />;
  if (user.role !== 'admin') {
    return <div className="admin-shell"><AdminTop /><main className="admin-main"><h1>Geen toegang</h1><p className="muted">Alleen beheerders kunnen het logboek bekijken.</p></main></div>;
  }
  return <LogList />;
}

function LogList() {
  const [list, setList] = useState([]);
  const [more, setMore] = useState(true);
  const [cat, setCat] = useState('all');
  const [who, setWho] = useState('all');
  const [q, setQ] = useState('');
  const [err, setErr] = useState('');
  const load = (before) => api(`/api/activity?limit=500${before ? `&before=${before}` : ''}`)
    .then((r) => { setList((l) => (before ? [...l, ...r] : r)); setMore(r.length === 500); })
    .catch((e) => setErr(e.message));
  useEffect(() => { load(); }, []);

  const people = [...new Set(list.map((e) => e.user).filter(Boolean))].sort();
  const needle = q.trim().toLowerCase();
  const shown = list.filter((e) => (cat === 'all' || ACTIONS[e.action]?.[1] === cat)
    && (who === 'all' || (who === '-' ? !e.user : e.user === who))
    && (!needle || `${e.user} ${ACTIONS[e.action]?.[0]} ${detail(e)} ${e.ip || ''}`.toLowerCase().includes(needle)));
  const failed = list.filter((e) => e.action === 'login.failed' && Date.now() - e.at < 864e5).length;

  return (
    <div className="admin-shell">
      <AdminTop />
      <main className="admin-main">
        <div className="page-head">
          <div>
            <h1>Logboek</h1>
            <p className="muted">Wie wat deed: inloggen, quizzen, live quizzen en gebruikersbeheer. Alleen beheerders zien dit.</p>
          </div>
          <button className="btn" onClick={() => load()}><Icon name="restart" size={15} /> Vernieuwen</button>
        </div>
        {failed >= 5 && <div className="error">Let op: {failed} mislukte inlogpogingen in de afgelopen 24 uur.</div>}
        {err && <div className="error">{err}</div>}
        <div className="log-filters">
          <div className="seg seg-sm">{CATS.map(([k, l]) => <button key={k} className={cat === k ? 'on' : ''} onClick={() => setCat(k)}>{l}</button>)}</div>
          <select className="input input-sm" value={who} onChange={(e) => setWho(e.target.value)}>
            <option value="all">Iedereen</option>
            {people.map((p) => <option key={p} value={p}>{p}</option>)}
            <option value="-">Spelers en systeem</option>
          </select>
          <input className="input input-sm log-search" placeholder="Zoeken…" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
        <div className="card log-card">
          <table className="log-table">
            <thead><tr><th>Wanneer</th><th>Wie</th><th>Wat</th><th>Details</th></tr></thead>
            <tbody>
              {shown.map((e, i) => (
                <tr key={`${e.at}-${i}`} className={`log-${ACTIONS[e.action]?.[1] || 'other'} ${e.action === 'login.failed' ? 'log-warn' : ''}`}>
                  <td className="muted nowrap">{when(e.at)}</td>
                  <td>{e.user && e.action !== 'login.failed' ? <strong>{e.user}</strong> : e.action === 'login.failed' ? <span className="muted">onbekend</span> : <span className="muted">{e.action === 'player.join' ? 'speler' : 'systeem'}</span>}</td>
                  <td><span className="log-dot" />{ACTIONS[e.action]?.[0] || e.action}</td>
                  <td className="muted">{detail(e)}{e.ip && <span className="log-ip">{detail(e) ? ' · ' : ''}{e.ip}</span>}</td>
                </tr>
              ))}
              {!shown.length && <tr><td colSpan={4} className="muted">Nog niets gelogd{cat !== 'all' || who !== 'all' || q ? ' met deze filters' : ''}.</td></tr>}
            </tbody>
          </table>
        </div>
        {more && list.length > 0 && <div className="row" style={{ justifyContent: 'center', marginTop: 12 }}><button className="btn" onClick={() => load(list[list.length - 1].at)}>Oudere regels laden</button></div>}
      </main>
    </div>
  );
}
