import { useEffect, useState } from 'react';
import Player from './pages/Player.jsx';
import Screen from './pages/Screen.jsx';
import Host from './pages/Host.jsx';
import Admin from './pages/Admin.jsx';
import Editor from './pages/Editor.jsx';
import { Users, Account } from './pages/Users.jsx';
import Log from './pages/Log.jsx';
import Results, { FameScreen, Backup } from './pages/Results.jsx';

// Minimale router op basis van het pad
export function navigate(to) {
  window.history.pushState({}, '', to);
  window.dispatchEvent(new PopStateEvent('popstate'));
}

export default function App() {
  const [path, setPath] = useState(window.location.pathname);
  useEffect(() => {
    const on = () => setPath(window.location.pathname);
    window.addEventListener('popstate', on);
    return () => window.removeEventListener('popstate', on);
  }, []);

  if (path.startsWith('/screen')) return <Screen />;
  if (path.startsWith('/cast')) return <Screen cast />;
  if (path.startsWith('/host')) return <Host />;
  const m = path.match(/^\/admin\/quiz\/([\w-]+)/);
  if (m) return <Editor id={m[1]} />;
  if (path.startsWith('/admin/users')) return <Users />;
  if (path.startsWith('/admin/log')) return <Log />;
  if (path.startsWith('/admin/results')) return <Results />;
  if (path.startsWith('/admin/backup')) return <Backup />;
  if (path.startsWith('/fame')) return <FameScreen />;
  if (path.startsWith('/admin/account')) return <Account />;
  if (path.startsWith('/admin')) return <Admin />;
  return <Player />;
}
