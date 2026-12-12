// Texts: English is the key; the other languages are looked up when the device speaks them. A missing text falls back to English.
import { cs } from './cs.ts';
import { de } from './de.ts';
import { es } from './es.ts';
import { hi } from './hi.ts';
import { pl } from './pl.ts';

type Lang = 'en' | 'cs' | 'hi' | 'de' | 'pl' | 'es';
const DICTS: Record<Exclude<Lang, 'en'>, Record<string, string>> = { cs, hi, de, pl, es };
/** The locale for numbers and dates of each language: Indian Hindi with Latin digits, as Indian apps show them. */
const LOCALES: Record<Lang, string> = { en: 'en-GB', cs: 'cs-CZ', hi: 'hi-IN-u-nu-latn', de: 'de-DE', pl: 'pl-PL', es: 'es-ES' };

const lang: Lang = (() => {
  try {
    // the browser's language list first (Intl follows the browser's own UI language there), the device's locale on the phone
    const nav = typeof navigator !== 'undefined' ? (navigator.languages?.[0] ?? navigator.language) : undefined;
    const locale = (nav || Intl.DateTimeFormat().resolvedOptions().locale || 'en').toLowerCase();
    const code = locale.slice(0, 2);
    return code in DICTS ? (code as Lang) : 'en';
  } catch {
    return 'en';
  }
})();
/** Numbers and dates in the language's own format; British English for English and anything else. */
export const LOCALE = LOCALES[lang];
/** The language the app shows (the AI assistant answers in it). */
export const LANG = lang;

/** `t('Steps')`, `t('{n} of {goal}', { n, goal })`. */
export function t(key: string, vars?: Record<string, string | number>): string {
  let text = lang === 'en' ? key : DICTS[lang][key] ?? key;
  if (vars) for (const [k, v] of Object.entries(vars)) text = text.split(`{${k}}`).join(String(v));
  return text;
}
