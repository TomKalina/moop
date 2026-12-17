import type { DesignStyle } from './design.ts';

export function palette(design: DesignStyle, dark: boolean) {
  const performance = design === 'performance';
  const wellness = design === 'wellness';
  const base = dark ? {
    bg: '#101920', card: '#1A262F', card2: '#233440', text: '#F2F7FC', dim: '#B7C7D3', faint: '#A7B9C9',
    primary: '#73DDCB', onPrimary: '#0A2725', pill: '#173F3C', pillText: '#8EEBDA',
    teal: '#4BCBB9', violet: '#B29AF5', coral: '#FF8377', gold: '#E8B653',
    sleepBg: '#302B49', heartBg: '#40282B', recoveryBg: '#163B37',
  } : {
    bg: '#FFFFFF', card: '#F2F6F8', card2: '#E5EDF2', text: '#142536', dim: '#546778', faint: '#526577',
    primary: '#00796F', onPrimary: '#FFFFFF', pill: '#D8F3ED', pillText: '#00675F',
    teal: '#007A71', violet: '#7052CB', coral: '#C34535', gold: '#956511',
    sleepBg: '#ECE8F9', heartBg: '#FFECE9', recoveryBg: '#DBF3ED',
  };
  const accent = performance ? dark ? {
    bg: '#0F1415', card: '#1D2527', card2: '#293335', text: '#F4F7F1', dim: '#B5C3C4', faint: '#A6B4B5',
    primary: '#C4F75B', onPrimary: '#0F1415', pill: '#30421E', pillText: '#C4F75B',
    teal: '#C4F75B', violet: '#AB9AFF', coral: '#FF795F', recoveryBg: '#25351D',
  } : {
    bg: '#F3F6F3', card: '#FFFFFF', card2: '#E4EBE6', text: '#111A1A', dim: '#425655', faint: '#495E5C',
    primary: '#223712', onPrimary: '#D5FF86', pill: '#CEF871', pillText: '#344F0D',
    teal: '#52780C', violet: '#6748B9', coral: '#BC3924', recoveryBg: '#E5F5CC',
  } : wellness ? dark ? {
    bg: '#101F1B', card: '#1B3029', card2: '#263F37', text: '#EFFAF3', dim: '#C1D8CF', faint: '#A9C6BA',
    primary: '#A5E4C5', onPrimary: '#133B2C', pill: '#2A5347', pillText: '#A5E4C5',
    teal: '#83D8B1', violet: '#D0B5F8', coral: '#FFAAA0',
    sleepBg: '#382E49', heartBg: '#462E2D', recoveryBg: '#1F4537',
  } : {
    bg: '#F6F9F5', card: '#FFFFFF', card2: '#E4EEE9', text: '#183E36', dim: '#49625D', faint: '#48615C',
    primary: '#206D58', onPrimary: '#FFFFFF', pill: '#CEEDDE', pillText: '#175D4B',
    teal: '#206D58', violet: '#705698', coral: '#A74240',
    sleepBg: '#E9E1F7', heartBg: '#FFE4D9', recoveryBg: '#CEEDDE',
  } : {};
  const c = { ...base, ...accent };
  const light = dark ? '#80A6C8' : '#587BA0';
  const rem = performance ? dark ? '#6CD4C4' : '#007E7E' : dark ? '#57C5BB' : '#178579';
  const kcal = dark ? '#FF9C61' : '#B85019';
  const ok = dark ? '#70DAC2' : '#007565';
  const bar = wellness ? dark ? '#25483D' : '#183E36' : c.card;
  return {
    ...c, dark, bar, glass: bar + 'F5', glassSolid: bar, well: dark ? '#0B1014' : c.card2,
    line: dark ? '#FFFFFF22' : '#1425361C', track: dark ? '#FFFFFF21' : '#14253614',
    ok, warn: c.gold, danger: dark ? '#FF99A2' : '#B32B3A',
    okBg: ok + '18', warnBg: c.gold + '18', dangerBg: c.coral + '18',
    hr: c.coral, hrv: rem, spo2: dark ? '#6ECFEB' : '#236990', stress: c.gold,
    steps: c.coral, kcal, temp: c.gold, strength: ok,
    awake: c.gold, light, deep: c.violet, rem,
    zones: [light, rem, c.gold, kcal, c.coral],
  };
}

export type Palette = ReturnType<typeof palette>;
