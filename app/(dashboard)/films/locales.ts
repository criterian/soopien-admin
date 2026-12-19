/** The languages film copy is written in besides Turkish (API lib/film-seo.ts FILM_LOCALES). */
export const FILM_LOCALES = ['en', 'de', 'es', 'fr', 'it', 'pt', 'ru', 'zh', 'ar'] as const;

export const FILM_LOCALE_NAMES: Record<(typeof FILM_LOCALES)[number], string> = {
  en: 'English',
  de: 'German',
  es: 'Spanish',
  fr: 'French',
  it: 'Italian',
  pt: 'Portuguese',
  ru: 'Russian',
  zh: 'Chinese',
  ar: 'Arabic',
};
