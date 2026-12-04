import { useEffect, useState } from 'react';
import { api } from '../api.js';
import { Login, useAdminLogin, Icon } from '../components/common.jsx';
import { AdminTop } from './Admin.jsx';

const ROLE_LABEL = { admin: 'Beheerder', quizmaster: 'Quizmaster' };

// ---------------- Gebruikersbeheer (alleen beheerders) ----------------
export function Users() {
  const [ok, onLogin, user] = useAdminLogin();
  if (ok === null) return null;
  if (!ok) return <Login onOk={onLogin} title="Quizbeheer" />;
  if (user.role !== 'admin') {
    return <div className="admin-shell"><AdminTop /><main className="admin-main"><h1>Geen toegang</h1><p className="muted">Alleen beheerders kunnen gebruikers beheren.</p></main></div>;
  }
  return <UserList me={user} />;
}

function UserList({ me }) {
  const [list, setList] = useState([]);
  const [editing, setEditing] = useState(null); // null | 'new' | user
  const [err, setErr] = useState('');
  const load = () => api('/api/users').then(setList).catch((e) => setErr(e.message));
  useEffect(() => { load(); }, []);

  const del = async (u) => {
    if (!confirm(`${u.name} verwijderen? ${u.quizCount ? `Zijn ${u.quizCount} quiz(zen) gaan naar jou.` : ''}`)) return;
    try { await api(`/api/users/${u.id}`, { method: 'DELETE' }); load(); } catch (e) { setErr(e.message); }
  };

  return (
    <div className="admin-shell">
      <AdminTop />
      <main className="admin-main">
        <div className="page-head">
          <div>
            <h1>Gebruikers</h1>
            <p className="muted">Quizmasters zien en hosten alleen hun eigen quizzen. Beheerders zien alles en beheren de gebruikers.</p>
          </div>
          <button className="btn btn-primary" onClick={() => setEditing('new')}><Icon name="plus" /> Nieuwe gebruiker</button>
        </div>
        {err && <div className="error">{err}</div>}
        <div className="card user-table-card">
          <table className="user-table">
            <thead><tr><th>Naam</th><th>Gebruikersnaam</th><th>Rol</th><th>Quizzen</th><th /></tr></thead>
            <tbody>
              {list.map((u) => (
                <tr key={u.id}>
                  <td><strong>{u.name}</strong>{u.id === me.id && <span className="tag">jij</span>}</td>
                  <td className="muted">{u.username}</td>
                  <td><span className={`role-pill r-${u.role}`}>{ROLE_LABEL[u.role]}</span></td>
                  <td>{u.quizCount}</td>
                  <td className="ut-actions">
                    <button className="btn btn-sm" onClick={() => setEditing(u)}><Icon name="edit" size={14} /> Wijzigen</button>
                    {u.id !== me.id && <button className="btn btn-sm btn-icon danger" title="Verwijderen" onClick={() => del(u)}><Icon name="trash" size={14} /></button>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {editing && <UserDialog user={editing === 'new' ? null : editing} me={me} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); load(); }} />}
      </main>
    </div>
  );
}

function UserDialog({ user, me, onClose, onSaved }) {
  const [f, setF] = useState({ name: user?.name || '', username: user?.username || '', role: user?.role || 'quizmaster', password: '' });
  const [err, setErr] = useState('');
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const save = async (e) => {
    e.preventDefault();
    setErr('');
    try {
      if (user) {
        const body = { name: f.name, username: f.username, role: f.role };
        if (f.password) body.password = f.password;
        await api(`/api/users/${user.id}`, { method: 'PUT', body });
      } else {
        await api('/api/users', { method: 'POST', body: f });
      }
      onSaved();
    } catch (e2) { setErr(e2.message); }
  };
  return (
    <div className="modal-back" onClick={onClose}>
      <form className="card modal" onClick={(e) => e.stopPropagation()} onSubmit={save}>
        <h2>{user ? 'Gebruiker wijzigen' : 'Nieuwe gebruiker'}</h2>
        <label className="label">Naam</label>
        <input className="input" autoFocus value={f.name} onChange={set('name')} placeholder="bijv. Kees" />
        <label className="label">Gebruikersnaam <span className="muted">(om mee in te loggen)</span></label>
        <input className="input" value={f.username} onChange={set('username')} placeholder="bijv. kees" autoComplete="off" />
        <label className="label">Rol</label>
        <div className="seg">
          <button type="button" className={f.role === 'quizmaster' ? 'on' : ''} onClick={() => setF({ ...f, role: 'quizmaster' })}>Quizmaster</button>
          <button type="button" className={f.role === 'admin' ? 'on' : ''} disabled={user?.id === me.id} onClick={() => setF({ ...f, role: 'admin' })}>Beheerder</button>
        </div>
        <label className="label">{user ? 'Nieuw wachtwoord' : 'Wachtwoord'} <span className="muted">{user ? '(leeg laten om niet te wijzigen)' : '(minstens 6 tekens)'}</span></label>
        <input className="input" type="text" value={f.password} onChange={set('password')} autoComplete="new-password" />
        {err && <div className="error" style={{ marginTop: 12 }}>{err}</div>}
        <div className="row modal-actions">
          <button type="button" className="btn btn-ghost" onClick={onClose}>Annuleren</button>
          <button className="btn btn-primary">{user ? 'Opslaan' : 'Aanmaken'}</button>
        </div>
      </form>
    </div>
  );
}

// ---------------- Eigen account ----------------
export function Account() {
  const [ok, onLogin, user] = useAdminLogin();
  const [f, setF] = useState({ current: '', password: '', repeat: '' });
  const [msg, setMsg] = useState(null);
  if (ok === null) return null;
  if (!ok) return <Login onOk={onLogin} title="Quizbeheer" />;
  const save = async (e) => {
    e.preventDefault();
    if (f.password !== f.repeat) return setMsg({ err: 'De nieuwe wachtwoorden zijn niet gelijk.' });
    try {
      await api('/api/me/password', { method: 'PUT', body: { current: f.current, password: f.password } });
      setF({ current: '', password: '', repeat: '' });
      setMsg({ ok: 'Je wachtwoord is gewijzigd.' });
    } catch (e2) { setMsg({ err: e2.message }); }
  };
  return (
    <div className="admin-shell">
      <AdminTop />
      <main className="admin-main narrow">
        <h1>{user.name}</h1>
        <p className="muted">Ingelogd als <b>{user.username}</b> · {ROLE_LABEL[user.role]}</p>
        <form className="card form account-form" onSubmit={save}>
          <h2>Wachtwoord wijzigen</h2>
          <label className="label">Huidig wachtwoord</label>
          <input className="input" type="password" autoComplete="current-password" value={f.current} onChange={(e) => setF({ ...f, current: e.target.value })} />
          <label className="label">Nieuw wachtwoord</label>
          <input className="input" type="password" autoComplete="new-password" value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} />
          <label className="label">Herhaal nieuw wachtwoord</label>
          <input className="input" type="password" autoComplete="new-password" value={f.repeat} onChange={(e) => setF({ ...f, repeat: e.target.value })} />
          {msg?.err && <div className="error" style={{ marginTop: 12 }}>{msg.err}</div>}
          {msg?.ok && <div className="success">{msg.ok}</div>}
          <div className="row modal-actions"><button className="btn btn-primary" disabled={!f.current || !f.password}>Wachtwoord opslaan</button></div>
        </form>
      </main>
    </div>
  );
}
