import { useEffect, useRef, useState } from 'react';
import { useGameState, getSocket } from '../api.js';
import { Logo, Themed, Countdown, Media, Standings, AnimatedStandings, CountUp, animationsOn, correctText, fmt, TYPE_LABELS } from '../components/common.jsx';
import { OPTION_COLORS, LETTERS } from '../theme.js';
import { sfx, unlockSound } from '../sound.js';
import { startReceiver } from '../cast.js';

// Beamerscherm: groot, leesbaar, met media en standen.
const pathCode = () => (location.pathname.split('/')[2] || '').toUpperCase();
const goScreen = (code) => { history.replaceState({}, '', code ? `/screen/${code}` : '/screen'); getSocket().emit('screen:hello', { code }); };

export default function Screen({ cast = false }) {
  const { state, connected, now } = useGameState((s) => s.emit('screen:hello', { code: pathCode() }));
  // Op een Chromecast is er niemand om te klikken: meteen 'aan'
  const [armed, setArmed] = useState(cast);
  useEffect(() => {
    if (!cast) return;
    unlockSound();
    startReceiver((code) => goScreen(code.toUpperCase())).catch((e) => console.warn('Cast-ontvanger:', e));
  }, [cast]);
  const mediaRef = useRef(null);

  useEffect(() => {
    const s = getSocket();
    const on = ({ action }) => mediaRef.current?.[action]?.();
    const onEnded = () => goScreen('');
    s.on('media', on);
    s.on('ended', onEnded);
    return () => { s.off('media', on); s.off('ended', onEnded); };
  }, []);

  // Eén spel bezig en nog niets gekozen? Dan dat spel tonen.
  useEffect(() => {
    if (state && !state.active && state.games?.length === 1 && !pathCode()) goScreen(state.games[0].code);
    if (state?.active && state.code && pathCode() !== state.code) history.replaceState({}, '', `/screen/${state.code}`);
  }, [state]);

  const goFull = () => { unlockSound(); setArmed(true); document.documentElement.requestFullscreen?.().catch(() => {}); };

  useSounds(state, now, armed);

  if (!state) return null;
  const theme = state.active ? state.quiz.theme : { preset: '1quiz' };
  const anim = state.active ? animationsOn(state.quiz) : true;

  return (
    <Themed theme={theme} className={`screen ${anim ? '' : 'anim-off'}`}>
      {!armed && (
        <button className="arm-overlay" onClick={goFull}>
          <Logo size="lg" />
          <strong>Klik om het beamerscherm te starten</strong>
          <span>Zet geluid en volledig scherm aan</span>
        </button>
      )}
      {!connected && <div className="offline-banner">Verbinding met de server verbroken…</div>}
      {!state.active ? <Idle games={state.games || []} /> : <Stage state={state} now={now} mediaRef={mediaRef} armed={armed} />}
    </Themed>
  );
}

function Idle({ games }) {
  if (games.length > 1) {
    return (
      <div className="sc-center">
        <Logo size="lg" />
        <h1 className="sc-title">Welke quiz komt op dit scherm?</h1>
        <div className="sc-pick">
          {games.map((g) => (
            <button key={g.code} className="sc-pick-item" onClick={() => goScreen(g.code)}>
              <strong>{g.title}</strong>
              <span>{g.ownerName ? `door ${g.ownerName} · ` : ''}{g.playerCount} binnen</span>
              <code>{g.code}</code>
            </button>
          ))}
        </div>
      </div>
    );
  }
  return (
    <div className="sc-center">
      <Logo size="xl" pulse />
      <h1 className="sc-title">Pubquiz</h1>
      <p className="sc-sub">Wachten tot de quizmaster een quiz start…</p>
    </div>
  );
}

