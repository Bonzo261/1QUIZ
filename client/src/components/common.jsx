import { useEffect, useLayoutEffect, useRef, useState, forwardRef, useImperativeHandle } from 'react';
import { themeVars, themeClass, LETTERS, OPTION_COLORS } from '../theme.js';
import { api, setKey, getKey } from '../api.js';

// Kader dat de thema-variabelen van een quiz toepast
export function Themed({ theme, className = '', children, style }) {
  return (
    <div className={`${themeClass(theme)} ${className}`} style={{ ...themeVars(theme), ...style }}>
      {children}
    </div>
  );
}

// Tikkende klok op basis van servertijd
export function useNow(now, active = true, interval = 200) {
  const [t, setT] = useState(now());
  useEffect(() => {
    if (!active) return;
    const id = setInterval(() => setT(now()), interval);
    return () => clearInterval(id);
  }, [active, now, interval]);
  return t;
}

export function Countdown({ openedAt, endsAt, now, variant = 'ring', size = 120 }) {
  const t = useNow(now, !!endsAt);
  if (!endsAt) return null;
  const total = Math.max(1, endsAt - openedAt);
  const left = Math.max(0, endsAt - t);
  const frac = left / total;
  const secs = Math.ceil(left / 1000);
  const urgent = secs <= 5;
  if (variant === 'bar') {
    return (
      <div className={`timebar ${urgent ? 'urgent' : ''}`}>
        <div className="timebar-fill" style={{ transform: `scaleX(${frac})` }} />
      </div>
    );
  }
  const r = 44, c = 2 * Math.PI * r;
  return (
    <div className={`ring ${urgent ? 'urgent' : ''} ${left === 0 ? 'done' : ''}`} style={{ width: size, height: size }}>
      <svg viewBox="0 0 100 100">
        <circle cx="50" cy="50" r={r} className="ring-track" />
        <circle cx="50" cy="50" r={r} className="ring-fill" strokeDasharray={c} strokeDashoffset={c * (1 - frac)} />
      </svg>
      <span>{secs}</span>
    </div>
  );
}

// Media-weergave. Op de beamer (controllable) volgt hij play/pause-opdrachten van de quizmaster.
// ---------- YouTube ----------
export function parseYouTube(input) {
  const s = String(input || '').trim();
  if (/^[\w-]{11}$/.test(s)) return { videoId: s, start: 0 };
  let u; try { u = new URL(s); } catch { return null; }
  const host = u.hostname.replace(/^www\.|^m\.|^music\./, '');
  let id = null;
  if (host === 'youtu.be') id = u.pathname.slice(1, 12);
  else if (host.endsWith('youtube.com') || host.endsWith('youtube-nocookie.com')) {
    id = u.searchParams.get('v') || (u.pathname.match(/\/(?:embed|shorts|live|v)\/([\w-]{11})/) || [])[1];
  }
  if (!id || !/^[\w-]{11}$/.test(id)) return null;
  const t = u.searchParams.get('t') || u.searchParams.get('start') || '';
  const m = String(t).match(/^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s?)?$/);
  const start = m ? (Number(m[1] || 0) * 3600 + Number(m[2] || 0) * 60 + Number(m[3] || 0)) : 0;
  return { videoId: id, start };
}

let ytReady;
function loadYouTubeApi() {
  if (window.YT?.Player) return Promise.resolve(window.YT);
  if (!ytReady) {
    ytReady = new Promise((resolve, reject) => {
      const prev = window.onYouTubeIframeAPIReady;
      window.onYouTubeIframeAPIReady = () => { prev?.(); resolve(window.YT); };
      const tag = document.createElement('script');
      tag.src = 'https://www.youtube.com/iframe_api';
      // Geen internet: meteen falen, zodat het reservebestand speelt. Later opnieuw proberen.
      tag.onerror = () => { ytReady = null; tag.remove(); reject(new Error('offline')); };
      document.head.appendChild(tag);
    });
  }
  return ytReady;
}

