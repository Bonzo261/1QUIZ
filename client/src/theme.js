// Thema's: presets + eigen aanpassingen per quiz.
export const FONTS = {
  barlow: { label: 'Barlow Semi Condensed (1CON)', css: "'Barlow Semi Condensed', system-ui, sans-serif" },
  inter: { label: 'Inter (strak)', css: "'Inter Variable', system-ui, sans-serif" },
  grotesk: { label: 'Space Grotesk (modern)', css: "'Space Grotesk Variable', system-ui, sans-serif" },
  orbitron: { label: 'Orbitron (sci-fi)', css: "'Orbitron', system-ui, sans-serif" },
  bebas: { label: 'Bebas Neue (affiche)', css: "'Bebas Neue', Impact, sans-serif" },
  pixel: { label: 'Press Start 2P (retro)', css: "'Press Start 2P', monospace" },
  teko: { label: 'Teko (militair, strak)', css: "'Teko', 'Barlow Semi Condensed', sans-serif" },
  stencil: { label: 'Black Ops One (stencil)', css: "'Black Ops One', Impact, sans-serif" },
  cinzel: { label: 'Cinzel (klassiek)', css: "'Cinzel', Georgia, serif" },
  bungee: { label: 'Bungee (stoer)', css: "'Bungee', Impact, sans-serif" },
  system: { label: 'Systeemlettertype', css: 'system-ui, -apple-system, Segoe UI, Roboto, sans-serif' },
};

export const PATTERNS = {
  none: 'Geen', grid: 'Raster', dots: 'Stippen', scanlines: 'Scanlines', hex: 'Zeshoeken (HUD)', camo: 'Camouflage',
  sunset: 'Neon zonsondergang', parchment: 'Perkament', triangles: 'Driehoeken', blocks: 'Blokken', stripes: 'Schuine strepen', checker: 'Finishvlag',
};

export const PRESETS = {
  '1quiz': {
    label: '1CON (donker)', bg: '#06142f', surface: '#0c2250', text: '#eef3ff',
    primary: '#8BBF77', accent: '#4f86e8', headingFont: 'barlow', bodyFont: 'inter', pattern: 'grid',
  },
  '1quiz-licht': {
    label: '1CON (licht)', bg: '#f3f6fb', surface: '#ffffff', text: '#0B3780',
    primary: '#0B3780', accent: '#8BBF77', headingFont: 'barlow', bodyFont: 'inter', pattern: 'none',
  },
  neon: {
    label: '1CON Neon', bg: '#0a0e1a', surface: '#131a2c', text: '#e8ecf8',
    primary: '#22d3ee', accent: '#f472b6', headingFont: 'orbitron', bodyFont: 'inter', pattern: 'grid',
  },
  arcade: {
    label: 'Retro arcade', bg: '#12092a', surface: '#1f1442', text: '#f4f0ff',
    primary: '#facc15', accent: '#4ade80', headingFont: 'pixel', bodyFont: 'grotesk', pattern: 'scanlines',
  },
  kroeg: {
    label: 'Bruin café', bg: '#1a120b', surface: '#2a1d12', text: '#f6ebd9',
    primary: '#f59e0b', accent: '#ef6c3a', headingFont: 'bebas', bodyFont: 'inter', pattern: 'none',
  },
  clean: {
    label: 'Licht & strak', bg: '#f3f4f8', surface: '#ffffff', text: '#141826',
    primary: '#4f46e5', accent: '#0ea5e9', headingFont: 'grotesk', bodyFont: 'inter', pattern: 'none',
  },
  winter: {
    label: 'Winteravond', bg: '#0c1a17', surface: '#132a25', text: '#eef6f2',
    primary: '#ef4444', accent: '#34d399', headingFont: 'bebas', bodyFont: 'inter', pattern: 'dots',
  },
  synth: {
    label: 'Synthwave', bg: '#140726', surface: '#22103d', text: '#fbeaff',
    primary: '#ff4fd8', accent: '#ffb547', headingFont: 'orbitron', bodyFont: 'grotesk', pattern: 'grid',
  },
  // Game-thema's: kleuren en sfeer in de stijl van bekende games (geen officiële logo's of lettertypes)
  slagveld: {
    label: 'Slagveld', hint: 'Battlefield-stijl', group: 'games', bg: '#0b0f14', surface: '#151b23', text: '#e9edf2',
    primary: '#ff6a13', accent: '#3fa9f5', headingFont: 'teko', bodyFont: 'inter', pattern: 'hex',
  },
  vicecity: {
    label: 'Neon kust', hint: 'GTA-stijl', group: 'games', bg: '#1a0b2e', surface: '#2a1245', text: '#fff3f8',
    primary: '#ff4fa3', accent: '#36e0d0', headingFont: 'bungee', bodyFont: 'grotesk', pattern: 'sunset',
  },
  specops: {
    label: 'Special ops', hint: 'Call of Duty-stijl', group: 'games', bg: '#0c0e0b', surface: '#191c16', text: '#eef0e6',
    primary: '#a3d63c', accent: '#d9b44a', headingFont: 'stencil', bodyFont: 'inter', pattern: 'camo',
  },
  broederschap: {
    label: 'Broederschap', hint: 'Assassin\'s Creed-stijl', group: 'games', bg: '#121110', surface: '#1f1d1a', text: '#f2ede4',
    primary: '#c8102e', accent: '#d9c7a3', headingFont: 'cinzel', bodyFont: 'inter', pattern: 'parchment',
  },
  legende: {
    label: 'Heldenlegende', hint: 'Zelda-stijl', group: 'games', bg: '#0d1f18', surface: '#173127', text: '#f5f0d8',
    primary: '#e0b93f', accent: '#4fb286', headingFont: 'cinzel', bodyFont: 'inter', pattern: 'triangles',
  },
  blokken: {
    label: 'Blokkenwereld', hint: 'Minecraft-stijl', group: 'games', bg: '#18240f', surface: '#26361a', text: '#f2f7ea',
    primary: '#6cbf3f', accent: '#a0703c', headingFont: 'pixel', bodyFont: 'grotesk', pattern: 'blocks',
  },
  spartaan: {
    label: 'Ruimtesoldaat', hint: 'Halo-stijl', group: 'games', bg: '#09141a', surface: '#12232c', text: '#e6f3f5',
    primary: '#f2b134', accent: '#7fc241', headingFont: 'orbitron', bodyFont: 'inter', pattern: 'hex',
  },
  royale: {
    label: 'Battle royale', hint: 'Fortnite-stijl', group: 'games', bg: '#130e40', surface: '#211a66', text: '#ffffff',
    primary: '#ffd43b', accent: '#2fb5f5', headingFont: 'bungee', bodyFont: 'grotesk', pattern: 'stripes',
  },
  bomsite: {
    label: 'Bomsite', hint: 'Counter-Strike-stijl', group: 'games', bg: '#14161a', surface: '#1f232a', text: '#eceae4',
    primary: '#f0a830', accent: '#5b8bd0', headingFont: 'teko', bodyFont: 'inter', pattern: 'stripes',
  },
  rally: {
    label: 'Racecircuit', hint: 'racegames', group: 'games', bg: '#0e0e10', surface: '#1b1b20', text: '#f5f5f5',
    primary: '#e10600', accent: '#f5f5f5', headingFont: 'teko', bodyFont: 'inter', pattern: 'checker',
  },
};

