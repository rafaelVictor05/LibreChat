import type { FilterQuery, Model, PipelineStage } from 'mongoose';
import logger from '~/config/winston';
import { escapeRegExp } from './string';

/** Name of the Atlas Search index expected on `messages` and `conversations` */
export const ATLAS_SEARCH_INDEX = process.env.ATLAS_SEARCH_INDEX || 'librechat_search';

/** Message fields searched when MeiliSearch is not configured */
export const MESSAGE_SEARCH_PATHS = ['text', 'content.text'];

/** Maximum number of matching messages fetched per search */
export const SEARCH_LIMIT = 300;

const SNIPPET_CONTEXT_BEFORE = 60;
const SNIPPET_MAX_LENGTH = 180;

/** A piece of a search snippet; `hit` marks the matched term */
export interface SnippetSegment {
  text: string;
  hit: boolean;
}

/** The best-matching message of a conversation, with a snippet around the match */
export interface SearchMatch {
  messageId: string;
  snippet: SnippetSegment[];
}

/** Shape of an entry of Atlas Search `searchHighlights` metadata */
export interface AtlasHighlight {
  score: number;
  texts: Array<{ value: string; type: 'hit' | 'text' }>;
}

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
export function buildAtlasSearchStage(
  query: string,
  paths: string[],
  user: string,
  highlight = false,
) {
  return {
    $search: {
      index: ATLAS_SEARCH_INDEX,
      ...(highlight ? { highlight: { path: paths } } : {}),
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

/** Plain text of a message: `text`, or its content parts' text when `text` is empty */
export function getMessageText(message: { text?: string | null; content?: unknown }): string {
  if (message.text) {
    return message.text;
  }
  if (!Array.isArray(message.content)) {
    return '';
  }
  return message.content
    .map((part) => (part as { text?: unknown } | null)?.text)
    .filter((text): text is string => typeof text === 'string')
    .join('\n');
}

/**
 * Collapses whitespace and cuts segments to a short window starting a little before the
 * first hit, adding ellipses where text was cut. Returns `[]` when there is no hit.
 */
export function trimSnippet(segments: SnippetSegment[]): SnippetSegment[] {
  const normalized = segments
    .map((segment) => ({ ...segment, text: segment.text.replace(/\s+/g, ' ') }))
    .filter((segment) => segment.text);
  const firstHit = normalized.findIndex((segment) => segment.hit);
  if (firstHit < 0) {
    return [];
  }

  const before = normalized
    .slice(0, firstHit)
    .map((segment) => segment.text)
    .join('')
    .trimStart();
  const leading =
    before.length > SNIPPET_CONTEXT_BEFORE
      ? `…${before.slice(-SNIPPET_CONTEXT_BEFORE).trimStart()}`
      : before;

  const result: SnippetSegment[] = leading ? [{ text: leading, hit: false }] : [];
  let length = leading.length;
  for (const segment of normalized.slice(firstHit)) {
    const remaining = SNIPPET_MAX_LENGTH - length;
    if (segment.text.length > remaining) {
      const cut = segment.text.slice(0, Math.max(remaining, 0)).trimEnd();
      if (cut) {
        result.push({ text: cut, hit: segment.hit });
      }
      result.push({ text: '…', hit: false });
      return result;
    }
    result.push(segment);
    length += segment.text.length;
  }
  return result;
}

/** Snippet from the highest-scoring Atlas Search highlight that contains a hit */
export function snippetFromHighlights(highlights: AtlasHighlight[]): SnippetSegment[] {
  const best = highlights
    .filter((highlight) => highlight.texts.some((text) => text.type === 'hit'))
    .reduce<AtlasHighlight | null>(
      (top, highlight) => (!top || highlight.score > top.score ? highlight : top),
      null,
    );
  if (!best) {
    return [];
  }
  return trimSnippet(best.texts.map((text) => ({ text: text.value, hit: text.type === 'hit' })));
}

/** Snippet around the first match of `regex` in `text` */
export function snippetFromText(text: string, regex: RegExp): SnippetSegment[] {
  const match = regex.exec(text);
  if (!match) {
    return [];
  }
  const end = match.index + match[0].length;
  return trimSnippet([
    { text: text.slice(0, match.index), hit: false },
    { text: match[0], hit: true },
    { text: text.slice(end), hit: false },
  ]);
}

/** Letters and digits (including Latin accented letters) that delimit whole words */
const WORD_CHARS = '0-9A-Za-zÀ-ÖØ-öø-ÿ';

/** A search query split into quoted phrases (matched exactly) and the remaining free text */
export interface ParsedSearchQuery {
  phrases: string[];
  text: string;
}

/** Splits `"exact phrase" other words` into its quoted phrases and free text */
export function parseSearchQuery(query: string): ParsedSearchQuery {
  const phrases: string[] = [];
  const text = query
    .replace(/"([^"]*)"/g, (_match, phrase: string) => {
      const trimmed = phrase.trim();
      if (trimmed) {
        phrases.push(trimmed);
      }
      return ' ';
    })
    .replace(/"/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return { phrases, text };
}

/**
 * Whole-word regex for a quoted phrase: no stemming or typo tolerance, still case- and
 * accent-insensitive, and any whitespace between its words.
 */
export function exactPhraseRegex(phrase: string): RegExp {
  const words = accentInsensitiveRegex(phrase.replace(/\s+/g, ' ')).source.replace(
    / /g,
    String.raw`\s+`,
  );
  return new RegExp(`(?<![${WORD_CHARS}])${words}(?![${WORD_CHARS}])`, 'i');
}

const matchAnyPath = (paths: string[], regex: RegExp) => ({
  $or: paths.map((path) => ({ [path]: regex })),
});

interface SearchDocumentsOptions {
  limit: number;
  /** Include Atlas Search `highlights` in each result */
  highlight?: boolean;
  /** Fields to return; full documents when omitted */
  fields?: string[];
}

export interface SearchDocumentsResult<T> {
  docs: T[];
  /** Regex locating the match in a document's text, for snippets */
  snippetRegex: RegExp | null;
}

/**
 * Searches a user's documents without MeiliSearch. Quoted phrases must match exactly (whole
 * words); the remaining text goes through Atlas Search (ranked, stemmed, typo-tolerant).
 * Atlas returns no results (not an error) for a missing index, so an empty result or an
 * error falls back to literal, accent-insensitive regex matching.
 */
export async function searchDocuments<D, T = D>(
  model: Model<D>,
  user: string,
  query: string,
  paths: string[],
  { limit, highlight = false, fields }: SearchDocumentsOptions,
): Promise<SearchDocumentsResult<T>> {
  const { phrases, text } = parseSearchQuery(query);
  if (!phrases.length && !text) {
    return { docs: [], snippetRegex: null };
  }

  const phraseFilters = phrases.map((phrase) => matchAnyPath(paths, exactPhraseRegex(phrase)));
  const snippetRegex = phrases.length ? exactPhraseRegex(phrases[0]) : accentInsensitiveRegex(text);

  if (text) {
    try {
      const projection = fields ? Object.fromEntries(fields.map((field) => [field, 1])) : null;
      const pipeline = [
        buildAtlasSearchStage(text, paths, user, highlight),
        ...(phraseFilters.length ? [{ $match: { $and: phraseFilters } }] : []),
        { $limit: limit },
        ...(projection
          ? [
              {
                $project: {
                  _id: 0,
                  ...projection,
                  ...(highlight ? { highlights: { $meta: 'searchHighlights' } } : {}),
                },
              },
            ]
          : []),
      ] as PipelineStage[];
      const docs = await model.aggregate<T>(pipeline);
      if (docs.length) {
        return { docs, snippetRegex };
      }
    } catch (error) {
      logger.warn('[searchDocuments] Atlas Search unavailable, using regex fallback', error);
    }
  }

  const filters = [
    ...phraseFilters,
    ...(text ? [matchAnyPath(paths, accentInsensitiveRegex(text))] : []),
  ];
  const regexQuery: Record<string, unknown> = { user, $and: filters };
  const find = model
    .find(regexQuery as FilterQuery<D>)
    .sort({ createdAt: -1 })
    .limit(limit);
  const docs = await (fields ? find.select(fields.join(' ')) : find).lean<T[]>();
  return { docs, snippetRegex };
}