// Geluidseffecten bij de stappen van de quiz (uit te zetten per quiz)
function useSounds(state, now, armed) {
  const on = armed && state?.active && state.quiz?.settings?.sounds !== false;
  const phase = state?.phase;
  const key = state?.active ? `${phase}-${state.r}-${state.q}` : '';
  const prev = useRef({ key: '', players: 0 });
  useEffect(() => {
    if (!on) { prev.current.key = key; return; }
    if (prev.current.key === key) return;
    prev.current.key = key;
    if (phase === 'roundIntro') sfx.roundIntro();
    else if (phase === 'question') sfx.question();
    else if (phase === 'locked') sfx.timeUp();
    else if (phase === 'reveal') sfx.reveal();
    else if (phase === 'roundEnd') sfx.standings();
    else if (phase === 'final') {
      const anim = animationsOn(state.quiz);
      if (!anim) return sfx.fanfare();
      const t = [setTimeout(sfx.podium, PODIUM_DELAY[3]), setTimeout(sfx.podium, PODIUM_DELAY[2]), setTimeout(() => sfx.drumroll((PODIUM_DELAY[1] - PODIUM_DELAY[2]) / 1000 - 0.2), PODIUM_DELAY[2] + 200), setTimeout(sfx.fanfare, PODIUM_DELAY[1])];
      return () => t.forEach(clearTimeout);
    }
  }, [key, on]);
  // Nieuwe speler in de lobby
  const count = state?.playerCount || 0;
  useEffect(() => {
    if (on && phase === 'lobby' && count > prev.current.players) sfx.join();
    prev.current.players = count;
  }, [count]);
  // Tikken in de laatste vijf seconden
  const left = phase === 'question' && state?.endsAt ? Math.ceil((state.endsAt - now) / 1000) : null;
  useEffect(() => { if (on && left != null && left >= 1 && left <= 5) sfx.tick(left === 1); }, [left]);
}

function Stage({ state, now, mediaRef, armed }) {
  const { phase } = state;
  const inQ = ['question', 'locked', 'reveal'].includes(phase);
  // Elke nieuwe scène krijgt een eigen sleutel, zodat hij met een overgang binnenkomt
  const scene = inQ ? `q-${state.question?.id}` : `${phase}-${state.r}`;
  return (
    <div className={`sc-stage phase-${phase}`}>
      <TopBar state={state} />
      <div key={scene} className={`sc-scene scene-${inQ ? 'question' : phase}`}>
        {phase === 'lobby' && <Lobby state={state} />}
        {phase === 'roundIntro' && <RoundIntro state={state} />}
        {inQ && <QuestionStage state={state} now={now} mediaRef={mediaRef} armed={armed} />}
        {phase === 'roundEnd' && <RoundEnd state={state} />}
        {phase === 'final' && <Final state={state} />}
      </div>
    </div>
  );
}

function TopBar({ state }) {
  const inQ = ['question', 'locked', 'reveal'].includes(state.phase);
  return (
    <header className="sc-top">
      <div className="sc-brand">
        {state.quiz.theme?.logo ? <img src={state.quiz.theme.logo} alt="" /> : <Logo size="sm" />}
        <span>{state.quiz.title}</span>
      </div>
      {inQ && <div className="sc-progress">Ronde {state.r + 1} · Vraag {state.q + 1}/{state.round?.questionCount}</div>}
      <div className="sc-players">{state.phase !== 'lobby' && <span className="sc-code">Code <b>{state.code}</b></span>}<span className="dot" /> {state.playerCount} {state.mode === 'team' ? 'teams' : 'spelers'}</div>
    </header>
  );
}

function useJoinUrl() {
  const [url, setUrl] = useState(window.location.origin);
  useEffect(() => {
    fetch('/api/info').then((r) => r.json()).then((info) => {
      if (info.publicUrl) return setUrl(info.publicUrl);
      // Beamer opent via localhost? Dan het netwerkadres tonen zodat telefoons erbij kunnen.
      if (/^(localhost|127\.)/.test(window.location.hostname) && info.lan?.length) setUrl(info.lan[0]);
    }).catch(() => {});
  }, []);
  return url;
}

