import { useEffect, useRef, useState } from 'react';
import { getSocket } from '../api.js';
import { api, useGameState, emit, getKey } from '../api.js';
import { Logo, Login, useAdminLogin, Countdown, answerText, correctText, fmt, TYPE_LABELS, Icon, OptionBadge } from '../components/common.jsx';
import { navigate } from '../App.jsx';
import { initSender, watchCastSession } from '../cast.js';
import { resolveTheme } from '../theme.js';

const cmd = (action, extra = {}) => emit('host:cmd', { action, ...extra });
const pathCode = () => (location.pathname.split('/')[2] || '').toUpperCase();
const setPath = (code) => history.replaceState({}, '', code ? `/host/${code}` : '/host');
async function watch(code) { const r = await emit('host:watch', { code }); setPath(r.code); }

// Castknop: verschijnt alleen in Chrome en als CAST_APP_ID is ingesteld
function CastButton({ code }) {
  const [ready, setReady] = useState(false);
  const [casting, setCasting] = useState(false);
  const codeRef = useRef(code); codeRef.current = code;
  const watcher = useRef(null);
  useEffect(() => {
    let alive = true;
    fetch('/api/info').then((r) => r.json()).then((info) => initSender(info.castAppId)).then((ok) => {
      if (!alive || !ok) return;
      setReady(true);
      watcher.current = watchCastSession(() => codeRef.current, (st) => setCasting(st === 'SESSION_STARTED' || st === 'SESSION_RESUMED'));
    }).catch(() => {});
    return () => { alive = false; watcher.current?.stop?.(); };
  }, []);
  useEffect(() => { watcher.current?.send?.(); }, [code]);
  if (!ready) return null;
  return (
    <span className={`cast-btn btn btn-ghost ${casting ? 'on' : ''}`} title="Beamerscherm naar Chromecast sturen">
      <google-cast-launcher />{casting ? 'Wordt gecast' : 'Casten'}
    </span>
  );
}

export default function Host() {
  const [ok, onLogin, user] = useAdminLogin();
  if (ok === null) return null;
  if (!ok) return <Login onOk={onLogin} title="Quizmaster" />;
  return <HostPanel user={user} />;
}

const NEXT_LABEL = {
  lobby: 'Start de quiz',
  roundIntro: 'Open eerste vraag',
  question: 'Sluit antwoorden',
  locked: 'Toon het antwoord',
  final: null,
};

