// Colour schemes. "Aurora" (dark): deep dark, glass cards. "Light": white cards on a cool grey. "Neon": pure black for OLED,
// solid cards with a violet edge, vivid series. Each scheme's four series colours (coral, teal, violet, gold) were checked for
// colour-blind readers on its own surface (dataviz validator, 11. 12. 2026); text never wears a series colour.
// `C` and `S` are live objects: `applyTheme` rewrites them and the root layout remounts the app, so screens read them at render.
import { StyleSheet } from 'react-native';

import { materialAvailable, materialColors } from './material';

/** The two "wallpaper" names are Material You on a light or dark screen, as the phone is set. */
export type ThemeName = 'dark' | 'light' | 'neon' | 'wallpaperDark' | 'wallpaperLight';
export type ThemeChoice = 'system' | 'light' | 'dark' | 'neon' | 'wallpaper';
export const THEME_CHOICES: ThemeChoice[] = ['system', 'light', 'dark', 'neon', ...(materialAvailable ? ['wallpaper' as const] : [])];

const DARK = {
  dark: true, bg: '#05070D', bar: '#0A0E16', card: 'rgba(255,255,255,0.055)', card2: 'rgba(255,255,255,0.08)', line: 'rgba(255,255,255,0.11)',
  track: 'rgba(255,255,255,0.07)', well: 'rgba(0,0,0,0.45)', text: '#F4F6FA', dim: '#A9B3C4', faint: '#96A4B9', primary: '#F4F6FA', onPrimary: '#05070D',
  pill: 'rgba(54,194,180,0.15)', pillText: '#82E4D7', glass: 'rgba(14,18,28,0.72)', glassSolid: 'rgba(14,18,28,0.95)',
  coral: '#E8553F', teal: '#0F9DB0', violet: '#8C6CE8', gold: '#B0861C', ok: '#36C2B4', warn: '#E3B04B', danger: '#FF7A8A',
  okBg: 'rgba(54,194,180,0.12)', warnBg: 'rgba(227,176,75,0.12)', dangerBg: 'rgba(255,122,138,0.12)',
  hr: '#E8553F', hrv: '#0F9DB0', spo2: '#3FB6D6', stress: '#B0861C', steps: '#E8553F', kcal: '#E07A4A', temp: '#B0861C', strength: '#36C2B4',
  awake: '#B0861C', light: '#6E7FA8', deep: '#8C6CE8', rem: '#0F9DB0',
  zones: ['#6E7FA8', '#0F9DB0', '#B0861C', '#E07A4A', '#E8553F'],
};
type Palette = typeof DARK;

const PALETTES: Record<'dark' | 'light' | 'neon', Palette> = {
  dark: DARK,
  light: {
    dark: false, bg: '#F2F5F9', bar: '#FFFFFF', card: '#FFFFFF', card2: '#EEF1F6', line: 'rgba(15,23,42,0.11)',
    track: 'rgba(15,23,42,0.08)', well: '#EEF1F6', text: '#14233B', dim: '#52657D', faint: '#57657B', primary: '#087D78', onPrimary: '#FFFFFF',
    pill: '#DCF4F0', pillText: '#086F69', glass: 'rgba(255,255,255,0.74)', glassSolid: 'rgba(255,255,255,0.95)',
    coral: '#D4472F', teal: '#087D78', violet: '#7152D6', gold: '#9A7412', ok: '#0F8F83', warn: '#A86F00', danger: '#C8323F',
    okBg: 'rgba(15,143,131,0.10)', warnBg: 'rgba(168,111,0,0.10)', dangerBg: 'rgba(200,50,63,0.10)',
    hr: '#D4472F', hrv: '#00879C', spo2: '#2B7FB0', stress: '#9A7412', steps: '#D4472F', kcal: '#C2562A', temp: '#9A7412', strength: '#0F8F83',
    awake: '#9A7412', light: '#5B6B94', deep: '#7152D6', rem: '#00879C',
    zones: ['#5B6B94', '#00879C', '#9A7412', '#C2562A', '#D4472F'],
  },
  neon: {
    dark: true, bg: '#000000', bar: '#07070B', card: '#0C0C12', card2: '#15151F', line: 'rgba(132,103,250,0.24)',
    track: 'rgba(132,103,250,0.12)', well: '#050508', text: '#F7F7FB', dim: '#A6A8BC', faint: '#9999B4', primary: '#6946DE', onPrimary: '#FFFFFF',
    pill: 'rgba(132,103,250,0.22)', pillText: '#C9BCFF', glass: 'rgba(14,12,24,0.70)', glassSolid: 'rgba(14,12,24,0.95)',
    coral: '#F2486A', teal: '#05A69B', violet: '#6946DE', gold: '#BD8A1A', ok: '#05A69B', warn: '#E0A526', danger: '#FF5C7A',
    okBg: 'rgba(5,166,155,0.14)', warnBg: 'rgba(224,165,38,0.14)', dangerBg: 'rgba(255,92,122,0.14)',
    hr: '#F2486A', hrv: '#05A69B', spo2: '#2FA4D9', stress: '#BD8A1A', steps: '#F2486A', kcal: '#E0703F', temp: '#BD8A1A', strength: '#05A69B',
    awake: '#BD8A1A', light: '#5E6A99', deep: '#6946DE', rem: '#05A69B',
    zones: ['#5E6A99', '#05A69B', '#BD8A1A', '#E0703F', '#F2486A'],
  },
};

export const C: Palette = { ...DARK };