function Lobby({ state }) {
  const base = useJoinUrl();
  const url = `${base.replace(/\/$/, '')}/?c=${state.code}`;
  const team = state.mode === 'team';
  return (
    <div className="sc-lobby">
      <div className="sc-lobby-left">
        <div className="eyebrow">Doe mee met</div>
        <h1 className="sc-title">{state.quiz.title}</h1>
        {state.quiz.description && <p className="sc-sub">{state.quiz.description}</p>}
        <div className="join-steps">
          <div><b>1</b> Scan de QR-code of ga naar</div>
          <div className="join-url">{base.replace(/^https?:\/\//, '').replace(/\/$/, '')}</div>
          <div><b>2</b> Vul de spelcode in: <span className="join-code">{state.code}</span></div>
          {/^https?:\/\/(localhost|127\.)/.test(base) && <div className="sc-warn">Let op: dit adres werkt niet op telefoons. Open het beamerscherm via het netwerkadres van deze computer, of stel PUBLIC_URL in.</div>}
          <div><b>3</b> Vul je {team ? 'teamnaam' : 'naam'} in en wacht op de start</div>
        </div>
      </div>
      <div className="qr-card"><img src={`/api/qr?url=${encodeURIComponent(url)}`} alt="QR-code" /></div>
      <div className="sc-lobby-players">
        <div className="eyebrow">{state.players.length} {team ? 'teams' : 'spelers'} binnen</div>
        <div className="chips">
          {state.players.map((p) => <span key={p.id} className={`chip ${p.connected ? '' : 'off'}`}>{p.name}</span>)}
          {!state.players.length && <span className="muted">Nog niemand… wees de eerste!</span>}
        </div>
      </div>
    </div>
  );
}

function RoundIntro({ state }) {
  const jokers = state.players.filter((p) => p.jokerRound === state.r).length;
  return (
    <div className="sc-center round-intro">
      <div className="ri-sweep" aria-hidden />
      <div className="round-num">Ronde {state.r + 1}</div>
      <h1 className="sc-title xl">{state.round.title}</h1>
      {state.round.description && <p className="sc-sub">{state.round.description}</p>}
      <p className="sc-meta">{state.round.questionCount} vragen</p>
      {state.quiz.settings?.joker && <p className="sc-meta">🃏 Zet nu je joker in voor dubbele punten{jokers ? ` · ${jokers} ingezet` : ''}</p>}
    </div>
  );
}

function QuestionStage({ state, now, mediaRef, armed }) {
  const q = state.question;
  const reveal = state.phase === 'reveal';
  const useAnswerMedia = reveal && !!q.answerMedia?.url;
  const hasMedia = !!q.media?.url || useAnswerMedia;
  const total = (state.distribution || []).reduce((a, b) => a + b, 0) || 1;
  return (
    <div className={`sc-question ${hasMedia ? 'with-media' : ''}`}>
      <div className="sc-q-head">
        <div className="sc-q-tags">
          <span className="tag">{TYPE_LABELS[q.type]}</span>
          <span className="tag">{q.points} {q.points === 1 ? 'punt' : 'punten'}</span>
        </div>
        <h1 className="sc-q-text">{q.text}</h1>
      </div>
      <div className="sc-q-side">
        {state.phase === 'question' && state.endsAt && <Countdown openedAt={state.openedAt} endsAt={state.endsAt} now={now} size={150} />}
        {state.phase === 'locked' && <div className="sc-locked">Tijd!</div>}
        <div className="sc-answered"><b>{state.answerCount}<small>/{state.playerCount}</small></b><span>antwoorden</span></div>
      </div>

      {hasMedia && (
        <div className="sc-media">
          {q.type === 'pin' && reveal ? <PinReveal q={q} pins={state.pins || []} /> : <Media key={q.id + (useAnswerMedia ? '-a' : '')} ref={mediaRef} media={useAnswerMedia ? q.answerMedia : q.media} autoPlay={armed && (!reveal || useAnswerMedia)} controls={false} reveal={reveal} />}
        </div>
      )}

      <div className="sc-answers">
        {q.type === 'multiple' && (
          <div className={`sc-options n${q.options.length}`}>
            {q.options.map((o, i) => {
              const good = reveal && q.correct === i;
              const cnt = state.distribution?.[i] || 0;
              return (
                <div key={i} className={`sc-opt ${reveal ? (good ? 'good' : 'fade') : ''}`} style={{ '--c': OPTION_COLORS[i] }}>
                  <b>{LETTERS[i]}</b><span>{o}</span>
                  {reveal && <em className="sc-count" style={{ '--p': cnt / total }}>{cnt}</em>}
                </div>
              );
            })}
          </div>
        )}
        {q.type === 'truefalse' && (
          <div className="sc-options n2">
            {[true, false].map((v, i) => (
              <div key={i} className={`sc-opt ${reveal ? (q.correct === v ? 'good' : 'fade') : ''}`} style={{ '--c': v ? '#10b981' : '#f43f5e' }}>
                <b>{v ? '✓' : '✗'}</b><span>{v ? 'Waar' : 'Niet waar'}</span>
                {reveal && <em className="sc-count">{state.distribution?.[i] || 0}</em>}
              </div>
            ))}
          </div>
        )}
        {q.type === 'order' && (
          <ol className={`sc-order ${reveal ? 'revealed' : ''}`}>
            {(reveal ? q.correctItems : q.items).map((it, i) => (
              <li key={it} style={{ '--i': i }}><b>{reveal ? i + 1 : '•'}</b><span>{it}</span></li>
            ))}
          </ol>
        )}
        {reveal && q.type === 'order' && state.orderScores?.length > 0 && (
          <div className="estimates">
            {state.orderScores.map((e, i) => <span key={i} className={`chip ${e.correct ? 'win' : ''}`}>{e.name}: +{fmt(e.points)}</span>)}
          </div>
        )}
        {reveal && (q.type === 'open' || q.type === 'estimate') && (
          <div className="sc-reveal-open">
            <div className="eyebrow">Het juiste antwoord</div>
            <div className="sc-big-answer">{correctText(q)}</div>
            {q.type === 'estimate' && state.estimates?.length > 0 && (
              <div className="estimates">
                {state.estimates.map((e, i) => (
                  <span key={i} className={`chip ${e.correct ? 'win' : ''}`}>{e.name}: {Number(String(e.value).replace(',', '.')).toLocaleString('nl-NL')}</span>
                ))}
              </div>
            )}
          </div>
        )}
        {reveal && (
          <div className="sc-reveal-foot">
            {q.explanation && <p className="sc-expl">{q.explanation}</p>}
            <p className="sc-winners">
              {state.winners?.length
                ? <>✓ Goed: {state.winners.slice(0, 12).join(', ')}{state.winners.length > 12 ? ` en ${state.winners.length - 12} anderen` : ''}</>
                : 'Niemand had het goed!'}
            </p>
          </div>
        )}
      </div>
    </div>
  );
}

// Aanwijsvraag: de goede plek en waar iedereen tikte
function PinReveal({ q, pins }) {
  return (
    <div className="pin-stage sc-pin">
      <img src={q.media?.url} alt="" />
      {q.target && <span className="pin-zone reveal" style={{ left: `${q.target.x * 100}%`, top: `${q.target.y * 100}%`, width: `${(q.radius || 0.08) * 200}%` }} />}
      {pins.map((p, i) => (
        <span key={i} className={`pin ${p.correct ? 'good' : 'bad'}`} style={{ left: `${p.x * 100}%`, top: `${p.y * 100}%`, animationDelay: `${300 + i * 80}ms` }}>
          {i < 12 && <em>{p.name}</em>}
        </span>
      ))}
    </div>
  );
}

function RoundEnd({ state }) {
  return (
    <div className="sc-standings">
      <div className="eyebrow">Tussenstand na ronde {state.r + 1}</div>
      <h1 className="sc-title">{state.round.title}</h1>
      <AnimatedStandings list={state.standings} limit={12} showRound animate={animationsOn(state.quiz)} delay={1500} />
    </div>
  );
}

// Podium: eerst de derde plek, dan de tweede en na een korte spanningsboog de winnaar
const PODIUM_DELAY = { 3: 600, 2: 2000, 1: 3800 };

function Final({ state }) {
  const top = state.standings.slice(0, 3);
  const order = [top[1], top[0], top[2]];
  const anim = animationsOn(state.quiz);
  const [party, setParty] = useState(!anim);
  useEffect(() => {
    if (!anim) return;
    const t = setTimeout(() => setParty(true), PODIUM_DELAY[1] + 400);
    return () => clearTimeout(t);
  }, [anim]);
  return (
    <div className={`sc-final ${party ? 'party' : ''}`}>
      {party && <Confetti />}
      <div className="eyebrow">Eindstand</div>
      <h1 className="sc-title">{state.quiz.title}</h1>
      <div className="podium">
        {order.map((p, i) => p && (
          <div key={p.id} className={`podium-col place-${p.rank}`} style={{ '--d': `${anim ? PODIUM_DELAY[Math.min(p.rank, 3)] : 0}ms` }}>
            <div className="podium-name">{p.name}</div>
            <div className="podium-score"><CountUp value={p.score} run={anim} delay={(PODIUM_DELAY[Math.min(p.rank, 3)] || 0) + 300} duration={1200} /> punten</div>
            <div className="podium-block">{['🥇', '🥈', '🥉'][p.rank - 1] || p.rank}</div>
          </div>
        ))}
      </div>
      {state.standings.length > 3 && <div className="final-rest"><Standings list={state.standings.slice(3)} limit={9} /></div>}
    </div>
  );
}

function Confetti() {
  const colors = ['var(--primary)', 'var(--accent)', '#facc15', '#ffffff'];
  return (
    <div className="confetti" aria-hidden>
      {Array.from({ length: 80 }, (_, i) => (
        <i key={i} style={{
          left: `${(i * 37) % 100}%`, background: colors[i % 4],
          animationDelay: `${(i * 53) % 3000}ms`, animationDuration: `${3000 + ((i * 71) % 2500)}ms`,
        }} />
      ))}
    </div>
  );
}