const YouTubeMedia = forwardRef(function YouTubeMedia({ media, autoPlay, controls, reveal, className }, ref) {
  const holder = useRef(null);
  const player = useRef(null);
  const [failed, setFailed] = useState(false);
  const start = Number(media.start) || 0;
  const end = Number(media.end) || 0;
  const auto = useRef(autoPlay);
  auto.current = autoPlay;
  const fb = useRef(null);
  const fallback = media.fallback?.url ? media.fallback : null;
  const useFallback = !!failed && !!fallback;
  useImperativeHandle(ref, () => ({
    play: () => (useFallback ? fb.current?.play() : player.current?.playVideo?.()),
    pause: () => (useFallback ? fb.current?.pause() : player.current?.pauseVideo?.()),
    restart: () => { if (useFallback) return fb.current?.restart(); player.current?.seekTo?.(start, true); player.current?.playVideo?.(); },
  }), [useFallback, start]);
  useEffect(() => {
    let alive = true;
    const t = setTimeout(() => alive && !player.current && setFailed(true), fallback ? 4000 : 8000);
    loadYouTubeApi().then((YT) => {
      if (!alive || !holder.current) return;
      const el = document.createElement('div');
      holder.current.appendChild(el);
      player.current = new YT.Player(el, {
        host: 'https://www.youtube-nocookie.com',
        videoId: media.videoId,
        width: '100%', height: '100%',
        playerVars: { start, ...(end ? { end } : {}), autoplay: auto.current ? 1 : 0, controls: controls ? 1 : 0, rel: 0, modestbranding: 1, playsinline: 1, iv_load_policy: 3, disablekb: 1 },
        events: {
          onReady: (e) => { clearTimeout(t); if (auto.current) e.target.playVideo(); },
          onError: (e) => setFailed([101, 150].includes(e.data) ? 'embed' : [2, 100].includes(e.data) ? 'gone' : true),
        },
      });
    }).catch(() => setFailed(true));
    return () => { alive = false; clearTimeout(t); try { player.current?.destroy?.(); } catch {} player.current = null; if (holder.current) holder.current.innerHTML = ''; };
  }, [media.videoId, start, end, controls]);

  const hidden = media.hideVideo && !(reveal && media.showOnReveal);
  if (useFallback) {
    // Zonder internet: het eigen bestand afspelen. Bij 'beeld verbergen' alleen het geluid.
    const asAudio = hidden || fallback.type === 'audio';
    return <Media ref={fb} media={{ ...fallback, type: asAudio ? 'audio' : 'video', start: 0, end: 0 }} autoPlay={auto.current} controls={controls} className={className} />;
  }
  return (
    <div className={`media media-youtube ${hidden ? 'yt-hidden' : ''} ${className}`}>
      <div className="yt-frame" ref={holder} />
      {hidden && <div className="yt-cover"><AudioViz /><span>Luister goed…</span></div>}
      {failed && <div className="yt-error">{failed === 'embed' ? 'De eigenaar van deze video staat afspelen buiten YouTube niet toe. Kies een andere video.' : failed === 'gone' ? 'Deze YouTube-video bestaat niet (meer).' : 'YouTube kon niet laden. Is er internet?'}</div>}
    </div>
  );
});

export const Media = forwardRef(function Media({ media, autoPlay = false, controls = true, className = '', reveal = false }, ref) {
  const el = useRef(null);
  const start = Number(media?.start) || 0;
  const end = Number(media?.end) || 0;
  useImperativeHandle(ref, () => ({
    play: () => el.current?.play().catch(() => {}),
    pause: () => el.current?.pause(),
    restart: () => { if (el.current) { el.current.currentTime = start; el.current.play().catch(() => {}); } },
  }));
  useEffect(() => {
    const m = el.current; if (!m) return;
    const onLoaded = () => { if (start) m.currentTime = start; if (autoPlay) m.play().catch(() => {}); };
    const onTime = () => { if (end && m.currentTime >= end) m.pause(); };
    m.addEventListener('loadedmetadata', onLoaded);
    m.addEventListener('timeupdate', onTime);
    return () => { m.removeEventListener('loadedmetadata', onLoaded); m.removeEventListener('timeupdate', onTime); };
  }, [media?.url, start, end, autoPlay]);

  if (media?.type === 'youtube' && media.videoId) return <YouTubeMedia ref={ref} media={media} autoPlay={autoPlay} controls={controls} reveal={reveal} className={className} />;
  if (!media?.url) return null;
  if (media.type === 'image') return <img className={`media media-image ${className}`} src={media.url} alt="" />;
  if (media.type === 'video') return <video ref={el} className={`media media-video ${className}`} src={media.url} controls={controls} playsInline preload="auto" />;
  if (media.type === 'audio') {
    return (
      <div className={`media media-audio ${className}`}>
        <AudioViz />
        <audio ref={el} src={media.url} controls={controls} preload="auto" />
      </div>
    );
  }
  return null;
});

function AudioViz() {
  return (
    <div className="audioviz" aria-hidden>
      {Array.from({ length: 24 }, (_, i) => <i key={i} style={{ animationDelay: `${(i * 137) % 900}ms` }} />)}
    </div>
  );
}

export function OptionBadge({ i }) {
  return <span className="opt-badge" style={{ background: OPTION_COLORS[i % 6] }}>{LETTERS[i]}</span>;
}

