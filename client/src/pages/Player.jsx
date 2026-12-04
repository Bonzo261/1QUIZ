import { useEffect, useState } from 'react';
import { useGameState, emit, getSocket } from '../api.js';
import { Logo, Themed, Countdown, Media, OptionBadge, correctText, answerText, Standings, fmt, TYPE_LABELS } from '../components/common.jsx';
import { OPTION_COLORS, LETTERS } from '../theme.js';

const TOKEN_KEY = 'quiz-player-token';
const loadToken = (gid) => { try { return JSON.parse(localStorage.getItem(TOKEN_KEY) || '{}'); } catch { return {}; } };

export default function Player() {
  const [pid, setPid] = useState(null);
  const { state, connected, now } = useGameState((s) => {
    const saved = loadToken();
    s.emit('player:hello', { token: saved.token }, (r) => setPid(r?.pid || null));
  });

  useEffect(() => {
    const s = getSocket();
    const onKick = () => { setPid(null); try { localStorage.removeItem(TOKEN_KEY); } catch {} };
    s.on('kicked', onKick);
    return () => s.off('kicked', onKick);
  }, []);

  // Nieuw spel gestart: oude sessie vergeten
  useEffect(() => { if (state && (!state.active || (state.me === null && pid))) setPid(null); }, [state, pid]);

  if (!state) return <Splash text="Verbinden…" />;
  if (!state.active) return <Splash text="Er is nog geen quiz gestart." sub="Houd dit scherm open; je kunt meedoen zodra de quizmaster de quiz opent." pulse />;

  return (
    <Themed theme={state.quiz.theme} className="player">
      {!connected && <div className="offline-banner">Verbinding verbroken, opnieuw verbinden…</div>}
      {!state.me ? <Join state={state} onJoined={setPid} /> : <Play state={state} now={now} />}
    </Themed>
  );
}

function Splash({ text, sub, pulse }) {
  return (
    <Themed theme={{ preset: '1quiz' }} className="player">
      <div className="player-center">
        <Logo size="lg" pulse={pulse} />
        <h2 className="h-title">{text}</h2>
        {sub && <p className="muted">{sub}</p>}
      </div>
    </Themed>
  );
}

function Join({ state, onJoined }) {
  const [name, setName] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const team = state.mode === 'team';
  const submit = async (e) => {
    e.preventDefault();
    setBusy(true); setErr('');
    const r = await emit('player:join', { name });
    setBusy(false);
    if (r.error) return setErr(r.error);
    try { localStorage.setItem(TOKEN_KEY, JSON.stringify({ token: r.token, gameId: state.gameId })); } catch {}
    onJoined(r.pid);
  };
  return (
    <div className="player-center">
      <QuizHeaderBig quiz={state.quiz} />
      <form className="join-card card" onSubmit={submit}>
        <label className="label">{team ? 'Teamnaam' : 'Jouw naam'}</label>
        <input className="input input-lg" autoFocus maxLength={24} value={name} onChange={(e) => setName(e.target.value)} placeholder={team ? 'bijv. De Fraggers' : 'bijv. Bonne'} />
        {err && <div className="error">{err}</div>}
        <button className="btn btn-primary btn-lg btn-block" disabled={busy || !name.trim()}>Meedoen</button>
      </form>
      <p className="muted small">{state.playerCount} {state.playerCount === 1 ? (team ? 'team' : 'speler') : (team ? 'teams' : 'spelers')} binnen</p>
    </div>
  );
}

function QuizHeaderBig({ quiz }) {
  return (
    <div className="quiz-head-big">
      {quiz.theme?.logo ? <img className="quiz-logo" src={quiz.theme.logo} alt="" /> : <Logo size="lg" />}
      <h1 className="h-title">{quiz.title}</h1>
    </div>
  );
}