const styles = (c: Palette, round: number) => StyleSheet.create({
  screen: { flex: 1, backgroundColor: c.bg },
  // the bottom padding keeps the last card clear of the floating menu
  content: { padding: 16, paddingBottom: 120, maxWidth: 720, width: '100%', alignSelf: 'center' },
  card: { backgroundColor: c.card, borderColor: c.line, borderWidth: c.dark ? 1 : 0, borderRadius: round, padding: 16, marginVertical: 7 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  between: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  h1: { color: c.text, fontSize: 30, fontWeight: '700', letterSpacing: -0.5 },
  h2: { color: c.text, fontSize: 17, fontWeight: '700', marginBottom: 6 },
  text: { color: c.text, fontSize: 15 },
  dim: { color: c.dim, fontSize: 13 },
  kicker: { color: c.dim, fontSize: 11, fontWeight: '600', letterSpacing: 1.2, textTransform: 'uppercase' },
  // a card's title and the heading of a group of rows: plain grey, the colour is left to the data
  title: { color: c.dim, fontSize: 14, fontWeight: '600' },
  section: { color: c.text, fontSize: 19, fontWeight: '600', marginTop: 18, marginBottom: 4, marginLeft: 4 },
  big: { color: c.text, fontSize: 30, fontWeight: '600', letterSpacing: -0.5, fontVariant: ['tabular-nums'] },
  unit: { color: c.dim, fontSize: 13, fontWeight: '400', letterSpacing: 0 },
  stat: { flex: 1, backgroundColor: c.card, borderColor: c.line, borderWidth: 1, borderRadius: round - 4, padding: 12, gap: 4, justifyContent: 'space-between', minWidth: 96 },
  statValue: { color: c.text, fontSize: 18, fontWeight: '600', fontVariant: ['tabular-nums'] },
  btn: { minHeight: 48, paddingVertical: 8, paddingHorizontal: 16, borderRadius: 14, borderWidth: 1, borderColor: c.line, backgroundColor: c.card2, alignItems: 'center', justifyContent: 'center' },
  btnPrimary: { backgroundColor: c.primary, borderColor: c.primary },
  btnText: { color: c.text, flexShrink: 1, textAlign: 'center', fontWeight: '600', fontSize: 15 },
  btnTextPrimary: { color: c.onPrimary },
  list: { backgroundColor: c.card, borderColor: c.line, borderWidth: c.dark ? 1 : 0, borderRadius: round, overflow: 'hidden', marginVertical: 7 },
  item: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 14, paddingHorizontal: 16, minHeight: 56, borderTopWidth: 1, borderTopColor: c.line },
  input: { minHeight: 46, borderRadius: 12, borderWidth: 1, borderColor: c.line, backgroundColor: c.card2, color: c.text, paddingHorizontal: 12, fontSize: 16 },
  banner: { borderRadius: 14, borderWidth: 1, padding: 12, marginVertical: 7 },
});

export const S = { ...styles(DARK, 20) };

/** The scheme to show: the user's choice, or the phone's setting for "system" (and for light or dark of "wallpaper"). */
export const resolveTheme = (choice: ThemeChoice, system: string | null | undefined): ThemeName => {
  const light = system === 'light';
  if (choice === 'system') return light ? 'light' : 'dark';
  if (choice === 'wallpaper') return light ? 'wallpaperLight' : 'wallpaperDark';
  return choice;
};

const rgb = (hex: string) => hex.slice(0, 7);
const alpha = (hex: string, a: number) => `rgba(${parseInt(hex.slice(1, 3), 16)},${parseInt(hex.slice(3, 5), 16)},${parseInt(hex.slice(5, 7), 16)},${a})`;

/**
 * Light or dark built on the wallpaper's surfaces and accent. The series colours stay those of light or dark: they were checked
 * for colour-blind readers, and the wallpaper's tones are nearly neutral surfaces, so they still hold.
 */
function wallpaperPalette(dark: boolean): Palette {
  const base = PALETTES[dark ? 'dark' : 'light'];
  const m = materialColors(dark);
  if (!m) return base;
  return {
    ...base,
    bg: rgb(m.surface), bar: rgb(m.surfaceContainer), card: rgb(dark ? m.surfaceContainer : m.surfaceContainerLowest), card2: rgb(m.surfaceContainerHigh),
    line: rgb(m.outlineVariant), track: rgb(m.surfaceContainerHighest), well: rgb(m.surfaceContainerLow),
    text: rgb(m.onSurface), dim: rgb(m.onSurfaceVariant), faint: rgb(m.outline), primary: rgb(m.primary), onPrimary: rgb(m.onPrimary),
    pill: rgb(m.secondaryContainer), pillText: rgb(m.onSecondaryContainer),
    glass: alpha(m.surfaceContainer, 0.78), glassSolid: alpha(m.surfaceContainer, 0.96),
  };
}

/** A small picture of each scheme for the Appearance choice: the page, a card on it and the accent. */
export function themeSwatch(choice: ThemeChoice): { bg: string; card: string; accent: string; split?: string } {
  if (choice === 'system') return { bg: PALETTES.light.bg, split: PALETTES.dark.bg, card: PALETTES.light.card, accent: PALETTES.light.violet };
  const p = choice === 'wallpaper' ? wallpaperPalette(C.dark) : PALETTES[choice];
  return { bg: p.bg, card: p.card2, accent: choice === 'wallpaper' ? p.primary : p.violet };
}

/** Rewrites `C` and `S` in place; the caller remounts what is on screen. */
let applied: ThemeName = 'dark';
export function applyTheme(name: ThemeName) {
  if (name === applied) return;
  applied = name;
  Object.assign(C, name === 'wallpaperDark' || name === 'wallpaperLight' ? wallpaperPalette(name === 'wallpaperDark') : PALETTES[name]);
  Object.assign(S, styles(C, name === 'neon' ? 24 : 20));
}
