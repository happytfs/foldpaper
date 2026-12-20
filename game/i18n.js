// Lightweight i18n layer for foldpaper.
// - Text lives in ./locales/*.js; code only references keys via t('key', params).
// - Switching language updates document.documentElement.lang, persists to localStorage,
//   and emits an 'i18n:changed' event on the shared bus so UI can re-render.
// - Missing keys fall back to the default locale (zh-CN), then to the key itself.
import { bus } from '../core/events.js';
import { zhCN } from './locales/zh-CN.js';
import { enUS } from './locales/en-US.js';

const DEFAULT_LOCALE = 'zh-CN';
const STORAGE_KEY = 'foldpaper:locale';

const DICTS = {
  'zh-CN': zhCN,
  'en-US': enUS,
};

let locale = DEFAULT_LOCALE;

// ---- public API -------------------------------------------------------------------------------

/** Translate a key. `params` fills {name} placeholders, e.g. t('quest.say.deliverPartial', {n: 2}). */
export function t(key, params) {
  let s = lookup(locale, key);
  if (s === null) s = lookup(DEFAULT_LOCALE, key);
  if (s === null) return key; // last resort: show the key so a missing translation is obvious
  if (params && typeof s === 'string') {
    s = s.replace(/\{(\w+)\}/g, (m, name) =>
      Object.prototype.hasOwnProperty.call(params, name) ? String(params[name]) : m);
  }
  return s;
}

/** Current locale code ('zh-CN' / 'en-US'). */
export function getLocale() { return locale; }

/** Available locale codes. */
export function availableLocales() { return Object.keys(DICTS); }

/** Switch language. Returns the (possibly unchanged) active locale code. */
export function setLocale(next) {
  if (!DICTS[next]) return locale;
  const changed = next !== locale;
  locale = next;
  try { localStorage.setItem(STORAGE_KEY, locale); } catch (_) { /* storage disabled */ }
  applyLangAttr();
  if (changed) bus.emit('i18n:changed', locale);
  return locale;
}

/** Toggle between the two shipped languages. Handy for a keyboard shortcut. */
export function toggleLocale() {
  return setLocale(locale === 'zh-CN' ? 'en-US' : 'zh-CN');
}

// ---- internals ---------------------------------------------------------------------------------

function lookup(code, key) {
  const dict = DICTS[code];
  if (dict && Object.prototype.hasOwnProperty.call(dict, key)) return dict[key];
  return null;
}

function applyLangAttr() {
  if (typeof document !== 'undefined' && document.documentElement) {
    document.documentElement.lang = locale;
  }
}

// restore saved language on load
try {
  const saved = localStorage.getItem(STORAGE_KEY);
  if (saved && DICTS[saved]) locale = saved;
} catch (_) { /* storage disabled */ }
applyLangAttr();
