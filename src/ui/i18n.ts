// Texts: English is the key; Czech and Hindi are looked up when the device speaks them. A missing text falls back to English.
import { cs } from './cs.ts';
import { hi } from './hi.ts';

type Lang = 'en' | 'cs' | 'hi';
const DICTS: Record<Exclude<Lang, 'en'>, Record<string, string>> = { cs, hi };

const lang: Lang = (() => {
  try {
    // the browser's language list first (Intl follows the browser's own UI language there), the device's locale on the phone
    const nav = typeof navigator !== 'undefined' ? (navigator.languages?.[0] ?? navigator.language) : undefined;
    const locale = (nav || Intl.DateTimeFormat().resolvedOptions().locale || 'en').toLowerCase();
    return locale.startsWith('cs') ? 'cs' : locale.startsWith('hi') ? 'hi' : 'en';
  } catch {
    return 'en';
  }
})();
/** Numbers and dates: Czech, Indian Hindi (Latin digits, as Indian apps show them), else British English. */
export const LOCALE = lang === 'cs' ? 'cs-CZ' : lang === 'hi' ? 'hi-IN-u-nu-latn' : 'en-GB';

/** `t('Steps')`, `t('{n} of {goal}', { n, goal })`. */
export function t(key: string, vars?: Record<string, string | number>): string {
  let text = lang === 'en' ? key : DICTS[lang][key] ?? key;
  if (vars) for (const [k, v] of Object.entries(vars)) text = text.split(`{${k}}`).join(String(v));
  return text;
}
