import {
  addMessages,
  init,
  locale as localeStore,
  t as translateStore,
  waitLocale
} from 'svelte-i18n';
import { get } from 'svelte/store';
import es from '../locales/es.json';
import en from '../locales/en.json';
import { read, write } from '../utils/storage.js';

export const LOCALES = ['es', 'en'];

addMessages('es', es);
addMessages('en', en);

function savedLocale() {
  const saved = read('locale', 'es');
  return LOCALES.includes(saved) ? saved : 'es';
}

init({ fallbackLocale: 'es', initialLocale: savedLocale() });

const bridge = $state({ locale: get(localeStore) });

localeStore.subscribe((locale) => {
  bridge.locale = locale;
});

export const i18n = bridge;

/**
 * svelte-i18n's `$format` derived always returns the same `formatMessage`
 * function, so its identity never changes. Reading i18n.locale here is what
 * registers the dependency in Svelte's effect system; every template that
 * calls t() then re-renders on a language switch. `formatMessage` itself
 * reads the current locale from svelte-i18n at call time.
 */
export function t(key, values) {
  const locale = i18n.locale;
  if (!locale) return key;

  const translate = get(translateStore);
  return values ? translate(key, { values }) : translate(key);
}

/** Switches language, waits for the dictionary, then persists the choice. */
export async function setLocale(next) {
  if (!LOCALES.includes(next) || next === i18n.locale) return;

  await localeStore.set(next);
  write('locale', next);
}

/** Resolves once the locale dictionaries are ready (used before mounting). */
export function ensureI18nReady() {
  return waitLocale();
}
