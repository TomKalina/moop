// Texts: English is the key, Czech is looked up when the device speaks Czech. A missing Czech text falls back to English.
import { cs } from './cs.ts';

const lang = (() => {
  try { return (Intl.DateTimeFormat().resolvedOptions().locale || 'en').toLowerCase().startsWith('cs') ? 'cs' : 'en'; } catch { return 'en'; }
})();
export const LOCALE = lang === 'cs' ? 'cs-CZ' : 'en-GB';

/** `t('Steps')`, `t('{n} of {goal}', { n, goal })`. */
export function t(key: string, vars?: Record<string, string | number>): string {
  let text = lang === 'cs' ? cs[key] ?? key : key;
  if (vars) for (const [k, v] of Object.entries(vars)) text = text.split(`{${k}}`).join(String(v));
  return text;
}
