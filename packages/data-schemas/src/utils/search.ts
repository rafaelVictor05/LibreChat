import { escapeRegExp } from './string';

/** Name of the Atlas Search index expected on `messages` and `conversations` */
export const ATLAS_SEARCH_INDEX = process.env.ATLAS_SEARCH_INDEX || 'librechat_search';

const ACCENT_CLASSES: Record<string, string> = {
  a: 'aáàâãäå',
  e: 'eéèêë',
  i: 'iíìîï',
  o: 'oóòôõö',
  u: 'uúùûü',
  c: 'cç',
  n: 'nñ',
};

/** Strips diacritics, e.g. `função` -> `funcao` */
export function stripAccents(str: string): string {
  return str.normalize('NFD').replace(/[̀-ͯ]/g, '');
}

/**
 * Builds a case- and accent-insensitive literal regex, so `funcao` matches `Função`.
 */
export function accentInsensitiveRegex(term: string): RegExp {
  const pattern = Array.from(stripAccents(term.trim()).toLowerCase())
    .map((char) => (ACCENT_CLASSES[char] ? `[${ACCENT_CLASSES[char]}]` : escapeRegExp(char)))
    .join('');
  return new RegExp(pattern, 'i');
}

/** Builds an Atlas Search `$search` stage scoped to a single user */
export function buildAtlasSearchStage(query: string, paths: string[], user: string) {
  return {
    $search: {
      index: ATLAS_SEARCH_INDEX,
      compound: {
        filter: [{ equals: { path: 'user', value: user } }],
        should: [
          { phrase: { query, path: paths, score: { boost: { value: 3 } } } },
          { text: { query, path: paths, fuzzy: { maxEdits: 1, prefixLength: 2 } } },
        ],
        minimumShouldMatch: 1,
      },
    },
  };
}
