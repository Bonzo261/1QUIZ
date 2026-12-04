import { useEffect, useState } from 'react';
import { useGameState, emit, getSocket } from '../api.js';
import { Logo, Themed, Countdown, Media, OptionBadge, correctText, answerText, Standings, AnimatedStandings, CountUp, animationsOn, fmt, TYPE_LABELS } from '../components/common.jsx';
import { OPTION_COLORS, LETTERS } from '../theme.js';

const TOKENS_KEY = 'quiz-player-tokens'; // { SPELCODE: token }
const LAST_KEY = 'quiz-player-last';
const ls = {
  get: (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } },
  set: (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} },
};
const urlCode = () => (new URLSearchParams(location.search).get('c') || '').toUpperCase();
function setUrlCode(code) {
  const u = new URL(location.href);
  if (code) u.searchParams.set('c', code); else u.searchParams.delete('c');
  history.replaceState({}, '', u);
}

function hello(code) {
  const tokens = ls.get(TOKENS_KEY, {});
  getSocket().emit('player:hello', { code, token: code ? tokens[code] : undefined });
}

export default function Player() {
  const [ended, setEnded] = useState(null);
  const { state, connected, now } = useGameState(() => hello(urlCode() || ls.get(LAST_KEY, '')));

  useEffect(() => {
    const s = getSocket();
    const onKick = () => {
      const tokens = ls.get(TOKENS_KEY, {}); delete tokens[urlCode()]; ls.set(TOKENS_KEY, tokens);
      hello(urlCode());
    };
    const onEnded = ({ title }) => { setEnded(title); setUrlCode(''); ls.set(LAST_KEY, ''); };
    s.on('kicked', onKick);
    s.on('ended', onEnded);
    return () => { s.off('kicked', onKick); s.off('ended', onEnded); };
  }, []);

  // Code in de adresbalk bijhouden, zodat herladen in hetzelfde spel uitkomt
  useEffect(() => {
    if (state?.active && state.code) { setUrlCode(state.code); ls.set(LAST_KEY, state.code); setEnded(null); }
  }, [state?.active, state?.code]);

  // Precies één spel bezig en nog geen code? Dan meteen dat spel kiezen.
  useEffect(() => {
    if (state && !state.active && !ended && state.games?.length === 1 && !urlCode()) hello(state.games[0].code);
  }, [state, ended]);

  if (!state) return <Splash text="Verbinden…" />;
  if (!state.active) return <PickGame games={state.games || []} ended={ended} />;

  return (
    <Themed theme={state.quiz.theme} className={`player ${animationsOn(state.quiz) ? '' : 'anim-off'}`}>
      {!connected && <div className="offline-banner">Verbinding verbroken, opnieuw verbinden…</div>}
      {!state.me ? <Join state={state} /> : <Play state={state} now={now} />}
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

// Spelcode invoeren of een lopend spel kiezen
function PickGame({ games, ended }) {
  const [code, setCode] = useState(urlCode());
  const [err, setErr] = useState('');
  const go = (c) => {
    c = String(c || '').trim().toUpperCase();
    if (!c) return;
    if (!games.some((g) => g.code === c)) return setErr('Deze spelcode bestaat niet. Kijk nog eens op het grote scherm.');
    setErr(''); setUrlCode(c); hello(c);
  };
  return (
    <Themed theme={{ preset: '1quiz' }} className="player">
      <div className="player-center">
        <Logo size="lg" pulse={!games.length} />
        {ended && <p className="ended-note">De quiz “{ended}” is afgelopen. Bedankt voor het meedoen!</p>}
        {games.length ? (
          <>
            <h2 className="h-title">Doe mee met een quiz</h2>
            <form className="join-card card" onSubmit={(e) => { e.preventDefault(); go(code); }}>
              <label className="label">Spelcode</label>
              <input className="input input-lg code-input" maxLength={4} value={code} autoCapitalize="characters" autoComplete="off"
                onChange={(e) => setCode(e.target.value.toUpperCase())} placeholder="ABCD" />
              {err && <div className="error">{err}</div>}
              <button className="btn btn-primary btn-lg btn-block" disabled={code.length < 4}>Verder</button>
            </form>
            {games.length > 1 && (
              <div className="game-pick">
                <div className="eyebrow">Of kies een quiz</div>
                {games.map((g) => (
                  <button key={g.code} className="game-pick-item card" onClick={() => go(g.code)}>
                    <span><strong>{g.title}</strong><small>{g.ownerName ? `door ${g.ownerName} · ` : ''}{g.playerCount} binnen</small></span>
                    <code>{g.code}</code>
                  </button>
                ))}
              </div>
            )}
          </>
        ) : (
          <>
            <h2 className="h-title">Er is nog geen quiz gestart.</h2>
            <p className="muted">Houd dit scherm open; je kunt meedoen zodra de quizmaster de quiz opent.</p>
          </>
        )}
      </div>
    </Themed>
  );
}

function Join({ state }) {
  const [name, setName] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const team = state.mode === 'team';
  const submit = async (e) => {
    e.preventDefault();
    setBusy(true); setErr('');
    const r = await emit('player:join', { name, code: state.code });
    setBusy(false);
    if (r.error) return setErr(r.error);
    const tokens = ls.get(TOKENS_KEY, {}); tokens[r.code] = r.token; ls.set(TOKENS_KEY, tokens);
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
      <p className="muted small">Spelcode <b>{state.code}</b> · {state.playerCount} {state.playerCount === 1 ? (team ? 'team' : 'speler') : (team ? 'teams' : 'spelers')} binnen</p>
      <button className="btn btn-ghost btn-sm" onClick={() => { setUrlCode(''); ls.set(LAST_KEY, ''); getSocket().emit('player:hello', {}); }}>Andere quiz kiezen</button>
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
  const anim = animationsOn(state.quiz);
  const scene = ['question', 'locked'].includes(phase) ? `q-${state.question?.id}` : `${phase}-${state.r}-${state.q}`;
  return (
    <div className="player-play">
      <header className="player-bar">
        <div className="pb-name">{me.name}</div>
        <div className="pb-score"><span><ScoreTicker value={me.score} run={anim} /></span> pnt{me.rank ? <em>#{me.rank}</em> : null}</div>
      </header>
      <main className="player-main">
        <div key={scene} className="p-scene">
          {phase === 'lobby' && <Lobby state={state} />}
          {phase === 'roundIntro' && <RoundIntro state={state} />}
          {['question', 'locked'].includes(phase) && <Question key={state.question?.id} state={state} now={now} />}
          {phase === 'reveal' && <Reveal state={state} />}
          {phase === 'roundEnd' && <RoundEnd state={state} />}
          {phase === 'final' && <Final state={state} />}
        </div>
      </main>
    </div>
  );
}

// Telt op naar de nieuwe score zodra die verandert
function ScoreTicker({ value, run }) {
  const [span, setSpan] = useState({ from: value, to: value });
  if (value !== span.to) setSpan({ from: span.to, to: value });
  return <CountUp value={span.to} from={span.from} run={run} duration={900} />;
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
        <div className="pq-media-note">{q.media.type === 'audio' || (q.media.type === 'youtube' && q.media.hideVideo) ? '🎵 Luister naar het grote scherm' : '🎬 Kijk naar het grote scherm'}</div>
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
      <div className="card full"><AnimatedStandings list={state.standings} highlight={state.me.id} animate={animationsOn(state.quiz)} delay={1200} /></div>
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