export function correctText(q) {
  if (!q) return '';
  if (q.type === 'multiple') return `${LETTERS[q.correct]}. ${q.options?.[q.correct] ?? ''}`;
  if (q.type === 'truefalse') return q.correct ? 'Waar' : 'Niet waar';
  if (q.type === 'open') return (q.accepted || [])[0] || '';
  if (q.type === 'estimate') return `${fmtEstimate(q.correct)}${q.unit ? ' ' + q.unit : ''}`;
  if (q.type === 'order') return (q.correctItems || q.items || []).map((x, i) => `${i + 1}. ${x}`).join('  ');
  if (q.type === 'pin') return 'De plek op de afbeelding';
  return '';
}

export function answerText(q, v) {
  if (v == null) return '—';
  if (q?.type === 'multiple') return `${LETTERS[v]}. ${q.options?.[v] ?? ''}`;
  if (q?.type === 'truefalse') return v ? 'Waar' : 'Niet waar';
  if (q?.type === 'order' && Array.isArray(v)) return v.map((x, i) => `${i + 1}. ${x}`).join('  ');
  if (q?.type === 'pin' && v && typeof v === 'object') return `📍 ${Math.round(v.x * 100)}% , ${Math.round(v.y * 100)}%`;
  if (q?.type === 'estimate') { const n = parseFloat(String(v).replace(',', '.')); return Number.isFinite(n) ? fmtEstimate(n) : v; }
  return String(v);
}

export const TYPE_LABELS = { multiple: 'Meerkeuze', truefalse: 'Waar / niet waar', open: 'Open vraag', estimate: 'Schatvraag', order: 'Volgorde', pin: 'Aanwijzen' };

export function Standings({ list = [], highlight, limit = 50, showRound = false }) {
  const max = Math.max(1, ...list.map((p) => p.score));
  return (
    <ol className="standings">
      {list.slice(0, limit).map((p, i) => (
        <li key={p.id} className={`${p.id === highlight ? 'me' : ''} rank-${p.rank}`} style={{ animationDelay: `${i * 60}ms` }}>
          <span className="st-rank">{p.rank}</span>
          <span className="st-name">{p.name}{p.jokerRound != null && <span className="joker-dot" title="Joker ingezet">🃏</span>}</span>
          <span className="st-bar"><i style={{ transform: `scaleX(${p.score / max})` }} /></span>
          {showRound && <span className="st-round">+{fmt(p.roundScore)}</span>}
          <span className="st-score">{fmt(p.score)}</span>
        </li>
      ))}
    </ol>
  );
}

// Animaties staan aan tenzij de quiz ze uitzet of het apparaat om minder beweging vraagt
export const animationsOn = (quiz) => quiz?.settings?.animations !== false
  && !(typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);

// Getal dat soepel optelt van `from` naar `to`
export function useCountUp(to, { from = 0, run = true, duration = 1200, delay = 0 } = {}) {
  const [v, setV] = useState(run ? from : to);
  useEffect(() => {
    if (!run || from === to) { setV(to); return; }
    setV(from);
    let raf, t0;
    const timer = setTimeout(() => {
      const step = (t) => {
        t0 ??= t;
        const k = Math.min(1, (t - t0) / duration);
        const e = 1 - Math.pow(1 - k, 3);
        setV(from + (to - from) * e);
        if (k < 1) raf = requestAnimationFrame(step);
      };
      raf = requestAnimationFrame(step);
    }, delay);
    return () => { clearTimeout(timer); cancelAnimationFrame(raf); };
  }, [to, from, run, duration, delay]);
  return v;
}

export function CountUp({ value, from = 0, run = true, duration, delay }) {
  const v = useCountUp(value, { from, run, duration, delay });
  return <>{fmt(Number.isInteger(value) && Number.isInteger(from) ? Math.round(v) : v)}</>;
}

