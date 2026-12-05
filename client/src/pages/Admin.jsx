import { useEffect, useRef, useState } from 'react';
import { api, getKey } from '../api.js';
import { Logo, Login, useAdminLogin, Icon, logout } from '../components/common.jsx';
import { navigate } from '../App.jsx';
import { resolveTheme, themeVars } from '../theme.js';

export default function Admin() {
  const [ok, onLogin, user] = useAdminLogin();
  if (ok === null) return null;
  if (!ok) return <Login onOk={onLogin} title="Quizbeheer" />;
  return <QuizList user={user} />;
}

export function AdminTop({ children }) {
  const user = useAdminLogin()[2];
  return (
    <header className="admin-top">
      <a className="admin-brand" href="/admin" onClick={(e) => { e.preventDefault(); navigate('/admin'); }}><Logo size="sm" /> <span className="admin-brand-sub">Quizbeheer</span></a>
      <nav className="admin-nav">
        {children}
        <button className="btn btn-ghost" onClick={() => navigate('/host')}><Icon name="play" /> Quizmaster</button>
        {user?.role === 'admin' && <button className="btn btn-ghost" onClick={() => navigate('/admin/users')}><Icon name="users" /> Gebruikers</button>}
        <button className="btn btn-ghost" onClick={() => navigate('/admin/results')}>🏆 Uitslagen</button>
        {user?.role === 'admin' && <button className="btn btn-ghost" onClick={() => navigate('/admin/log')}><Icon name="clock" /> Logboek</button>}
        {user?.role === 'admin' && <button className="btn btn-ghost" onClick={() => navigate('/admin/backup')}><Icon name="download" /> Back-up</button>}
        <button className="btn btn-ghost" onClick={() => navigate('/admin/account')} title="Account en wachtwoord">{user?.name || 'Account'}</button>
        <button className="btn btn-ghost" onClick={logout}>Uitloggen</button>
      </nav>
    </header>
  );
}

function QuizList({ user }) {
  const [list, setList] = useState(null);
  const [owner, setOwner] = useState('all');
  const isAdmin = user?.role === 'admin';
  const owners = [...new Map((list || []).map((q) => [q.ownerId, q.ownerName])).entries()];
  const shown = (list || []).filter((q) => owner === 'all' || (owner === 'mine' ? q.mine : owner === 'shared' ? !!q.sharedRole : q.ownerId === owner));
  const hasShared = (list || []).some((q) => q.sharedRole);
  const [sharing, setSharing] = useState(null);
  const [err, setErr] = useState('');
  const fileRef = useRef(null);
  const load = () => api('/api/quizzes').then(setList).catch((e) => setErr(e.message));
  useEffect(() => { load(); }, []);

  const create = async () => {
    const q = await api('/api/quizzes', { method: 'POST', body: { title: 'Nieuwe quiz' } });
    navigate(`/admin/quiz/${q.id}`);
  };
  const dup = async (id) => { await api(`/api/quizzes/${id}/duplicate`, { method: 'POST' }); load(); };
  const del = async (q) => { if (confirm(`"${q.title}" definitief verwijderen?`)) { await api(`/api/quizzes/${q.id}`, { method: 'DELETE' }); load(); } };
  const imp = async (e) => {
    const f = e.target.files[0]; if (!f) return;
    const fd = new FormData(); fd.append('file', f);
    try { await api('/api/import', { method: 'POST', form: fd }); load(); } catch (e2) { setErr(e2.message); }
    e.target.value = '';
  };

  return (
    <div className="admin-shell">
      <AdminTop />
      <main className="admin-main">
        <div className="page-head">
          <div>
            <h1>Quizzen</h1>
            <p className="muted">{isAdmin ? 'Als beheerder zie je de quizzen van alle quizmasters.' : 'Maak quizzen aan, geef ze een eigen thema en start ze vanuit het quizmaster-scherm.'}</p>
          </div>
          <div className="row">
            {(isAdmin || hasShared) && (
              <select className="input input-sm" value={owner} onChange={(e) => setOwner(e.target.value)}>
                <option value="all">{isAdmin ? 'Alle quizmasters' : 'Alle quizzen'}</option>
                <option value="mine">Mijn quizzen</option>
                {hasShared && <option value="shared">Met mij gedeeld</option>}
                {isAdmin && owners.filter(([id]) => id !== user.id).map(([id, n]) => <option key={id} value={id}>{n}</option>)}
              </select>
            )}
            <input ref={fileRef} type="file" accept=".zip,.json" hidden onChange={imp} />
            <button className="btn" onClick={() => fileRef.current.click()}><Icon name="upload" /> Importeren</button>
            <button className="btn btn-primary" onClick={create}><Icon name="plus" /> Nieuwe quiz</button>
          </div>
        </div>
        {err && <div className="error">{err}</div>}
        <div className="quiz-grid">
          {list && shown.map((q) => {
            const t = resolveTheme(q.theme);
            const canEdit = q.access !== 'host';
            const open = () => navigate(canEdit ? `/admin/quiz/${q.id}` : '/host');
            return (
              <article key={q.id} className={`quiz-card ${q.sharedRole ? 'is-shared' : ''}`}>
                {q.sharedRole && <span className="shared-flag"><Icon name="share" size={12} /> Gedeeld</span>}
                <button className="quiz-card-preview" style={themeVars(q.theme)} onClick={open}>
                  {t.backgroundImage && <span className="qcp-bg" style={{ backgroundImage: `url("${t.backgroundImage}")` }} />}
                  {t.logo ? <img src={t.logo} alt="" /> : <span className="qcp-title">{q.title}</span>}
                  <span className="qcp-bars"><i /><i /><i /><i /></span>
                </button>
                <div className="quiz-card-body">
                  <h3>{q.title}</h3>
                  {q.sharedRole
                    ? <p className="owner-line shared"><Icon name="share" size={13} /> Van {q.ownerName} · {q.sharedRole === 'edit' ? 'je mag bewerken' : 'je mag hosten'}</p>
                    : isAdmin && <p className="owner-line"><Icon name="users" size={13} /> {q.mine ? 'Jij' : q.ownerName}</p>}
                  {q.access === 'owner' && q.shares?.length > 0 && <p className="share-line">Gedeeld met {q.shares.map((x) => x.name).join(', ')}</p>}
                  <p className="muted small">{q.roundCount} {q.roundCount === 1 ? 'ronde' : 'rondes'} · {q.questionCount} vragen · {t.label}</p>
                  {q.youtube > 0 && <p className={`yt-line ${q.youtubeOffline === q.youtube ? 'ok' : ''}`}>{q.youtubeOffline === q.youtube ? `✓ Werkt zonder internet (${q.youtube} YouTube)` : `${q.youtube - q.youtubeOffline} van ${q.youtube} YouTube-fragmenten nog zonder reservebestand`}</p>}
                  <div className="row">
                    {canEdit
                      ? <button className="btn btn-sm btn-primary" onClick={open}><Icon name="edit" size={15} /> Bewerken</button>
                      : <button className="btn btn-sm btn-primary" onClick={open}><Icon name="play" size={15} /> Hosten</button>}
                    {q.access === 'owner' && <button className="btn btn-sm btn-icon" title="Delen" onClick={() => setSharing(q)}><Icon name="share" size={15} /></button>}
                    {canEdit && <button className="btn btn-sm btn-icon" title="Dupliceren" onClick={() => dup(q.id)}><Icon name="copy" size={15} /></button>}
                    {canEdit && <a className="btn btn-sm btn-icon" title="Exporteren" href={`/api/quizzes/${q.id}/export?key=${encodeURIComponent(getKey())}`}><Icon name="download" size={15} /></a>}
                    {q.access === 'owner' && <button className="btn btn-sm btn-icon danger" title="Verwijderen" onClick={() => del(q)}><Icon name="trash" size={15} /></button>}
                  </div>
                </div>
              </article>
            );
          })}
          {list && !list.length && <p className="muted">Nog geen quizzen. Maak je eerste quiz aan!</p>}
        </div>
        {sharing && <ShareDialog quiz={sharing} onClose={() => setSharing(null)} onSaved={() => { setSharing(null); load(); }} />}
      </main>
    </div>
  );
}

