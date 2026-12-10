// The look "Aurora": deep dark, glass cards. The four series colours (coral, teal, violet, gold) were checked for colour-blind
// readers on the dark surface; text never wears a series colour.
import { StyleSheet } from 'react-native';

export const C = {
  bg: '#05070D', card: 'rgba(255,255,255,0.055)', card2: 'rgba(255,255,255,0.08)', line: 'rgba(255,255,255,0.11)', text: '#F4F6FA', dim: '#A9B3C4', faint: '#6E7A8E',
  coral: '#E8553F', teal: '#0F9DB0', violet: '#8C6CE8', gold: '#B0861C', ok: '#36C2B4', warn: '#E3B04B', danger: '#FF7A8A',
  hr: '#E8553F', hrv: '#0F9DB0', spo2: '#3FB6D6', stress: '#B0861C', steps: '#E8553F', kcal: '#E07A4A', temp: '#B0861C', strength: '#36C2B4',
  awake: '#B0861C', light: '#6E7FA8', deep: '#8C6CE8', rem: '#0F9DB0',
  zones: ['#6E7FA8', '#0F9DB0', '#B0861C', '#E07A4A', '#E8553F'],
} as const;

export const S = StyleSheet.create({
  screen: { flex: 1, backgroundColor: C.bg },
  content: { padding: 14, paddingBottom: 40, maxWidth: 720, width: '100%', alignSelf: 'center' },
  card: { backgroundColor: C.card, borderColor: C.line, borderWidth: 1, borderRadius: 24, padding: 16, marginVertical: 6 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  between: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  h1: { color: C.text, fontSize: 26, fontWeight: '300' },
  h2: { color: C.text, fontSize: 17, fontWeight: '600', marginBottom: 6 },
  text: { color: C.text, fontSize: 15 },
  dim: { color: C.dim, fontSize: 13 },
  kicker: { color: C.dim, fontSize: 11, letterSpacing: 1.5, textTransform: 'uppercase' },
  big: { color: C.text, fontSize: 30, fontWeight: '300', fontVariant: ['tabular-nums'] },
  unit: { color: C.dim, fontSize: 13 },
  stat: { flex: 1, backgroundColor: C.card, borderColor: C.line, borderWidth: 1, borderRadius: 16, padding: 10, minWidth: 96 },
  statValue: { color: C.text, fontSize: 18, fontWeight: '600', fontVariant: ['tabular-nums'] },
  btn: { minHeight: 46, paddingHorizontal: 16, borderRadius: 14, borderWidth: 1, borderColor: C.line, backgroundColor: C.card2, alignItems: 'center', justifyContent: 'center' },
  btnPrimary: { backgroundColor: C.text, borderColor: C.text },
  btnText: { color: C.text, fontWeight: '600', fontSize: 15 },
  btnTextPrimary: { color: C.bg },
  list: { backgroundColor: C.card, borderColor: C.line, borderWidth: 1, borderRadius: 22, overflow: 'hidden', marginVertical: 6 },
  item: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12, paddingHorizontal: 14, minHeight: 56, borderTopWidth: 1, borderTopColor: C.line },
  input: { minHeight: 46, borderRadius: 12, borderWidth: 1, borderColor: C.line, backgroundColor: C.card2, color: C.text, paddingHorizontal: 12, fontSize: 16 },
  banner: { borderRadius: 14, borderWidth: 1, padding: 12, marginVertical: 6 },
});
