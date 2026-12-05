import { useEffect, useState } from 'react';
import { api, getKey } from '../api.js';
import { Login, useAdminLogin, Icon, Logo, Themed, fmt } from '../components/common.jsx';
import { AdminTop } from './Admin.jsx';

// Hall of fame: per naam (hoofdletterongevoelig) overwinningen, podiumplekken en punten optellen
export function hallOfFame(results) {
  const map = new Map();
  for (const r of results) {
    for (const s of r.standings || []) {
      const k = s.name.trim().toLowerCase();
      const e = map.get(k) || { name: s.name, wins: 0, podium: 0, played: 0, points: 0, best: Infinity };
      e.played++; e.points += s.score || 0; e.best = Math.min(e.best, s.rank);
      if (s.rank === 1) e.wins++;
      if (s.rank <= 3) e.podium++;
      map.set(k, e);
    }
  }
  return [...map.values()].sort((a, b) => b.wins - a.wins || b.podium - a.podium || b.points - a.points || a.name.localeCompare(b.name));
}

const day = (t) => new Date(t).toLocaleDateString('nl-NL', { day: 'numeric', month: 'long', year: 'numeric' });
const editionsOf = (results, current) => [...new Set([current, ...results.map((r) => r.edition)].filter(Boolean))];

function FameTable({ rows, limit = 50, big }) {
  if (!rows.length) return <p className="muted">Nog geen uitslagen. Speel een quiz tot de eindstand, dan verschijnt hij hier.</p>;
  return (
    <table className={`fame-table ${big ? 'big' : ''}`}>
      <thead><tr><th>#</th><th>Naam</th><th title="Gewonnen">🥇</th><th>Podium</th><th>Gespeeld</th><th>Punten</th></tr></thead>
      <tbody>
        {rows.slice(0, limit).map((e, i) => (
          <tr key={e.name} className={`fame-${i + 1}`} style={{ animationDelay: `${i * 70}ms` }}>
            <td className="fame-rank">{['🥇', '🥈', '🥉'][i] || i + 1}</td>
            <td className="fame-name">{e.name}</td>
            <td><b>{e.wins}</b></td>
            <td>{e.podium}</td>
            <td>{e.played}</td>
            <td>{fmt(e.points)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export default function Results() {
  const [ok, onLogin, user] = useAdminLogin();
  if (ok === null) return null;
  if (!ok) return <Login onOk={onLogin} title="Quizbeheer" />;
  return <ResultsInner isAdmin={user.role === 'admin'} />;
}

function ResultsInner({ isAdmin }) {
  const [db, setDb] = useState(null);
  const [filter, setFilter] = useState('all');
  const [edition, setEdition] = useState('');
  const [err, setErr] = useState('');
  const load = () => api('/api/results').then((d) => { setDb(d); setEdition(d.edition); }).catch((e) => setErr(e.message));
  useEffect(() => { load(); }, []);
  if (!db) return <div className="admin-shell"><AdminTop /></div>;
  const list = db.results.filter((r) => filter === 'all' || r.edition === filter);
  const rows = hallOfFame(list.filter((r) => !r.hidden));
  const editions = editionsOf(db.results, db.edition);
  const upd = async (r, body) => { try { await api(`/api/results/${r.id}`, { method: 'PUT', body }); load(); } catch (e) { setErr(e.message); } };
  const del = async (r) => { if (confirm(`Uitslag van "${r.quizTitle}" verwijderen?`)) { await api(`/api/results/${r.id}`, { method: 'DELETE' }); load(); } };
  const saveEdition = async () => { try { await api('/api/results/edition', { method: 'PUT', body: { edition } }); load(); } catch (e) { setErr(e.message); } };

  return (
    <div className="admin-shell">
      <AdminTop />
      <main className="admin-main">
        <div className="page-head">
          <div>
            <h1>Uitslagen</h1>
            <p className="muted">Elke quiz die tot de eindstand gespeeld wordt, komt hier vanzelf bij. Samen vormen ze de hall of fame.</p>
          </div>
          <div className="row">
            <select className="input input-sm" value={filter} onChange={(e) => setFilter(e.target.value)}>
              <option value="all">Alle edities</option>
              {editions.map((e) => <option key={e} value={e}>{e}</option>)}
            </select>
            <a className="btn" href={`/fame${filter !== 'all' ? `?e=${encodeURIComponent(filter)}` : ''}`} target="_blank" rel="noreferrer"><Icon name="screen" /> Toon op beamer</a>
          </div>
        </div>
        {err && <div className="error">{err}</div>}
        {isAdmin && (
          <div className="card form edition-card">
            <label className="label">Huidige editie <span className="muted">(nieuwe uitslagen krijgen deze naam, bijv. "1CON 2026" of "1CON voorjaar 2027")</span></label>
            <div className="row">
              <input className="input" value={edition} onChange={(e) => setEdition(e.target.value)} />
              <button className="btn btn-primary" disabled={edition === db.edition} onClick={saveEdition}>Opslaan</button>
            </div>
          </div>
        )}
        <div className="results-grid">
          <section className="card">
            <h2>Hall of fame{filter !== 'all' ? `: ${filter}` : ''}</h2>
            <FameTable rows={rows} />
          </section>
          <section className="results-list">
            {list.map((r) => (
              <article key={r.id} className={`card result-card ${r.hidden ? 'is-hidden' : ''}`}>
                <div className="result-head">
                  <div><h3>{r.quizTitle}</h3><p className="muted small">{day(r.at)} · {r.standings.length} {r.mode === 'team' ? 'teams' : 'spelers'}{r.host ? ` · quizmaster ${r.host}` : ''}</p></div>
                  {isAdmin ? (
                    <select className="input input-sm" value={r.edition} onChange={(e) => upd(r, { edition: e.target.value })}>
                      {editions.map((e) => <option key={e} value={e}>{e}</option>)}
                    </select>
                  ) : <span className="tag">{r.edition}</span>}
                </div>
                <ol className="result-top">
                  {r.standings.slice(0, 5).map((s) => <li key={s.name}><span>{['🥇', '🥈', '🥉'][s.rank - 1] || s.rank}</span> {s.name} <b>{fmt(s.score)}</b></li>)}
                </ol>
                {isAdmin && (
                  <div className="row">
                    <button className="btn btn-sm" onClick={() => upd(r, { hidden: !r.hidden })}>{r.hidden ? 'Weer meetellen' : 'Niet meetellen'}</button>
                    <button className="btn btn-sm btn-icon danger" title="Verwijderen" onClick={() => del(r)}><Icon name="trash" size={14} /></button>
                  </div>
                )}
              </article>
            ))}
            {!list.length && <p className="muted">Nog geen uitslagen{filter !== 'all' ? ' in deze editie' : ''}.</p>}
          </section>
        </div>
      </main>
    </div>
  );
}

// Beamerscherm met de hall of fame
export function FameScreen() {
  const [db, setDb] = useState(null);
  const e = new URLSearchParams(location.search).get('e');
  useEffect(() => {
    const load = () => fetch('/api/fame').then((r) => r.json()).then(setDb).catch(() => {});
    load(); const t = setInterval(load, 30000); return () => clearInterval(t);
  }, []);
  const list = (db?.results || []).filter((r) => !e || r.edition === e);
  const rows = hallOfFame(list);
  const recent = list.slice(0, 4);
  return (
    <Themed theme={{ preset: '1quiz' }} className="screen fame-screen">
      <header className="sc-top"><div className="sc-brand"><Logo size="sm" /><span>Hall of fame</span></div><div className="sc-players">{e || 'Alle edities'}</div></header>
      <div className="fame-body">
        <div>
          <div className="eyebrow">Hall of fame</div>
          <h1 className="sc-title">{e || 'Aller tijden'}</h1>
          <FameTable rows={rows} limit={10} big />
        </div>
        {recent.length > 0 && (
          <aside className="fame-recent">
            <div className="eyebrow">Laatste winnaars</div>
            {recent.map((r) => (
              <div key={r.id} className="fame-recent-item">
                <span className="muted small">{r.quizTitle} · {day(r.at)}</span>
                <strong>🥇 {r.standings[0]?.name || '—'}</strong>
              </div>
            ))}
          </aside>
        )}
      </div>
    </Themed>
  );
}

// ---------------- Back-up (alleen beheerders) ----------------
export function Backup() {
  const [ok, onLogin, user] = useAdminLogin();
  const [users, setUsers] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState(null);
  if (ok === null) return null;
  if (!ok) return <Login onOk={onLogin} title="Quizbeheer" />;
  if (user.role !== 'admin') return <div className="admin-shell"><AdminTop /><main className="admin-main"><h1>Geen toegang</h1><p className="muted">Alleen beheerders kunnen back-ups maken.</p></main></div>;
  const restore = async (e) => {
    const f = e.target.files[0]; e.target.value = ''; if (!f) return;
    setBusy(true); setMsg(null);
    const fd = new FormData(); fd.append('file', f);
    try {
      const r = await api(`/api/restore${users ? '?users=1' : ''}`, { method: 'POST', form: fd });
      setMsg({ ok: `Teruggezet: ${r.quizzes} quizzen, ${r.media} mediabestanden, ${r.results} uitslagen${users ? `, ${r.users} gebruikers` : ''}.${r.skipped ? ` ${r.skipped} quizzen bestonden al en zijn overgeslagen.` : ''}` });
    } catch (e2) { setMsg({ err: e2.message }); }
    setBusy(false);
  };
  return (
    <div className="admin-shell">
      <AdminTop />
      <main className="admin-main narrow">
        <h1>Back-up</h1>
        <div className="card form">
          <h2>Back-up maken</h2>
          <p className="muted">Eén zip-bestand met alle quizzen, media, gebruikers, uitslagen, instellingen en het logboek.</p>
          <div className="row"><a className="btn btn-primary" href={`/api/backup?key=${encodeURIComponent(getKey())}`}><Icon name="download" /> Back-up downloaden</a></div>
        </div>
        <div className="card form">
          <h2>Terugzetten</h2>
          <p className="muted">Zet quizzen, media en uitslagen uit een back-up terug, bijvoorbeeld op de laptop voor de LAN. Bestaande quizzen worden nooit overschreven: alleen wat ontbreekt, komt erbij.</p>
          <label className="check-row"><input type="checkbox" checked={users} onChange={(e) => setUsers(e.target.checked)} /> Ook ontbrekende gebruikers terugzetten (met hun wachtwoord)</label>
          <div className="row">
            <label className={`btn ${busy ? 'disabled' : ''}`}><Icon name="upload" /> {busy ? 'Bezig…' : 'Back-up kiezen'}<input type="file" accept=".zip" hidden disabled={busy} onChange={restore} /></label>
          </div>
          {msg?.ok && <div className="success">{msg.ok}</div>}
          {msg?.err && <div className="error">{msg.err}</div>}
        </div>
      </main>
    </div>
  );
}