export function resolveTheme(theme = {}) {
  const base = PRESETS[theme.preset] || PRESETS['1quiz'];
  return { ...base, ...Object.fromEntries(Object.entries(theme).filter(([, v]) => v !== '' && v != null)) };
}

function hexToRgb(hex) {
  const h = String(hex || '').replace('#', '');
  const n = parseInt(h.length === 3 ? h.split('').map((c) => c + c).join('') : h, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
function luminance(hex) {
  const [r, g, b] = hexToRgb(hex).map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
const onColor = (hex) => (luminance(hex) > 0.45 ? '#0b0f1a' : '#ffffff');
const mix = (a, b, t) => {
  const A = hexToRgb(a), B = hexToRgb(b);
  return '#' + A.map((v, i) => Math.round(v + (B[i] - v) * t).toString(16).padStart(2, '0')).join('');
};

export function themeVars(theme) {
  const t = resolveTheme(theme);
  const dark = luminance(t.bg) < 0.3;
  return {
    '--bg': t.bg,
    '--surface': t.surface,
    '--surface-2': mix(t.surface, t.text, dark ? 0.07 : 0.04),
    '--border': mix(t.surface, t.text, dark ? 0.14 : 0.12),
    '--text': t.text,
    '--muted': mix(t.text, t.bg, 0.4),
    '--primary': t.primary,
    '--on-primary': onColor(t.primary),
    '--accent': t.accent,
    '--on-accent': onColor(t.accent),
    '--primary-soft': `rgba(${hexToRgb(t.primary).join(',')}, .16)`,
    '--accent-soft': `rgba(${hexToRgb(t.accent).join(',')}, .16)`,
    '--font-heading': (FONTS[t.headingFont] || FONTS.inter).css,
    '--font-body': (FONTS[t.bodyFont] || FONTS.inter).css,
    '--heading-scale': { pixel: '0.62', bebas: '1.18', barlow: '1.08', teko: '1.3', bungee: '0.82', cinzel: '0.95', stencil: '0.95' }[t.headingFont] || '1',
    '--heading-tracking': { bebas: '0.02em', orbitron: '0.03em', teko: '0.03em', cinzel: '0.04em', stencil: '0.02em' }[t.headingFont] || '-0.01em',
    '--logo-text': dark ? '#ffffff' : '#0B3780',
    '--heading-lh': t.headingFont === 'pixel' ? '1.6' : t.headingFont === 'teko' ? '1' : '1.2',
    '--bg-image': t.backgroundImage ? `url("${t.backgroundImage}")` : 'none',
    colorScheme: dark ? 'dark' : 'light',
  };
}

export function themeClass(theme) {
  const t = resolveTheme(theme);
  return `themed pattern-${t.pattern || 'none'}${t.backgroundImage ? ' has-bg-image' : ''}`;
}

// Vaste kleuren voor de antwoordopties A-F
export const OPTION_COLORS = ['#3b82f6', '#f43f5e', '#f59e0b', '#10b981', '#a855f7', '#06b6d4'];
export const LETTERS = ['A', 'B', 'C', 'D', 'E', 'F'];
