import { useEffect, useRef, useState } from 'react';
import { api, uploadFile } from '../api.js';
import { Logo, Login, useAdminLogin, Icon, Themed, Media, OptionBadge, TYPE_LABELS, parseYouTube } from '../components/common.jsx';
import { AdminTop, ShareDialog } from './Admin.jsx';
import { navigate } from '../App.jsx';
import { PRESETS, FONTS, PATTERNS, resolveTheme, themeVars, themeClass, OPTION_COLORS, LETTERS } from '../theme.js';

const rid = () => Math.random().toString(16).slice(2, 10);

export default function Editor({ id }) {
  const [ok, onLogin, user] = useAdminLogin();
  if (ok === null) return null;
  if (!ok) return <Login onOk={onLogin} title="Quizbeheer" />;
  return <EditorInner id={id} user={user} />;
}

function newQuestion(type, settings) {
  const base = { id: rid(), type, text: '', media: null, points: settings?.defaultPoints ?? 1, time: settings?.defaultTime ?? 30, explanation: '' };
  if (type === 'multiple') return { ...base, options: ['', '', '', ''], correct: 0 };
  if (type === 'truefalse') return { ...base, correct: true };
  if (type === 'open') return { ...base, accepted: [''] };
  if (type === 'estimate') return { ...base, correct: '', unit: '' };
  if (type === 'order') return { ...base, items: ['', '', '', ''], partial: true };
  if (type === 'pin') return { ...base, target: null, radius: 0.08, aspect: 1 };
  return base;
}