function HostPanel({ user }) {
  const { state, connected, now } = useGameState((s) => s.emit('host:hello', { token: getKey(), code: pathCode() }, (r) => setPath(r?.code)));
  useEffect(() => {
    const s = getSocket();
    const onEnded = () => setPath('');
    s.on('ended', onEnded);
    return () => s.off('ended', onEnded);
  }, []);

  useEffect(() => {
    const onKey = (e) => {
      if (['INPUT', 'TEXTAREA', 'SELECT'].includes(e.target.tagName)) return;
      if (e.code === 'Space' || e.code === 'ArrowRight') { e.preventDefault(); cmd('next'); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  if (!state) return <div className="admin-shell center-page muted">Verbinden…</div>;

  return (
    <div className="admin-shell host">
      <header className="admin-top">
        <div className="admin-brand"><Logo size="sm" /> <span className="admin-brand-sub">Quizmaster</span></div>
        <nav className="admin-nav">
          {state?.active && <button className="btn btn-ghost" onClick={() => watch('')}><Icon name="back" /> Overzicht</button>}
          <a className="btn btn-ghost" href={state?.code ? `/screen/${state.code}` : '/screen'} target="_blank" rel="noreferrer"><Icon name="screen" /> Beamerscherm openen</a>
          {state?.active && state.code && <CastButton code={state.code} />}
          <button className="btn btn-ghost" onClick={() => navigate('/admin')}>Quizzen beheren</button>
        </nav>
        <span className={`conn ${connected ? 'on' : ''}`}>{connected ? 'Verbonden' : 'Offline'}</span>
      </header>
      {!state.active ? <StartGame user={user} games={state.games || []} /> : state.blocked ? (
        <div className="admin-main narrow">
          <h1>Er loopt al een quiz</h1>
          <p className="muted"><b>{state.ownerName}</b> host op dit moment "{state.quiz.title}". Er kan één quiz tegelijk lopen. Zodra die klaar is, kun je hier je eigen quiz starten.</p>
        </div>
      ) : <Control state={state} now={now} user={user} />}
    </div>
  );
}

function StartGame({ user, games }) {
  const [quizzes, setQuizzes] = useState([]);
  const [sel, setSel] = useState('');
  const [mode, setMode] = useState('solo');
  useEffect(() => { api('/api/quizzes').then((l) => { setQuizzes(l); if (l[0]) { setSel(l[0].id); } }); }, []);
  useEffect(() => { const q = quizzes.find((x) => x.id === sel); if (q) api(`/api/quizzes/${q.id}`).then((f) => setMode(f.settings?.defaultMode || 'solo')); }, [sel, quizzes]);
  return (
    <div className="admin-main narrow">
      {games.length > 0 && (
        <>
          <h1>Lopende quizzen</h1>
          <p className="muted">{user?.role === 'admin' ? 'Als beheerder kun je elke lopende quiz besturen.' : 'Ga verder met een quiz die je al gestart hebt.'}</p>
          <div className="running-list">
            {games.map((g) => (
              <div key={g.code} className="running-item">
                <code>{g.code}</code>
                <span><strong>{g.title}</strong><small>{g.mine ? 'Jouw quiz' : `door ${g.ownerName}`} · {PHASE_NAMES[g.phase]} · {g.playerCount} spelers</small></span>
                <button className="btn btn-primary btn-sm" onClick={() => watch(g.code)}>Besturen</button>
              </div>
            ))}
          </div>
        </>
      )}
      <h1 style={games.length ? { marginTop: 24 } : undefined}>Nieuwe quiz starten</h1>
      <p className="muted">Kies een quiz. Elke quiz krijgt een eigen spelcode en beamerscherm, dus meerdere quizzen kunnen tegelijk lopen.</p>
      <div className="quiz-pick">
        {quizzes.map((q) => {
          const t = resolveTheme(q.theme);
          return (
            <button key={q.id} className={`quiz-pick-item ${sel === q.id ? 'on' : ''}`} onClick={() => setSel(q.id)}>
              <span className="swatch" style={{ background: `linear-gradient(135deg, ${t.primary}, ${t.accent})` }} />
              <span><strong>{q.title}</strong><small>{q.roundCount} rondes · {q.questionCount} vragen{q.sharedRole ? ` · gedeeld door ${q.ownerName}` : user?.role === 'admin' && !q.mine ? ` · van ${q.ownerName}` : ''}</small></span>
            </button>
          );
        })}
        {!quizzes.length && <p className="muted">Nog geen quizzen. <a href="/admin">Maak er een aan</a>.</p>}
      </div>
      {(() => {
        const q = quizzes.find((x) => x.id === sel);
        const missing = q ? q.youtube - q.youtubeOffline : 0;
        return missing > 0 && (
          <div className="offline-warn">
            {missing} van de {q.youtube} YouTube-fragmenten {missing === 1 ? 'heeft' : 'hebben'} geen reservebestand. Zonder internet op de beamer-pc {missing === 1 ? 'speelt die' : 'spelen die'} niet af.
            {' '}Voeg ze toe in de quizeditor bij de vraag.
          </div>
        );
      })()}
      <div className="seg">
        <button className={mode === 'solo' ? 'on' : ''} onClick={() => setMode('solo')}>Individueel</button>
        <button className={mode === 'team' ? 'on' : ''} onClick={() => setMode('team')}>In teams</button>
      </div>
      <button className="btn btn-primary btn-lg" disabled={!sel} onClick={async () => { const r = await cmd('create', { quizId: sel, mode }); if (r.code) setPath(r.code); }}>Open de lobby</button>
    </div>
  );
}

function Control({ state, now, user }) {
  const { phase } = state;
  const q = state.question;
  const isLastQ = state.round && state.q >= state.round.questionCount - 1;
  const isLastRound = state.r >= state.roundCount - 1;
  let nextLabel = NEXT_LABEL[phase];
  if (phase === 'reveal') nextLabel = isLastQ ? 'Toon tussenstand' : 'Volgende vraag';
  if (phase === 'roundEnd') nextLabel = isLastRound ? 'Toon eindstand' : 'Volgende ronde';

  const confirmEnd = () => { if (confirm('Quiz beëindigen? De huidige stand gaat verloren.')) cmd('end'); };
  const confirmRestart = () => { if (confirm('Opnieuw beginnen met dezelfde spelers? Alle antwoorden worden gewist.')) cmd('restart'); };

  return (
    <div className="host-grid">
      <aside className="host-outline card">
        <div className="outline-head">
          <strong>{state.quiz.title}</strong>
          <span className="host-code">Spelcode <b>{state.code}</b></span>
          <small className="muted">{state.mode === 'team' ? 'Teams' : 'Individueel'}{state.ownerName && user && state.ownerName !== user.name ? ` · gestart door ${state.ownerName}` : ''}</small>
        </div>
        <button className={`ol-item ${phase === 'lobby' ? 'on' : ''}`} onClick={() => cmd('goto', { phase: 'lobby' })}>Lobby</button>
        {state.outline.map((r, ri) => (
          <div key={ri} className="ol-round">
            <button className={`ol-item ol-round-title ${phase === 'roundIntro' && state.r === ri ? 'on' : ''}`} onClick={() => cmd('goto', { phase: 'roundIntro', r: ri })}>
              {ri + 1}. {r.title}
            </button>
            {r.questions.map((qq, qi) => {
              const on = ['question', 'locked', 'reveal'].includes(phase) && state.r === ri && state.q === qi;
              return (
                <button key={qq.id} className={`ol-item ol-q ${on ? 'on' : ''} ${qq.revealed ? 'done' : ''}`}
                  onClick={() => { if (!on && confirm(`Naar vraag ${qi + 1} springen? Deze vraag gaat (opnieuw) open.`)) cmd('goto', { phase: 'question', r: ri, q: qi }); }}>
                  <span className="ol-n">{qi + 1}</span><span className="ol-t">{qq.text || '(geen tekst)'}</span>
                  {qq.revealed && <Icon name="check" size={14} />}
                </button>
              );
            })}
            <button className={`ol-item ol-sub ${phase === 'roundEnd' && state.r === ri ? 'on' : ''}`} onClick={() => cmd('goto', { phase: 'roundEnd', r: ri })}>Tussenstand</button>
          </div>
        ))}
        <button className={`ol-item ${phase === 'final' ? 'on' : ''}`} onClick={() => cmd('goto', { phase: 'final' })}>Eindstand</button>
        <div className="outline-foot">
          <button className="btn btn-ghost btn-sm" onClick={() => cmd('reloadQuiz')} title="Wijzigingen uit de editor doorvoeren">Quiz herladen</button>
          <button className="btn btn-ghost btn-sm" onClick={confirmRestart}>Herstart</button>
          <button className="btn btn-danger btn-sm" onClick={confirmEnd}>Beëindigen</button>
        </div>
      </aside>

      <section className="host-center">
        <div className="card host-now">
          <div className="host-now-head">
            <span className={`phase-pill ph-${phase}`}>{PHASE_NAMES[phase]}</span>
            {state.round && phase !== 'lobby' && phase !== 'final' && <span className="muted">Ronde {state.r + 1}: {state.round.title}</span>}
            {q && <span className="muted">· Vraag {state.q + 1}/{state.round.questionCount}</span>}
          </div>

          {q ? (
            <>
              <h2 className="host-q">{q.text}</h2>
              <div className="host-q-meta">
                <span className="tag">{TYPE_LABELS[q.type]}</span>
                <span className="tag">{q.points} pnt</span>
                {q.media?.url && <span className="tag">{q.media.type === 'audio' ? '🎵 audio' : q.media.type === 'video' ? '🎬 video' : q.media.type === 'youtube' ? (q.media.hideVideo ? '▶ YouTube (geluid)' : '▶ YouTube') : '🖼️ afbeelding'}</span>}
                <span className="tag good">Antwoord: {correctText(q)}</span>
              </div>
              {q.type === 'multiple' && (
                <ul className="host-opts">
                  {q.options.map((o, i) => (
                    <li key={i} className={i === q.correct ? 'good' : ''}><OptionBadge i={i} /> {o} <em>{state.distribution?.[i] || 0}</em></li>
                  ))}
                </ul>
              )}
            </>
          ) : (
            <div className="host-empty">
              {phase === 'lobby' && <p>Spelers melden zich aan via het beamerscherm. Start als iedereen binnen is.</p>}
              {phase === 'roundIntro' && <p>Het beamerscherm toont de introductie van <b>{state.round.title}</b>. Spelers kunnen nu hun joker inzetten.</p>}
              {phase === 'roundEnd' && <p>Het beamerscherm toont de tussenstand.</p>}
              {phase === 'final' && <p>🏆 De eindstand staat op het scherm. Gefeliciteerd aan de winnaar!</p>}
            </div>
          )}

          <div className="host-actions">
            {nextLabel && (
              <button className="btn btn-primary btn-lg btn-next" onClick={() => cmd('next')}>
                <Icon name="next" /> {nextLabel} <kbd>spatie</kbd>
              </button>
            )}
            {phase === 'question' && (
              <>
                <Countdown openedAt={state.openedAt} endsAt={state.endsAt} now={now} size={64} />
                <button className="btn" onClick={() => cmd('addTime', { seconds: 15 })}>+15 s</button>
              </>
            )}
            {phase === 'locked' && <button className="btn" onClick={() => cmd('addTime', { seconds: 15 })}>Heropen +15 s</button>}
            {q?.media && q.media.type !== 'image' && (
              <div className="media-ctl">
                <button className="btn btn-icon" title="Afspelen" onClick={() => cmd('media', { media: 'play' })}><Icon name="play" /></button>
                <button className="btn btn-icon" title="Pauzeren" onClick={() => cmd('media', { media: 'pause' })}><Icon name="pause" /></button>
                <button className="btn btn-icon" title="Opnieuw" onClick={() => cmd('media', { media: 'restart' })}><Icon name="restart" /></button>
              </div>
            )}
          </div>
        </div>

        {q && <Answers state={state} />}
      </section>

      <aside className="host-side card">
        <div className="side-head"><strong>Stand</strong><span className="muted">{state.playerCount} {state.mode === 'team' ? 'teams' : 'spelers'}</span></div>
        <ol className="host-standings">
          {state.standings.map((p) => (
            <li key={p.id} className={p.connected ? '' : 'off'}>
              <span className="st-rank">{p.rank}</span>
              <span className="st-name" title={p.connected ? 'Verbonden' : 'Niet verbonden'}>
                <i className={`conn-dot ${p.connected ? 'on' : ''}`} />{p.name}{p.jokerRound != null && <small> 🃏R{p.jokerRound + 1}</small>}
              </span>
              <span className="st-score">{fmt(p.score)}</span>
              <button className="btn-x" title="Verwijderen" onClick={() => confirm(`${p.name} verwijderen?`) && cmd('kick', { pid: p.id })}>×</button>
            </li>
          ))}
          {!state.standings.length && <li className="muted">Nog niemand binnen.</li>}
        </ol>
        <div className="seg small">
          <button className={state.mode === 'solo' ? 'on' : ''} onClick={() => cmd('mode', { mode: 'solo' })}>Individueel</button>
          <button className={state.mode === 'team' ? 'on' : ''} onClick={() => cmd('mode', { mode: 'team' })}>Teams</button>
        </div>
      </aside>
    </div>
  );
}

const PHASE_NAMES = {
  lobby: 'Lobby', roundIntro: 'Ronde-intro', question: 'Vraag open', locked: 'Gesloten',
  reveal: 'Antwoord getoond', roundEnd: 'Tussenstand', final: 'Eindstand',
};

function Answers({ state }) {
  const q = state.question;
  const list = state.answers || [];
  const missing = state.standings.filter((p) => !list.some((a) => a.pid === p.id));
  const judge = (pid, value) => cmd('judge', { qid: q.id, pid, value });
  return (
    <div className="card host-answers">
      <div className="side-head">
        <strong>Antwoorden ({list.length}/{state.playerCount})</strong>
        {(q.type === 'open' || q.type === 'estimate') && <span className="muted small">Automatisch nagekeken. Klik ✓ of ✗ om te corrigeren.</span>}
      </div>
      <table className="ans-table">
        <tbody>
          {list.map((a) => (
            <tr key={a.pid} className={a.correct ? 'good' : 'bad'}>
              <td className="ans-name">{a.name}</td>
              <td className="ans-val">{answerText(q, a.value)}</td>
              <td className="ans-pts">{a.correct ? `+${fmt(a.points)}` : ''}</td>
              <td className="ans-judge">
                <button className={`jbtn ok ${a.correct ? 'on' : ''} ${a.override === true ? 'forced' : ''}`} onClick={() => judge(a.pid, a.override === true ? null : true)} title="Goed rekenen"><Icon name="check" size={16} /></button>
                <button className={`jbtn no ${!a.correct ? 'on' : ''} ${a.override === false ? 'forced' : ''}`} onClick={() => judge(a.pid, a.override === false ? null : false)} title="Fout rekenen"><Icon name="x" size={16} /></button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {missing.length > 0 && <p className="muted small">Nog geen antwoord: {missing.map((p) => p.name).join(', ')}</p>}
    </div>
  );
}