function Play({ state, now }) {
  const { me, phase } = state;
  return (
    <div className="player-play">
      <header className="player-bar">
        <div className="pb-name">{me.name}</div>
        <div className="pb-score"><span>{fmt(me.score)}</span> pnt{me.rank ? <em>#{me.rank}</em> : null}</div>
      </header>
      <main className="player-main">
        {phase === 'lobby' && <Lobby state={state} />}
        {phase === 'roundIntro' && <RoundIntro state={state} />}
        {['question', 'locked'].includes(phase) && <Question key={state.question?.id} state={state} now={now} />}
        {phase === 'reveal' && <Reveal state={state} />}
        {phase === 'roundEnd' && <RoundEnd state={state} />}
        {phase === 'final' && <Final state={state} />}
      </main>
    </div>
  );
}

function JokerButton({ state }) {
  const { me, quiz, phase } = state;
  if (!quiz.settings?.joker) return null;
  if (me.jokerRound != null) {
    return <div className="joker-note">🃏 Joker ingezet op ronde {me.jokerRound + 1}. Punten tellen dubbel!</div>;
  }
  const label = phase === 'lobby' ? 'Joker inzetten op ronde 1' : `Joker inzetten op deze ronde`;
  return (
    <button className="btn btn-joker" onClick={() => emit('player:joker')}>
      🃏 {label}<small>Je kunt dit maar één keer per quiz doen</small>
    </button>
  );
}

function Lobby({ state }) {
  return (
    <div className="player-center">
      <div className="check-big">✓</div>
      <h2 className="h-title">Je bent binnen!</h2>
      <p className="muted">Kijk naar het grote scherm. De quizmaster start zo.</p>
      <JokerButton state={state} />
    </div>
  );
}

function RoundIntro({ state }) {
  return (
    <div className="player-center">
      <div className="eyebrow">Ronde {state.r + 1} van {state.roundCount}</div>
      <h2 className="h-title xl">{state.round?.title}</h2>
      {state.round?.description && <p className="muted">{state.round.description}</p>}
      <p className="muted small">{state.round?.questionCount} vragen</p>
      <JokerButton state={state} />
    </div>
  );
}

function Question({ state, now }) {
  const q = state.question;
  const locked = state.phase === 'locked';
  const [draft, setDraft] = useState(state.myAnswer ?? '');
  const [sent, setSent] = useState(state.myAnswer != null);
  const send = async (value) => {
    if (locked) return;
    const r = await emit('player:answer', { value });
    if (r.ok) setSent(true);
  };
  const mine = state.myAnswer;

  return (
    <div className="pq">
      <div className="pq-meta">
        <span className="eyebrow">Vraag {state.questionNumber} · {TYPE_LABELS[q.type]}</span>
        <span className="eyebrow">{q.points} {q.points === 1 ? 'punt' : 'punten'}</span>
      </div>
      {!locked && <Countdown variant="bar" openedAt={state.openedAt} endsAt={state.endsAt} now={now} />}
      <h2 className="pq-text">{q.text}</h2>
      {q.media?.type === 'image' && !q.media.hidden && <Media media={q.media} className="pq-media" />}
      {q.media && q.media.type !== 'image' && (
        <div className="pq-media-note">{q.media.type === 'audio' ? '🎵 Luister naar het grote scherm' : '🎬 Kijk naar het grote scherm'}</div>
      )}
      {q.media?.hidden && <div className="pq-media-note">🖼️ Kijk naar het grote scherm</div>}

      {locked && <div className="locked-banner">⏱ Tijd is om! Antwoorden zijn gesloten.</div>}

      {q.type === 'multiple' && (
        <div className={`pq-options n${q.options.length}`}>
          {q.options.map((o, i) => (
            <button key={i} disabled={locked} className={`pq-opt ${mine === i ? 'chosen' : ''} ${mine != null && mine !== i ? 'dim' : ''}`}
              style={{ '--c': OPTION_COLORS[i] }} onClick={() => send(i)}>
              <b>{LETTERS[i]}</b><span>{o}</span>
            </button>
          ))}
        </div>
      )}

      {q.type === 'truefalse' && (
        <div className="pq-options n2">
          {[true, false].map((v, i) => (
            <button key={String(v)} disabled={locked} className={`pq-opt tf ${mine === v ? 'chosen' : ''} ${mine != null && mine !== v ? 'dim' : ''}`}
              style={{ '--c': v ? '#10b981' : '#f43f5e' }} onClick={() => send(v)}>
              <b>{v ? '✓' : '✗'}</b><span>{v ? 'Waar' : 'Niet waar'}</span>
            </button>
          ))}
        </div>
      )}

      {(q.type === 'open' || q.type === 'estimate') && (
        <form className="pq-input" onSubmit={(e) => { e.preventDefault(); if (String(draft).trim()) send(draft); }}>
          <div className="input-wrap">
            <input className="input input-lg" disabled={locked} value={draft}
              inputMode={q.type === 'estimate' ? 'decimal' : 'text'}
              placeholder={q.type === 'estimate' ? 'Jouw schatting' : 'Typ je antwoord'}
              onChange={(e) => { setDraft(e.target.value); setSent(false); }} autoComplete="off" />
            {q.unit && <span className="unit">{q.unit}</span>}
          </div>
          <button className="btn btn-primary btn-lg btn-block" disabled={locked || !String(draft).trim() || (sent && draft === mine)}>
            {mine != null && sent && draft === mine ? 'Verstuurd ✓' : mine != null ? 'Antwoord wijzigen' : 'Versturen'}
          </button>
        </form>
      )}

      {mine != null && !locked && <p className="muted small center">Antwoord ontvangen. Je kunt het nog wijzigen tot de tijd om is.</p>}
      {mine == null && locked && <p className="muted center">Je hebt geen antwoord gegeven.</p>}
    </div>
  );
}

function Reveal({ state }) {
  const q = state.question;
  const res = state.result;
  const answered = state.myAnswer != null;
  return (
    <div className="player-center reveal">
      <div className={`result-badge ${res?.correct ? 'good' : 'bad'}`}>{res?.correct ? '✓' : '✗'}</div>
      <h2 className="h-title">{res?.correct ? 'Goed!' : answered ? 'Helaas…' : 'Geen antwoord'}</h2>
      {res?.correct && <div className="points-pop">+{fmt(res.points)}</div>}
      <div className="card reveal-card">
        <div className="label">Juiste antwoord</div>
        <div className="reveal-answer">{correctText(q)}</div>
        {answered && <><div className="label">Jouw antwoord</div><div>{answerText(q, state.myAnswer)}</div></>}
        {q.explanation && <p className="muted small">{q.explanation}</p>}
      </div>
    </div>
  );
}

function RoundEnd({ state }) {
  return (
    <div className="player-center">
      <div className="eyebrow">Einde ronde {state.r + 1}</div>
      <div className="big-rank">#{state.me.rank}</div>
      <p className="muted">met {fmt(state.me.score)} punten</p>
      <div className="card full"><Standings list={state.standings} highlight={state.me.id} /></div>
    </div>
  );
}

function Final({ state }) {
  const medal = ['🥇', '🥈', '🥉'][state.me.rank - 1];
  return (
    <div className="player-center">
      <div className="eyebrow">Eindstand</div>
      <div className="big-rank">{medal || `#${state.me.rank}`}</div>
      <h2 className="h-title">{state.me.rank === 1 ? 'Gewonnen!' : `Plek ${state.me.rank}`}</h2>
      <p className="muted">{fmt(state.me.score)} punten. Bedankt voor het meedoen!</p>
      <div className="card full"><Standings list={state.standings} highlight={state.me.id} /></div>
    </div>
  );
}