function EditorInner({ id, user }) {
  const [quiz, setQuiz] = useState(null);
  const [status, setStatus] = useState('saved');
  const [tab, setTab] = useState('questions');
  const [sel, setSel] = useState({ r: 0, q: null });
  const saveT = useRef(null);
  const latest = useRef(null);

  useEffect(() => {
    api(`/api/quizzes/${id}`).then((q) => {
      if (q.access === 'host') return navigate('/admin'); // alleen hosten: niet bewerken
      setQuiz(q); latest.current = q;
    }).catch(() => navigate('/admin'));
  }, [id]);

  const save = async () => {
    clearTimeout(saveT.current);
    setStatus('saving');
    try { await api(`/api/quizzes/${id}`, { method: 'PUT', body: latest.current }); setStatus('saved'); }
    catch { setStatus('error'); }
  };
  const update = (fn) => {
    setQuiz((prev) => {
      const next = structuredClone(prev);
      fn(next);
      latest.current = next;
      return next;
    });
    setStatus('dirty');
    clearTimeout(saveT.current);
    saveT.current = setTimeout(save, 700);
  };
  useEffect(() => {
    const onKey = (e) => { if ((e.ctrlKey || e.metaKey) && e.key === 's') { e.preventDefault(); save(); } };
    const onUnload = (e) => { if (status !== 'saved') { e.preventDefault(); } };
    window.addEventListener('keydown', onKey);
    window.addEventListener('beforeunload', onUnload);
    return () => { window.removeEventListener('keydown', onKey); window.removeEventListener('beforeunload', onUnload); };
  });

  if (!quiz) return <div className="admin-shell center-page muted">Laden…</div>;

  return (
    <div className="admin-shell">
      <AdminTop>
        <span className={`save-status s-${status}`}>
          {{ saved: 'Opgeslagen', saving: 'Opslaan…', dirty: 'Wijzigingen…', error: 'Opslaan mislukt' }[status]}
        </span>
      </AdminTop>
      <div className="editor-head">
        <button className="btn btn-ghost btn-icon" onClick={() => navigate('/admin')} title="Terug"><Icon name="back" /></button>
        <input className="title-input" value={quiz.title} onChange={(e) => update((q) => { q.title = e.target.value; })} placeholder="Naam van de quiz" />
        <div className="tabs">
          {[['questions', 'Vragen'], ['theme', 'Thema'], ['settings', 'Instellingen']].map(([k, l]) => (
            <button key={k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>{l}</button>
          ))}
        </div>
      </div>
      {tab === 'questions' && <QuestionsTab quiz={quiz} update={update} sel={sel} setSel={setSel} />}
      {tab === 'theme' && <ThemeTab quiz={quiz} update={update} />}
      {tab === 'settings' && <SettingsTab quiz={quiz} update={update} user={user} />}
    </div>
  );
}

// ---------------- Vragen ----------------
function QuestionsTab({ quiz, update, sel, setSel }) {
  const [addMenu, setAddMenu] = useState(null);
  const round = quiz.rounds[sel.r];
  const question = sel.q != null ? round?.questions[sel.q] : null;

  const move = (arr, i, d) => { const j = i + d; if (j < 0 || j >= arr.length) return false; [arr[i], arr[j]] = [arr[j], arr[i]]; return true; };

  const addRound = () => {
    update((q) => { q.rounds.push({ id: rid(), title: `Ronde ${q.rounds.length + 1}`, description: '', questions: [] }); });
    setSel({ r: quiz.rounds.length, q: null });
  };
  const addQuestion = (ri, type) => {
    update((q) => { q.rounds[ri].questions.push(newQuestion(type, q.settings)); });
    setSel({ r: ri, q: quiz.rounds[ri].questions.length });
    setAddMenu(null);
  };

  return (
    <div className="editor-body">
      <aside className="ed-tree card">
        {quiz.rounds.map((r, ri) => (
          <div key={r.id} className="tree-round">
            <button className={`tree-item tree-round-title ${sel.r === ri && sel.q == null ? 'on' : ''}`} onClick={() => setSel({ r: ri, q: null })}>
              <span className="tree-rn">R{ri + 1}</span><span className="ol-t">{r.title || 'Naamloze ronde'}</span>
              <small>{r.questions.length}</small>
            </button>
            {r.questions.map((qq, qi) => (
              <button key={qq.id} className={`tree-item tree-q ${sel.r === ri && sel.q === qi ? 'on' : ''}`} onClick={() => setSel({ r: ri, q: qi })}>
                <span className="ol-n">{qi + 1}</span>
                <span className="ol-t">{qq.text || <em className="muted">Nieuwe vraag</em>}</span>
                {qq.media?.url && <Icon name={qq.media.type === 'audio' ? 'music' : qq.media.type} size={14} />}
              </button>
            ))}
            <div className="tree-add">
              <button className="btn btn-ghost btn-sm" onClick={() => setAddMenu(addMenu === ri ? null : ri)}><Icon name="plus" size={14} /> Vraag</button>
              {addMenu === ri && (
                <div className="add-menu">
                  {Object.entries(TYPE_LABELS).map(([k, l]) => <button key={k} onClick={() => addQuestion(ri, k)}>{l}</button>)}
                </div>
              )}
            </div>
          </div>
        ))}
        <button className="btn btn-block" onClick={addRound}><Icon name="plus" size={14} /> Ronde toevoegen</button>
      </aside>

      <section className="ed-main">
        {question ? (
          <QuestionForm
            key={question.id}
            q={question}
            index={sel.q}
            onChange={(fn) => update((qz) => fn(qz.rounds[sel.r].questions[sel.q]))}
            onMove={(d) => { let ok = false; update((qz) => { ok = move(qz.rounds[sel.r].questions, sel.q, d); }); setSel({ r: sel.r, q: Math.max(0, Math.min(round.questions.length - 1, sel.q + d)) }); }}
            onDuplicate={() => { update((qz) => { const c = structuredClone(question); c.id = rid(); qz.rounds[sel.r].questions.splice(sel.q + 1, 0, c); }); setSel({ r: sel.r, q: sel.q + 1 }); }}
            onDelete={() => { if (confirm('Deze vraag verwijderen?')) { update((qz) => { qz.rounds[sel.r].questions.splice(sel.q, 1); }); setSel({ r: sel.r, q: null }); } }}
            moveTargets={quiz.rounds.map((r) => r.title)}
            onMoveRound={(to) => { update((qz) => { const [x] = qz.rounds[sel.r].questions.splice(sel.q, 1); qz.rounds[to].questions.push(x); }); setSel({ r: to, q: quiz.rounds[to].questions.length - (to === sel.r ? 1 : 0) }); }}
            round={sel.r}
          />
        ) : round ? (
          <div className="card form">
            <div className="form-head">
              <h2>Ronde {sel.r + 1}</h2>
              <div className="row">
                <button className="btn btn-icon btn-sm" title="Omhoog" onClick={() => { update((qz) => move(qz.rounds, sel.r, -1)); setSel({ r: Math.max(0, sel.r - 1), q: null }); }}><Icon name="up" size={15} /></button>
                <button className="btn btn-icon btn-sm" title="Omlaag" onClick={() => { update((qz) => move(qz.rounds, sel.r, 1)); setSel({ r: Math.min(quiz.rounds.length - 1, sel.r + 1), q: null }); }}><Icon name="down" size={15} /></button>
                <button className="btn btn-icon btn-sm danger" title="Ronde verwijderen" disabled={quiz.rounds.length < 2}
                  onClick={() => { if (confirm(`Ronde "${round.title}" met ${round.questions.length} vragen verwijderen?`)) { update((qz) => { qz.rounds.splice(sel.r, 1); }); setSel({ r: 0, q: null }); } }}><Icon name="trash" size={15} /></button>
              </div>
            </div>
            <label className="label">Naam van de ronde</label>
            <input className="input" value={round.title} onChange={(e) => update((qz) => { qz.rounds[sel.r].title = e.target.value; })} />
            <label className="label">Omschrijving <span className="muted">(op het scherm bij de start van de ronde)</span></label>
            <textarea className="input" rows={2} value={round.description || ''} onChange={(e) => update((qz) => { qz.rounds[sel.r].description = e.target.value; })} />
            <div className="empty-hint">
              <p className="muted">{round.questions.length ? 'Kies links een vraag om te bewerken, of voeg er een toe:' : 'Deze ronde heeft nog geen vragen. Voeg er een toe:'}</p>
              <div className="type-buttons">
                {Object.entries(TYPE_LABELS).map(([k, l]) => <button key={k} className="btn" onClick={() => addQuestion(sel.r, k)}><Icon name="plus" size={14} /> {l}</button>)}
              </div>
            </div>
          </div>
        ) : null}
      </section>
    </div>
  );
}

function QuestionForm({ q, index, onChange, onMove, onDuplicate, onDelete, moveTargets, onMoveRound, round }) {
  const set = (k, v) => onChange((x) => { x[k] = v; });
  const changeType = (type) => onChange((x) => {
    const fresh = newQuestion(type);
    x.type = type;
    const keys = ['options', 'correct', 'accepted', 'unit', 'items', 'partial', 'target', 'radius', 'aspect'];
    for (const k of keys) delete x[k];
    for (const k of keys) if (k in fresh) x[k] = fresh[k];
  });

  return (
    <div className="card form">
      <div className="form-head">
        <h2>Vraag {index + 1}</h2>
        <div className="row">
          <select className="input input-sm" value="" onChange={(e) => e.target.value !== '' && onMoveRound(Number(e.target.value))} title="Verplaats naar ronde">
            <option value="">Verplaats naar…</option>
            {moveTargets.map((t, i) => i !== round && <option key={i} value={i}>R{i + 1}: {t}</option>)}
          </select>
          <button className="btn btn-icon btn-sm" title="Omhoog" onClick={() => onMove(-1)}><Icon name="up" size={15} /></button>
          <button className="btn btn-icon btn-sm" title="Omlaag" onClick={() => onMove(1)}><Icon name="down" size={15} /></button>
          <button className="btn btn-icon btn-sm" title="Dupliceren" onClick={onDuplicate}><Icon name="copy" size={15} /></button>
          <button className="btn btn-icon btn-sm danger" title="Verwijderen" onClick={onDelete}><Icon name="trash" size={15} /></button>
        </div>
      </div>

      <div className="seg">
        {Object.entries(TYPE_LABELS).map(([k, l]) => <button key={k} className={q.type === k ? 'on' : ''} onClick={() => q.type !== k && changeType(k)}>{l}</button>)}
      </div>

      <label className="label">Vraag</label>
      <textarea className="input input-q" rows={2} autoFocus={!q.text} value={q.text} placeholder="Typ hier de vraag…" onChange={(e) => set('text', e.target.value)} />

      {q.type === 'pin' ? (
        <>
          <label className="label">Afbeelding <span className="muted">(spelers tikken hierop een plek aan; klik daarna in het voorbeeld op de juiste plek)</span></label>
          <MediaField value={q.media} onChange={(m) => set('media', m)} accept="image/*" only="image" />
        </>
      ) : (
        <>
          <label className="label">Media bij de vraag <span className="muted">(optioneel: afbeelding, muziek of video)</span></label>
          <MediaField value={q.media} onChange={(m) => set('media', m)} />
        </>
      )}

      <div className="answer-block">
        {q.type === 'multiple' && (
          <>
            <label className="label">Antwoordopties <span className="muted">(klik op de letter om het juiste antwoord aan te wijzen)</span></label>
            {q.options.map((o, i) => (
              <div key={i} className={`opt-row ${q.correct === i ? 'correct' : ''}`}>
                <button className="opt-pick" style={{ '--c': OPTION_COLORS[i] }} onClick={() => set('correct', i)} title="Markeer als juist">{q.correct === i ? '✓' : LETTERS[i]}</button>
                <input className="input" value={o} placeholder={`Optie ${LETTERS[i]}`} onChange={(e) => onChange((x) => { x.options[i] = e.target.value; })} />
                <button className="btn btn-icon btn-sm" disabled={q.options.length <= 2} onClick={() => onChange((x) => { x.options.splice(i, 1); if (x.correct >= x.options.length) x.correct = 0; else if (x.correct > i) x.correct--; })}><Icon name="x" size={14} /></button>
              </div>
            ))}
            {q.options.length < 6 && <button className="btn btn-ghost btn-sm" onClick={() => onChange((x) => { x.options.push(''); })}><Icon name="plus" size={14} /> Optie toevoegen</button>}
          </>
        )}
        {q.type === 'truefalse' && (
          <>
            <label className="label">Juiste antwoord</label>
            <div className="seg">
              <button className={q.correct === true ? 'on' : ''} onClick={() => set('correct', true)}>✓ Waar</button>
              <button className={q.correct === false ? 'on' : ''} onClick={() => set('correct', false)}>✗ Niet waar</button>
            </div>
          </>
        )}
        {q.type === 'open' && (
          <>
            <label className="label">Goede antwoorden <span className="muted">(hoofdletters, accenten en kleine typfouten worden automatisch goed gerekend; je kunt tijdens de quiz ook handmatig corrigeren)</span></label>
            {(q.accepted || []).map((a, i) => (
              <div key={i} className="opt-row">
                <input className="input" value={a} placeholder={i === 0 ? 'Hoofdantwoord (wordt getoond)' : 'Alternatief antwoord'} onChange={(e) => onChange((x) => { x.accepted[i] = e.target.value; })} />
                <button className="btn btn-icon btn-sm" disabled={q.accepted.length <= 1} onClick={() => onChange((x) => { x.accepted.splice(i, 1); })}><Icon name="x" size={14} /></button>
              </div>
            ))}
            <button className="btn btn-ghost btn-sm" onClick={() => onChange((x) => { x.accepted = [...(x.accepted || []), '']; })}><Icon name="plus" size={14} /> Alternatief toevoegen</button>
          </>
        )}
        {q.type === 'estimate' && (
          <div className="grid-2">
            <div>
              <label className="label">Juiste getal</label>
              <input className="input" inputMode="decimal" value={q.correct} onChange={(e) => set('correct', e.target.value)} placeholder="bijv. 1969" />
            </div>
            <div>
              <label className="label">Eenheid <span className="muted">(optioneel)</span></label>
              <input className="input" value={q.unit || ''} onChange={(e) => set('unit', e.target.value)} placeholder="bijv. km, jaar, euro" />
            </div>
            <p className="muted small span-2">Wie het dichtst bij zit, krijgt de punten (bij gelijke afstand iedereen).</p>
          </div>
        )}
        {q.type === 'order' && (
          <>
            <label className="label">Items in de goede volgorde <span className="muted">(van boven naar beneden; spelers krijgen ze door elkaar)</span></label>
            {(q.items || []).map((it, i) => (
              <div key={i} className="opt-row">
                <span className="order-num">{i + 1}</span>
                <input className="input" value={it} placeholder={`Item ${i + 1}`} onChange={(e) => onChange((x) => { x.items[i] = e.target.value; })} />
                <button className="btn btn-icon btn-sm" disabled={i === 0} title="Omhoog" onClick={() => onChange((x) => { [x.items[i - 1], x.items[i]] = [x.items[i], x.items[i - 1]]; })}><Icon name="up" size={14} /></button>
                <button className="btn btn-icon btn-sm" disabled={q.items.length <= 2} onClick={() => onChange((x) => { x.items.splice(i, 1); })}><Icon name="x" size={14} /></button>
              </div>
            ))}
            {q.items.length < 8 && <button className="btn btn-ghost btn-sm" onClick={() => onChange((x) => { x.items.push(''); })}><Icon name="plus" size={14} /> Item toevoegen</button>}
            {new Set(q.items.map((x) => x.trim().toLowerCase())).size !== q.items.length && <div className="error">Elk item moet anders zijn.</div>}
            <label className="check-row" style={{ marginTop: 8 }}><input type="checkbox" checked={q.partial !== false} onChange={(e) => set('partial', e.target.checked)} /> Deelpunten voor items op de goede plek</label>
          </>
        )}
        {q.type === 'pin' && <PinEditor q={q} onChange={onChange} />}
      </div>

      <div className="grid-3">
        <div>
          <label className="label">Punten</label>
          <input className="input" type="number" min="0" step="0.5" value={q.points ?? 1} onChange={(e) => set('points', Number(e.target.value))} />
        </div>
        <div>
          <label className="label">Tijd (seconden)</label>
          <input className="input" type="number" min="0" step="5" value={q.time ?? 30} onChange={(e) => set('time', Number(e.target.value))} />
          <small className="muted">0 = geen timer, jij sluit zelf</small>
        </div>
      </div>

      <label className="label">Toelichting bij het antwoord <span className="muted">(optioneel, getoond bij onthullen)</span></label>
      <textarea className="input" rows={2} value={q.explanation || ''} onChange={(e) => set('explanation', e.target.value)} placeholder="Leuk weetje of uitleg…" />

      <label className="label">Media bij het antwoord <span className="muted">(optioneel, vervangt de vraagmedia bij onthullen)</span></label>
      <MediaField value={q.answerMedia} onChange={(m) => set('answerMedia', m)} />
    </div>
  );
}

// Juiste plek en straal kiezen voor een aanwijsvraag
function PinEditor({ q, onChange }) {
  const img = q.media?.type === 'image' ? q.media.url : null;
  if (!img) return <p className="muted small">Kies eerst een afbeelding hierboven.</p>;
  const click = (e) => {
    const r = e.currentTarget.getBoundingClientRect();
    const x = (e.clientX - r.left) / r.width, y = (e.clientY - r.top) / r.height;
    onChange((qq) => { qq.target = { x: Math.round(x * 1e4) / 1e4, y: Math.round(y * 1e4) / 1e4 }; qq.aspect = Math.round((r.width / r.height) * 1000) / 1000; });
  };
  const radius = Number(q.radius) || 0.08;
  return (
    <>
      <label className="label">Juiste plek <span className="muted">(klik op de afbeelding)</span></label>
      <div className="pin-stage editor" onClick={click}>
        <img src={img} alt="" draggable={false} onLoad={(e) => { const a = e.target.naturalWidth / e.target.naturalHeight; if (a && Math.abs(a - (q.aspect || 0)) > 0.01) onChange((qq) => { qq.aspect = Math.round(a * 1000) / 1000; }); }} />
        {q.target && <span className="pin-zone" style={{ left: `${q.target.x * 100}%`, top: `${q.target.y * 100}%`, width: `${radius * 200}%` }} />}
        {q.target && <span className="pin target" style={{ left: `${q.target.x * 100}%`, top: `${q.target.y * 100}%` }} />}
      </div>
      {!q.target && <div className="error">Klik nog op de juiste plek.</div>}
      <label className="label">Hoe precies? <span className="muted">(binnen de cirkel is goed)</span></label>
      <div className="seg">
        {[[0.04, 'Heel precies'], [0.08, 'Precies'], [0.13, 'Ruim'], [0.2, 'Heel ruim']].map(([v, l]) => (
          <button key={v} className={Math.abs(radius - v) < 0.001 ? 'on' : ''} onClick={() => onChange((qq) => { qq.radius = v; })}>{l}</button>
        ))}
      </div>
    </>
  );
}

// Reservebestand bij een YouTube-fragment: speelt automatisch als er geen internet is
function OfflineFallback({ value, onChange }) {
  const ref = useRef(null);
  const [progress, setProgress] = useState(null);
  const [err, setErr] = useState('');
  const pick = async (file) => {
    if (!file) return;
    setErr(''); setProgress(0);
    try {
      const r = await uploadFile(file, setProgress);
      if (!['audio', 'video'].includes(r.type)) throw new Error('Kies een audio- of videobestand.');
      onChange({ ...value, fallback: { type: r.type, url: r.url, name: r.name } });
    } catch (e) { setErr(e.message); }
    setProgress(null);
  };
  const fb = value.fallback;
  return (
    <div className={`offline-box ${fb ? 'ok' : ''}`}>
      <input ref={ref} type="file" accept="audio/*,video/*" hidden onChange={(e) => { pick(e.target.files[0]); e.target.value = ''; }} />
      <div className="offline-head"><strong>Zonder internet</strong>{fb ? <span className="tag ok">✓ klaar voor de LAN</span> : <span className="tag warn">alleen met internet</span>}</div>
      {fb ? (
        <div className="row small">
          <span className="muted">Reservebestand: {fb.name}</span>
          <button className="btn btn-sm" onClick={() => ref.current.click()}>Vervangen</button>
          <button className="btn btn-sm danger" onClick={() => onChange({ ...value, fallback: null })}>Weghalen</button>
        </div>
      ) : (
        <div className="row small">
          <span className="muted">Upload je eigen audio- of videofragment (al op lengte geknipt). Dat speelt automatisch als YouTube niet bereikbaar is.</span>
          <button className="btn btn-sm" onClick={() => ref.current.click()}>{progress != null ? `Uploaden… ${Math.round(progress * 100)}%` : 'Reservebestand kiezen'}</button>
        </div>
      )}
      {err && <div className="error">{err}</div>}
    </div>
  );
}

function MediaField({ value, onChange, accept = 'image/*,audio/*,video/*', only }) {
  const ref = useRef(null);
  const [yt, setYt] = useState('');
  const addYouTube = () => {
    const p = parseYouTube(yt);
    if (!p) return setErr('Dit is geen geldige YouTube-link.');
    setErr(''); setYt('');
    onChange({ type: 'youtube', videoId: p.videoId, url: `https://youtu.be/${p.videoId}`, start: p.start || 0, end: 0, hideVideo: false, showOnReveal: true, name: 'YouTube' });
  };
  const [progress, setProgress] = useState(null);
  const [err, setErr] = useState('');
  const pick = async (file) => {
    if (!file) return;
    setErr(''); setProgress(0);
    try {
      const r = await uploadFile(file, setProgress);
      if (only && r.type !== only) throw new Error('Dit bestandstype past hier niet.');
      if (!['image', 'audio', 'video'].includes(r.type)) throw new Error('Alleen afbeeldingen, audio of video.');
      onChange({ type: r.type, url: r.url, name: r.name });
    } catch (e) { setErr(e.message); }
    setProgress(null);
  };
  return (
    <div className="media-field"
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => { e.preventDefault(); pick(e.dataTransfer.files[0]); }}>
      <input ref={ref} type="file" accept={accept} hidden onChange={(e) => { pick(e.target.files[0]); e.target.value = ''; }} />
      {value?.url ? (
        <div className="media-preview">
          <Media key={value.videoId || value.url} media={value.type === 'youtube' ? { ...value, hideVideo: false } : value} controls />
          <div className="media-info">
            <span className="tag"><Icon name={value.type === 'audio' ? 'music' : value.type === 'youtube' ? 'video' : value.type} size={14} /> {value.name || value.type}</span>
            {value.type === 'youtube' && (
              <>
                <label className="check-row"><input type="checkbox" checked={!!value.hideVideo} onChange={(e) => onChange({ ...value, hideVideo: e.target.checked })} /> Beeld verbergen (alleen geluid, voor muziekvragen)</label>
                {value.hideVideo && <label className="check-row"><input type="checkbox" checked={value.showOnReveal !== false} onChange={(e) => onChange({ ...value, showOnReveal: e.target.checked })} /> Beeld wel tonen bij het antwoord</label>}
                <OfflineFallback value={value} onChange={onChange} />
              </>
            )}
            {(value.type === 'audio' || value.type === 'video' || value.type === 'youtube') && (
              <div className="row small">
                <label>Start <input className="input input-xs" type="number" min="0" value={value.start || ''} placeholder="0" onChange={(e) => onChange({ ...value, start: Number(e.target.value) || 0 })} /> s</label>
                <label>Stop <input className="input input-xs" type="number" min="0" value={value.end || ''} placeholder="einde" onChange={(e) => onChange({ ...value, end: Number(e.target.value) || 0 })} /> s</label>
              </div>
            )}
            <div className="row">
              {value.type !== 'youtube' && <button className="btn btn-sm" onClick={() => ref.current.click()}>Vervangen</button>}
              <button className="btn btn-sm danger" onClick={() => onChange(null)}>Verwijderen</button>
            </div>
          </div>
        </div>
      ) : (
        <button className="drop-zone" onClick={() => ref.current.click()}>
          {progress != null ? <span>Uploaden… {Math.round(progress * 100)}%</span> : (
            <>
              <span className="dz-icons"><Icon name="image" /><Icon name="music" /><Icon name="video" /></span>
              <span>Sleep een bestand hierheen of <u>kies een bestand</u></span>
            </>
          )}
        </button>
      )}
      {!value?.url && only !== 'image' && (
        <div className="yt-add">
          <span className="yt-logo">▶</span>
          <input className="input input-sm" value={yt} placeholder="…of plak een YouTube-link" onChange={(e) => setYt(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && (e.preventDefault(), addYouTube())} />
          <button className="btn btn-sm" disabled={!yt.trim()} onClick={addYouTube}>Toevoegen</button>
        </div>
      )}
      {err && <div className="error">{err}</div>}
    </div>
  );
}

// ---------------- Thema ----------------
function ThemeTab({ quiz, update }) {
  const t = resolveTheme(quiz.theme);
  const set = (k, v) => update((q) => { q.theme = { ...q.theme, [k]: v }; });
  const setPreset = (p) => update((q) => { q.theme = { preset: p, logo: q.theme.logo, backgroundImage: q.theme.backgroundImage }; });

  return (
    <div className="editor-body theme-body">
      <section className="ed-main">
        <div className="card form">
          <h2>Stijl</h2>
          {[['1CON en algemeen', (p) => p.group !== 'games'], ['Game-thema\'s', (p) => p.group === 'games']].map(([title, fits]) => (
            <div key={title}>
              <div className="preset-group">{title}</div>
              <div className="preset-grid">
                {Object.entries(PRESETS).filter(([, p]) => fits(p)).map(([k, p]) => (
                  <button key={k} className={`preset ${themeClass({ preset: k })} ${quiz.theme.preset === k ? 'on' : ''}`} onClick={() => setPreset(k)}
                    style={{ ...themeVars({ preset: k }), background: p.bg, color: p.text }}>
                    <span className="preset-dots"><i style={{ background: p.primary }} /><i style={{ background: p.accent }} /></span>
                    <span className="preset-name" style={{ fontFamily: FONTS[p.headingFont].css, fontSize: p.headingFont === 'pixel' ? 10 : p.headingFont === 'teko' ? 20 : 15 }}>{p.label}</span>
                    {p.hint && <span className="preset-hint">{p.hint}</span>}
                  </button>
                ))}
              </div>
            </div>
          ))}

          <h3>Kleuren</h3>
          <div className="color-grid">
            {[['primary', 'Hoofdkleur'], ['accent', 'Accent'], ['bg', 'Achtergrond'], ['surface', 'Vlakken'], ['text', 'Tekst']].map(([k, l]) => (
              <label key={k} className="color-field">
                <input type="color" value={t[k]} onChange={(e) => set(k, e.target.value)} />
                <span>{l}<small>{t[k]}</small></span>
              </label>
            ))}
          </div>

          <h3>Lettertypes</h3>
          <div className="grid-2">
            <div>
              <label className="label">Koppen</label>
              <select className="input" value={t.headingFont} onChange={(e) => set('headingFont', e.target.value)}>
                {Object.entries(FONTS).map(([k, f]) => <option key={k} value={k}>{f.label}</option>)}
              </select>
            </div>
            <div>
              <label className="label">Tekst</label>
              <select className="input" value={t.bodyFont} onChange={(e) => set('bodyFont', e.target.value)}>
                {Object.entries(FONTS).filter(([k]) => k !== 'pixel').map(([k, f]) => <option key={k} value={k}>{f.label}</option>)}
              </select>
            </div>
            <div>
              <label className="label">Achtergrondpatroon</label>
              <select className="input" value={t.pattern} onChange={(e) => set('pattern', e.target.value)}>
                {Object.entries(PATTERNS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
              </select>
            </div>
          </div>

          <h3>Afbeeldingen</h3>
          <div className="grid-2">
            <div>
              <label className="label">Logo</label>
              <MediaField value={t.logo ? { type: 'image', url: t.logo } : null} onChange={(m) => set('logo', m?.url || '')} accept="image/*" only="image" />
            </div>
            <div>
              <label className="label">Achtergrondafbeelding</label>
              <MediaField value={t.backgroundImage ? { type: 'image', url: t.backgroundImage } : null} onChange={(m) => set('backgroundImage', m?.url || '')} accept="image/*" only="image" />
            </div>
          </div>
        </div>
      </section>
      <aside className="theme-preview-wrap">
        <div className="label">Voorbeeld beamerscherm</div>
        <ThemePreview quiz={quiz} />
        <div className="label">Voorbeeld telefoon</div>
        <PhonePreview quiz={quiz} />
      </aside>
    </div>
  );
}

function ThemePreview({ quiz }) {
  return (
    <Themed theme={quiz.theme} className="preview-screen">
      <div className="pv-top">
        {quiz.theme.logo ? <img src={quiz.theme.logo} alt="" /> : <Logo size="sm" />}
        <span>{quiz.title}</span>
      </div>
      <div className="pv-q">Welke game introduceerde de term "headshot"?</div>
      <div className="pv-opts">
        {['Quake', 'Counter-Strike', 'Doom', 'Unreal'].map((o, i) => (
          <div key={i} className="sc-opt" style={{ '--c': OPTION_COLORS[i] }}><b>{LETTERS[i]}</b><span>{o}</span></div>
        ))}
      </div>
    </Themed>
  );
}

function PhonePreview({ quiz }) {
  return (
    <Themed theme={quiz.theme} className="preview-phone">
      <div className="player-bar"><div className="pb-name">Bonne</div><div className="pb-score"><span>12</span> pnt</div></div>
      <div className="pv-phone-body">
        <div className="eyebrow">Vraag 3 · Open vraag</div>
        <div className="pq-text">Wat is de hoofdstad van Australië?</div>
        <div className="input input-lg">Canberra</div>
        <div className="btn btn-primary btn-block">Versturen</div>
      </div>
    </Themed>
  );
}

// ---------------- Instellingen ----------------
function SettingsTab({ quiz, update, user }) {
  const s = quiz.settings || {};
  const [users, setUsers] = useState([]);
  useEffect(() => { if (user?.role === 'admin') api('/api/users').then(setUsers).catch(() => {}); }, [user]);
  const set = (k, v) => update((q) => { q.settings = { ...q.settings, [k]: v }; });
  const [sharing, setSharing] = useState(false);
  const isOwner = quiz.access === 'owner';
  return (
    <div className="editor-body single">
      <section className="ed-main">
        <div className="card form">
          <h2>Delen</h2>
          {isOwner ? (
            <>
              <p className="muted small">{quiz.shares?.length ? `Gedeeld met ${quiz.shares.length} ${quiz.shares.length === 1 ? 'quizmaster' : 'quizmasters'}.` : 'Nog met niemand gedeeld.'} Andere quizmasters kunnen deze quiz dan bewerken of alleen hosten.</p>
              <div className="row"><button className="btn" onClick={() => setSharing(true)}><Icon name="share" size={15} /> Delen met quizmasters…</button></div>
              {sharing && <ShareDialog quiz={quiz} onClose={() => setSharing(false)} onSaved={(shares) => { setSharing(false); update((q) => { q.shares = shares; }); }} />}
            </>
          ) : <p className="muted small">Deze quiz is met je gedeeld. Je mag hem bewerken en hosten; alleen de eigenaar of een beheerder kan hem verwijderen of het delen aanpassen.</p>}
        </div>
        <div className="card form">
          <h2>Algemeen</h2>
          <label className="label">Omschrijving <span className="muted">(op het lobbyscherm)</span></label>
          <textarea className="input" rows={2} value={quiz.description || ''} onChange={(e) => update((q) => { q.description = e.target.value; })} />
          {user?.role === 'admin' && users.length > 0 && (
            <>
              <label className="label">Eigenaar <span className="muted">(plus beheerders en de quizmasters met wie hij gedeeld is)</span></label>
              <select className="input" value={quiz.ownerId || ''} onChange={(e) => update((q) => { q.ownerId = e.target.value; })}>
                {users.map((u) => <option key={u.id} value={u.id}>{u.name} ({u.username})</option>)}
              </select>
            </>
          )}
          <label className="label">Standaard speelvorm</label>
          <div className="seg">
            <button className={s.defaultMode !== 'team' ? 'on' : ''} onClick={() => set('defaultMode', 'solo')}>Individueel</button>
            <button className={s.defaultMode === 'team' ? 'on' : ''} onClick={() => set('defaultMode', 'team')}>In teams</button>
          </div>
          <div className="grid-3">
            <div>
              <label className="label">Standaardtijd nieuwe vragen (s)</label>
              <input className="input" type="number" min="0" value={s.defaultTime ?? 30} onChange={(e) => set('defaultTime', Number(e.target.value))} />
            </div>
            <div>
              <label className="label">Standaardpunten nieuwe vragen</label>
              <input className="input" type="number" min="0" step="0.5" value={s.defaultPoints ?? 1} onChange={(e) => set('defaultPoints', Number(e.target.value))} />
            </div>
          </div>
          <h2>Spelregels</h2>
          <Toggle checked={!!s.joker} onChange={(v) => set('joker', v)} title="Joker" desc="Elke speler kan één keer per quiz een joker inzetten op een ronde: alle punten in die ronde tellen dubbel." />
          <Toggle checked={!!s.speedBonus} onChange={(v) => set('speedBonus', v)} title="Snelheidsbonus" desc="Bij meerkeuze en waar/niet waar levert een snel goed antwoord tot 50% extra punten op." />
          <Toggle checked={s.sounds !== false} onChange={(v) => set('sounds', v)} title="Geluidseffecten" desc="Geluiden op het beamerscherm: nieuwe speler, ronde-intro, aftellen, tijd om, onthulling en tromgeroffel bij het podium." />
          <Toggle checked={s.animations !== false} onChange={(v) => set('animations', v)} title="Animaties" desc="Overgangen tussen schermen, een scorebord waarop spelers omhoog en omlaag schuiven en een podium dat één voor één onthuld wordt. Zet uit voor een rustige quiz of een trage beamer-pc." />
          <Toggle checked={s.imagesOnPhones !== false} onChange={(v) => set('imagesOnPhones', v)} title="Afbeeldingen ook op telefoons" desc="Toon vraagafbeeldingen ook op het scherm van de spelers. Zet uit als je wilt dat iedereen naar de beamer kijkt." />
        </div>
      </section>
    </div>
  );
}

function Toggle({ checked, onChange, title, desc }) {
  return (
    <label className="toggle-row">
      <span className={`switch ${checked ? 'on' : ''}`}><input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} /><i /></span>
      <span><strong>{title}</strong><small className="muted">{desc}</small></span>
    </label>
  );
}
