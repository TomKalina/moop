import { createContext, useContext } from 'react';
import { Platform, StyleSheet } from 'react-native';

import type { DesignStyle } from './design';
import { palette, type Palette } from './palette';

const condensed = Platform.select({ android: 'sans-serif-condensed', ios: 'AvenirNextCondensed-Bold', web: '"Barlow Condensed", "Arial Narrow", sans-serif' });
const serif = Platform.select({ android: 'serif', ios: 'Georgia', web: 'Newsreader, Georgia, serif' });
const sans = Platform.select({ android: 'sans-serif', ios: 'System', web: 'Geist, system-ui, sans-serif' });
const rounded = Platform.select({ android: 'sans-serif', ios: 'Avenir Next', web: '"DM Sans", system-ui, sans-serif' });

const styles = (c: Palette, design: DesignStyle) => {
  const performance = design === 'performance';
  const wellness = design === 'wellness';
  const round = performance ? 10 : wellness ? 30 : 16;
  const padding = performance ? 12 : wellness ? 20 : 16;
  const display = { fontFamily: performance ? condensed : wellness ? serif : sans };
  const number = { fontFamily: performance ? condensed : wellness ? rounded : sans };
  const body = { fontFamily: wellness ? rounded : sans };
  return StyleSheet.create({
    display,
    number,
    body,
    question: { alignSelf: 'flex-end', maxWidth: '82%', backgroundColor: c.primary, borderRadius: round, paddingHorizontal: 18, paddingVertical: 15 },
    answer: { alignSelf: 'flex-start', maxWidth: '92%', backgroundColor: c.card, borderColor: c.line, borderWidth: 1, borderRadius: round, paddingHorizontal: 18, paddingVertical: 16 },
    screen: { flex: 1, backgroundColor: c.bg },
    // the bottom padding keeps the last card clear of the floating menu
    content: { padding: 16, paddingBottom: 120, maxWidth: 720, width: '100%', alignSelf: 'center' },
    card: { backgroundColor: c.card, borderColor: c.line, borderWidth: c.dark ? 1 : 0, borderRadius: round, padding, marginVertical: 7 },
    row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
    between: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
    h1: { ...display, color: c.text, fontSize: performance ? 36 : 32, textTransform: performance ? 'uppercase' : 'none', fontWeight: wellness ? '500' : '700', letterSpacing: -0.5 },
    h2: { ...display, color: c.text, fontSize: performance ? 22 : wellness ? 21 : 18, fontWeight: wellness ? '500' : '700', marginBottom: 6 },
    text: { ...body, color: c.text, fontSize: 15 },
    dim: { ...body, color: c.dim, fontSize: 13 },
    kicker: { fontFamily: performance ? Platform.select({ ios: 'Menlo', default: 'monospace' }) : body.fontFamily, color: c.dim, fontSize: 11, fontWeight: '600', letterSpacing: 1.2, textTransform: 'uppercase' },
    // a card's title and the heading of a group of rows: plain grey, the colour is left to the data
    title: { ...body, color: c.dim, fontSize: 14, fontWeight: '600' },
    section: { ...display, color: c.text, fontSize: design === 'minimal' ? 19 : 23, fontWeight: '600', marginTop: 18, marginBottom: 4, marginLeft: 4 },
    big: { ...number, color: c.text, fontSize: performance ? 36 : 30, fontWeight: performance ? '700' : '600', letterSpacing: -0.5, fontVariant: ['tabular-nums'] },
    unit: { ...body, color: c.dim, fontSize: 13, fontWeight: '400', letterSpacing: 0 },
    stat: { flex: 1, backgroundColor: c.card, borderColor: c.line, borderWidth: 1, borderRadius: round - 4, padding: 12, gap: 4, justifyContent: 'space-between', minWidth: 96 },
    statValue: { ...number, color: c.text, fontSize: 18, fontWeight: '600', fontVariant: ['tabular-nums'] },
    btn: { minHeight: 48, paddingVertical: 8, paddingHorizontal: 16, borderRadius: round, borderWidth: 1, borderColor: c.line, backgroundColor: c.card2, alignItems: 'center', justifyContent: 'center' },
    btnPrimary: { backgroundColor: c.primary, borderColor: c.primary },
    btnText: { ...body, color: c.text, flexShrink: 1, textAlign: 'center', fontWeight: '600', fontSize: 15 },
    btnTextPrimary: { color: c.onPrimary },
    list: { backgroundColor: c.card, borderColor: c.line, borderWidth: c.dark ? 1 : 0, borderRadius: round, overflow: 'hidden', marginVertical: 7 },
    item: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 14, paddingHorizontal: 16, minHeight: 56, borderTopWidth: 1, borderTopColor: c.line },
    input: { ...body, minHeight: 46, borderRadius: Math.min(round, 18), borderWidth: 1, borderColor: c.line, backgroundColor: c.card2, color: c.text, paddingHorizontal: 12, fontSize: 16 },
    banner: { borderRadius: round, borderWidth: 1, padding: 12, marginVertical: 7 },
  });
};

export function makeTheme(design: DesignStyle, dark: boolean) {
  const C = palette(design, dark);
  return { design, C, S: styles(C, design) };
}

const ThemeContext = createContext(makeTheme('minimal', false));
export const ThemeProvider = ThemeContext.Provider;
export const useTheme = () => useContext(ThemeContext);