// ---------------- Delen ----------------
export function ShareDialog({ quiz, onClose, onSaved }) {
  const [people, setPeople] = useState(null);
  const [roles, setRoles] = useState(() => Object.fromEntries((quiz.shares || []).map((s) => [s.userId, s.role])));
  const [err, setErr] = useState('');
  useEffect(() => { api('/api/people').then(setPeople).catch((e) => setErr(e.message)); }, []);
  const others = (people || []).filter((p) => p.id !== quiz.ownerId);
  const save = async () => {
    const shares = Object.entries(roles).filter(([, r]) => r).map(([userId, role]) => ({ userId, role }));
    try { await api(`/api/quizzes/${quiz.id}/shares`, { method: 'PUT', body: { shares } }); onSaved(shares); } catch (e) { setErr(e.message); }
  };
  return (
    <div className="modal-back" onClick={onClose}>
      <div className="card modal share-modal" onClick={(e) => e.stopPropagation()}>
        <h2>"{quiz.title}" delen</h2>
        <p className="muted small">Kies per quizmaster wat hij of zij met deze quiz mag. Alleen de eigenaar en beheerders kunnen de quiz verwijderen of het delen aanpassen.</p>
        {people && !others.length && <p className="muted">Er zijn nog geen andere gebruikers. Een beheerder kan ze aanmaken onder Gebruikers.</p>}
        <div className="share-list">
          {others.map((p) => (
            <div key={p.id} className="share-row">
              <div><strong>{p.name}</strong> <span className="muted small">{p.username}{p.role === 'admin' ? ' · beheerder' : ''}</span></div>
              {p.role === 'admin'
                ? <span className="muted small">ziet alles al</span>
                : (
                  <div className="seg seg-sm">
                    {[['', 'Niet'], ['host', 'Alleen hosten'], ['edit', 'Bewerken']].map(([r, l]) => (
                      <button key={r} type="button" className={(roles[p.id] || '') === r ? 'on' : ''} onClick={() => setRoles({ ...roles, [p.id]: r })}>{l}</button>
                    ))}
                  </div>
                )}
            </div>
          ))}
        </div>
        <p className="muted small">Bewerken: vragen en thema aanpassen en de quiz hosten. Alleen hosten: de quiz starten en besturen, zonder te kunnen wijzigen.</p>
        {err && <div className="error">{err}</div>}
        <div className="row modal-actions">
          <button type="button" className="btn btn-ghost" onClick={onClose}>Annuleren</button>
          <button className="btn btn-primary" onClick={save} disabled={!people}>Opslaan</button>
        </div>
      </div>
    </div>
  );
}