// Scorebord dat eerst de oude stand toont en de spelers daarna naar hun nieuwe plek laat schuiven
export function AnimatedStandings({ list = [], highlight, limit = 50, showRound = false, animate = true, delay = 900 }) {
  const items = list.slice(0, limit);
  const hasPrev = animate && items.some((p) => p.prevScore != null && p.prevScore !== p.score);
  const [stage, setStage] = useState(hasPrev ? 'before' : 'after');
  const [step, setStep] = useState(0);
  const ol = useRef(null);
  useLayoutEffect(() => {
    const li = ol.current?.children;
    if (li?.length > 1) setStep(li[1].offsetTop - li[0].offsetTop);
    else if (li?.length) setStep(li[0].offsetHeight + 6);
  }, [items.length]);
  useEffect(() => {
    if (!hasPrev) return;
    const t = setTimeout(() => setStage('after'), delay);
    return () => clearTimeout(t);
  }, [hasPrev, delay]);
  // Volgorde vóór de ronde, binnen de getoonde rijen
  const prevIdx = {};
  [...items].sort((a, b) => (a.prevPos ?? 0) - (b.prevPos ?? 0)).forEach((p, i) => { prevIdx[p.id] = i; });
  const before = stage === 'before';
  const max = Math.max(1, ...items.map((p) => (before ? p.prevScore ?? p.score : p.score)));
  return (
    <ol ref={ol} className={`standings anim-standings ${before ? 'is-before' : 'is-after'}`}>
      {items.map((p, i) => {
        const off = before && step ? (prevIdx[p.id] - i) * step : 0;
        const moved = p.prevRank != null ? p.prevRank - p.rank : 0;
        const rank = before ? p.prevRank ?? p.rank : p.rank;
        return (
          <li key={p.id} className={`${p.id === highlight ? 'me' : ''} rank-${rank} ${!before && hasPrev && moved > 0 ? 'moved-up' : ''}`}
            style={{ translate: `0 ${off}px`, animationDelay: `${i * 60}ms`, zIndex: moved > 0 ? 2 : 1 }}>
            <span className="st-rank">{rank}</span>
            <span className="st-name">{p.name}{p.jokerRound != null && <span className="joker-dot" title="Joker ingezet">🃏</span>}
              {!before && hasPrev && moved !== 0 && <span className={`st-move ${moved > 0 ? 'up' : 'down'}`}>{moved > 0 ? '▲' : '▼'}{Math.abs(moved)}</span>}
            </span>
            <span className="st-bar"><i style={{ transform: `scaleX(${(before ? p.prevScore ?? p.score : p.score) / max})` }} /></span>
            {showRound && <span className="st-round">+{fmt(p.roundScore)}</span>}
            <span className="st-score">{!hasPrev ? fmt(p.score) : before ? fmt(p.prevScore) : <CountUp value={p.score} from={p.prevScore} duration={1400} />}</span>
          </li>
        );
      })}
    </ol>
  );
}

// Schattingen: geen duizendtalpunt onder 10.000, zodat jaartallen als 2001 er niet als 2.001 uitzien.
export const fmtEstimate = (n) => Number(n).toLocaleString('nl-NL', { useGrouping: Math.abs(Number(n)) >= 10000, maximumFractionDigits: 10 });
export const fmt = (n) => (Math.round((n || 0) * 10) / 10).toLocaleString('nl-NL');

// Inloggen voor beheer en quizmaster
let cachedUser = null;
export function useAdminLogin() {
  const [user, setUser] = useState(cachedUser ?? null);
  const [ok, setOk] = useState(cachedUser ? true : null);
  useEffect(() => {
    if (cachedUser) return;
    if (!getKey()) return setOk(false);
    api('/api/me').then((u) => { cachedUser = u; setUser(u); setOk(true); }, () => { setKey(''); setOk(false); });
  }, []);
  const onLogin = (u) => { cachedUser = u; setUser(u); setOk(true); };
  return [ok, onLogin, user];
}

export async function logout() {
  try { await api('/api/logout', { method: 'POST' }); } catch {}
  setKey(''); cachedUser = null; location.href = '/admin';
}

export function Login({ onOk, title = 'Quizmaster' }) {
  const [username, setUsername] = useState('');
  const [pw, setPw] = useState('');
  const [err, setErr] = useState('');
  const submit = async (e) => {
    e.preventDefault();
    setErr('');
    try {
      const r = await api('/api/login', { method: 'POST', body: { username, password: pw } });
      setKey(r.token); onOk(r.user);
    } catch (e2) { setErr(e2.message); }
  };
  return (
    <div className="admin-shell center-page">
      <form className="card login-card" onSubmit={submit}>
        <Logo size="lg" />
        <h1>{title}</h1>
        <p className="muted">Log in met je quizmaster-account.</p>
        <input className="input" autoFocus autoComplete="username" placeholder="Gebruikersnaam" value={username} onChange={(e) => setUsername(e.target.value)} />
        <input className="input" type="password" autoComplete="current-password" placeholder="Wachtwoord" value={pw} onChange={(e) => setPw(e.target.value)} />
        {err && <div className="error">{err}</div>}
        <button className="btn btn-primary btn-block" disabled={!username || !pw}>Inloggen</button>
        <p className="hint">Eerste keer? Log in als <code>admin</code> met het wachtwoord uit <code>QUIZ_PASSWORD</code> (standaard <code>quizmaster</code>).</p>
      </form>
    </div>
  );
}

