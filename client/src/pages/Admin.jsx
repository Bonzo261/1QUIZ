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
  const shown = (list || []).filter((q) => owner === 'all' || (owner === 'mine' ? q.mine : q.ownerId === owner));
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
            {isAdmin && (
              <select className="input input-sm" value={owner} onChange={(e) => setOwner(e.target.value)}>
                <option value="all">Alle quizmasters</option>
                <option value="mine">Mijn quizzen</option>
                {owners.filter(([id]) => id !== user.id).map(([id, n]) => <option key={id} value={id}>{n}</option>)}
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
            return (
              <article key={q.id} className="quiz-card">
                <button className="quiz-card-preview" style={themeVars(q.theme)} onClick={() => navigate(`/admin/quiz/${q.id}`)}>
                  {t.backgroundImage && <span className="qcp-bg" style={{ backgroundImage: `url("${t.backgroundImage}")` }} />}
                  {t.logo ? <img src={t.logo} alt="" /> : <span className="qcp-title">{q.title}</span>}
                  <span className="qcp-bars"><i /><i /><i /><i /></span>
                </button>
                <div className="quiz-card-body">
                  <h3>{q.title}</h3>
                  {isAdmin && <p className="owner-line"><Icon name="users" size={13} /> {q.mine ? 'Jij' : q.ownerName}</p>}
                  <p className="muted small">{q.roundCount} {q.roundCount === 1 ? 'ronde' : 'rondes'} · {q.questionCount} vragen · {t.label}</p>
                  <div className="row">
                    <button className="btn btn-sm btn-primary" onClick={() => navigate(`/admin/quiz/${q.id}`)}><Icon name="edit" size={15} /> Bewerken</button>
                    <button className="btn btn-sm btn-icon" title="Dupliceren" onClick={() => dup(q.id)}><Icon name="copy" size={15} /></button>
                    <a className="btn btn-sm btn-icon" title="Exporteren" href={`/api/quizzes/${q.id}/export?key=${encodeURIComponent(getKey())}`}><Icon name="download" size={15} /></a>
                    <button className="btn btn-sm btn-icon danger" title="Verwijderen" onClick={() => del(q)}><Icon name="trash" size={15} /></button>
                  </div>
                </div>
              </article>
            );
          })}
          {list && !list.length && <p className="muted">Nog geen quizzen. Maak je eerste quiz aan!</p>}
        </div>
      </main>
    </div>
  );
}
