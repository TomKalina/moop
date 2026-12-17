export const DESIGNS = ['minimal', 'performance', 'wellness'] as const;
export const MODES = ['system', 'light', 'dark'] as const;
export type DesignStyle = typeof DESIGNS[number];
export type ColorMode = typeof MODES[number];
export type AppearanceChoice = { design: DesignStyle; mode: ColorMode };

export function readAppearance(raw: string | null): AppearanceChoice {
  if (raw === 'neon') return { design: 'performance', mode: 'dark' };
  const [style, value] = (raw ?? '').split(':');
  const design = DESIGNS.find((d) => d === style) ?? 'minimal';
  const mode = MODES.find((m) => m === (value ?? style)) ?? 'system';
  return { design, mode };
}

export function isDark(mode: ColorMode, system: string | null | undefined) {
  return mode === 'system' ? system === 'dark' : mode === 'dark';
}