export function Icon({ name, size = 18 }) {
  const p = {
    play: 'M8 5v14l11-7z',
    pause: 'M7 5h4v14H7zM13 5h4v14h-4z',
    restart: 'M12 5V2L7 6l5 4V7a5 5 0 1 1-5 5H5a7 7 0 1 0 7-7z',
    next: 'M5 5l8 7-8 7zM14 5h3v14h-3z',
    plus: 'M11 5h2v6h6v2h-6v6h-2v-6H5v-2h6z',
    trash: 'M9 3h6l1 2h4v2H4V5h4zM6 9h12l-1 12H7z',
    copy: 'M8 8h12v12H8zM4 4h12v2H6v10H4z',
    up: 'M12 6l7 8H5z',
    down: 'M12 18l-7-8h14z',
    edit: 'M4 17v3h3l11-11-3-3zM17 4l3 3 1-1-3-3z',
    download: 'M11 4h2v9l3-3 1.5 1.5L12 17l-5.5-5.5L8 10l3 3zM5 19h14v2H5z',
    upload: 'M11 20h2v-9l3 3 1.5-1.5L12 7l-5.5 5.5L8 14l3-3zM5 3h14v2H5z',
    screen: 'M3 4h18v12H3zM8 20h8v-2H8z',
    check: 'M9 16.2l-4.2-4.2L3.4 13.4 9 19 21 7l-1.4-1.4z',
    x: 'M6.4 5L5 6.4 10.6 12 5 17.6 6.4 19 12 13.4 17.6 19 19 17.6 13.4 12 19 6.4 17.6 5 12 10.6z',
    clock: 'M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zm1 5h-2v6l5 3 1-1.7-4-2.3z',
    users: 'M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zm7 0a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM2 20c0-3.3 3.1-6 7-6s7 2.7 7 6zm15 0c0-1.6-.5-3-1.4-4.2 3.2.1 5.4 2 5.4 4.2z',
    share: 'M18 16a3 3 0 0 0-2.2 1l-7-4.1a3 3 0 0 0 0-1.8l7-4.1A3 3 0 1 0 15 5c0 .3 0 .6.1.9l-7 4.1a3 3 0 1 0 0 4l7 4.1-.1.9a3 3 0 1 0 3-3z',
    back: 'M20 11H7.8l5.6-5.6L12 4l-8 8 8 8 1.4-1.4L7.8 13H20z',
    image: 'M3 5h18v14H3zm2 12h14l-4.5-6-3.5 4.5-2.5-3z',
    music: 'M9 17a3 3 0 1 1-2-2.8V5l12-2v11a3 3 0 1 1-2-2.8V6.4L9 7.7z',
    video: 'M3 6h13v12H3zm14 4l4-3v10l-4-3z',
  }[name];
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden><path d={p} /></svg>;
}

// 1QUIZ-logo, afgeleid van het 1CON-logo: groene 1, de Q is de 1CON-punthaak (de C) met stok en staart.
// Kleur van "QUIZ" volgt het thema (--logo-text).
export function Logo({ size = 'md', className = '', pulse = false }) {
  return (
    <svg className={`logo logo-${size} ${pulse ? 'pulse' : ''} ${className}`} viewBox="60 370 990 480" role="img" aria-label="1QUIZ">
      <path fill="#8BBF77" stroke="#8BBF77" strokeWidth="10" strokeLinejoin="round" d="M155 698 H205 V420 L180 395 L73 502 L98.5 527.5 L155 471 Z" />
      <g transform="translate(5 0)" style={{ fill: 'var(--logo-text, #0B3780)', stroke: 'var(--logo-text, #0B3780)' }}>
        <path fillRule="evenodd" strokeWidth="6" strokeLinejoin="round" d="M374 398 L438 462 V800 H380 V712.4 L234 566.4 Q219.6 552 234 537.6 Z M380 476.4 L304.4 552 L380 627.6 Z" />
        <path d="M409 806 L475 740" strokeWidth="60" strokeLinecap="round" />
      </g>
      <g style={{ fill: 'var(--logo-text, #0B3780)' }}>
                <g transform="translate(-37 0)">
          <path d="M530 408 H588 V585 Q588 648 645 648 Q702 648 702 585 V408 H760 V585 Q760 701 645 701 Q530 701 530 585 Z" />
          <rect x="792" y="408" width="58" height="288" />
          <path d="M882 408 H1082 V458 L950 646 H1084 V696 H880 V646 L1012 458 H882 Z" />
        </g>
      </g>
    </svg>
  );
}
