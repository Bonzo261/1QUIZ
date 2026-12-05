// Demo-quiz bij de eerste start, zodat er meteen iets te proberen valt.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { QUIZ_DIR, MEDIA_DIR, DATA_DIR, newId, saveQuiz } from './store.js';

const DEMO_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), 'demo');
const SEEDED_FILE = path.join(DATA_DIR, 'seeded.json');

const LOGO_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 450">
<defs><linearGradient id="g" x1="0" x2="1" y1="0" y2="1"><stop offset="0" stop-color="#0b1020"/><stop offset="1" stop-color="#1b1140"/></linearGradient></defs>
<rect width="800" height="450" fill="url(#g)"/>
<g fill="none" stroke="#22d3ee" stroke-width="10" stroke-linejoin="round">
<rect x="250" y="110" width="300" height="190" rx="18"/>
<path d="M360 300 L340 350 H460 L440 300"/></g>
<g fill="#f472b6"><circle cx="330" cy="200" r="16"/><circle cx="470" cy="200" r="16"/></g>
<path d="M340 245 Q400 285 460 245" stroke="#f472b6" stroke-width="10" fill="none" stroke-linecap="round"/>
<text x="400" y="410" font-family="sans-serif" font-size="34" font-weight="700" fill="#e8ecf8" text-anchor="middle">Welk apparaat is dit?</text>
</svg>`;

export function seedDemo() {
  if (fs.readdirSync(QUIZ_DIR).some((f) => f.endsWith('.json'))) return;
  const img = `demo-${newId(3)}.svg`;
  fs.writeFileSync(path.join(MEDIA_DIR, img), LOGO_SVG);
  const q = (o) => ({ id: newId(4), points: 1, time: 30, media: null, ...o });
  saveQuiz({
    id: newId(),
    title: '1CON Demo-quiz',
    description: 'Een korte proefquiz om alles uit te proberen.',
    theme: { preset: '1quiz' },
    settings: { defaultTime: 30, defaultPoints: 1, speedBonus: false, joker: true, imagesOnPhones: true, defaultMode: 'solo' },
    rounds: [
      {
        id: newId(4), title: 'Opwarmertje', description: 'Even de vingers losmaken.',
        questions: [
          q({ type: 'multiple', text: 'In welk jaar verscheen de eerste Counter-Strike (als Half-Life mod)?', options: ['1996', '1999', '2002', '2004'], correct: 1, time: 20 }),
          q({ type: 'truefalse', text: 'Een LAN-party is vernoemd naar het Local Area Network.', correct: true, time: 15 }),
          q({ type: 'open', text: 'Wat is de hoofdstad van Australië?', accepted: ['Canberra'], explanation: 'Niet Sydney, niet Melbourne!' }),
        ],
      },
      {
        id: newId(4), title: 'Beeld & schatten', description: 'Kijk goed en gok slim.',
        questions: [
          q({ type: 'open', text: 'Wat zie je op de afbeelding?', accepted: ['computer', 'monitor', 'pc', 'beeldscherm'], media: { type: 'image', url: `/media/${img}` } }),
          q({ type: 'estimate', text: 'Hoeveel pixels heeft een Full HD-scherm (1920×1080) in totaal? Dichtstbij wint!', correct: 2073600, unit: 'pixels', time: 25, points: 2 }),
        ],
      },
    ],
    createdAt: Date.now(),
  });
}

// Testquiz met alle vraagtypen en mediasoorten. Wordt één keer toegevoegd, ook als er al quizzen zijn.
// Bestaande quizzen worden nooit overschreven, en wie de testquiz verwijdert krijgt hem niet terug.
export function seedTestQuiz() {
  let seeded = [];
  try { seeded = JSON.parse(fs.readFileSync(SEEDED_FILE, 'utf8')); } catch {}
  // Elke testquiz één keer; nieuwe testquizzen in latere versies komen er vanzelf bij
  for (const [key, file] of [['testquiz-1', 'testquiz.json'], ['testquiz-2', 'testquiz-typen.json']]) {
    if (seeded.includes(key)) continue;
    try {
      const quiz = JSON.parse(fs.readFileSync(path.join(DEMO_DIR, file), 'utf8'));
      if (!fs.existsSync(path.join(QUIZ_DIR, `${quiz.id}.json`))) {
        for (const f of fs.readdirSync(path.join(DEMO_DIR, 'media'))) {
          const dest = path.join(MEDIA_DIR, f);
          if (!fs.existsSync(dest)) fs.copyFileSync(path.join(DEMO_DIR, 'media', f), dest);
        }
        saveQuiz({ ...quiz, createdAt: Date.now() });
      }
      seeded.push(key);
      fs.writeFileSync(SEEDED_FILE, JSON.stringify(seeded));
    } catch (e) {
      console.warn('Testquiz kon niet worden toegevoegd:', e.message);
    }
  }
}
