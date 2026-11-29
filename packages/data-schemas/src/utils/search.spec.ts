import {
  trimSnippet,
  getMessageText,
  snippetFromText,
  parseSearchQuery,
  exactPhraseRegex,
  snippetFromHighlights,
} from './search';

describe('search snippets', () => {
  it('collapses whitespace and returns nothing without a hit', () => {
    expect(trimSnippet([{ text: 'no   match here', hit: false }])).toEqual([]);
    expect(
      trimSnippet([
        { text: 'a\n\nb ', hit: false },
        { text: 'x', hit: true },
      ]),
    ).toEqual([
      { text: 'a b ', hit: false },
      { text: 'x', hit: true },
    ]);
  });

  it('cuts long context with ellipses on both sides', () => {
    const snippet = trimSnippet([
      { text: 'a'.repeat(200) + ' ', hit: false },
      { text: 'term', hit: true },
      { text: ' ' + 'b'.repeat(300), hit: false },
    ]);
    const text = snippet.map((s) => s.text).join('');
    expect(text.startsWith('…')).toBe(true);
    expect(text.endsWith('…')).toBe(true);
    expect(text.length).toBeLessThanOrEqual(182);
    expect(snippet.find((s) => s.hit)?.text).toBe('term');
  });

  it('builds a snippet around a regex match', () => {
    expect(snippetFromText('Uma Função útil', /fun[cç][aã]o/i)).toEqual([
      { text: 'Uma ', hit: false },
      { text: 'Função', hit: true },
      { text: ' útil', hit: false },
    ]);
    expect(snippetFromText('nada', /funcao/i)).toEqual([]);
  });

  it('uses the highest-scoring highlight that contains a hit', () => {
    const snippet = snippetFromHighlights([
      { score: 5, texts: [{ value: 'no hit', type: 'text' }] },
      {
        score: 1,
        texts: [
          { value: 'low ', type: 'text' },
          { value: 'hit', type: 'hit' },
        ],
      },
      {
        score: 2,
        texts: [
          { value: 'best ', type: 'text' },
          { value: 'hit', type: 'hit' },
        ],
      },
    ]);
    expect(snippet).toEqual([
      { text: 'best ', hit: false },
      { text: 'hit', hit: true },
    ]);
  });

  it('reads message text from content parts when text is empty', () => {
    expect(
      getMessageText({ text: '', content: [{ text: 'a' }, { think: 'x' }, { text: 'b' }] }),
    ).toBe('a\nb');
  });
});

describe('quoted (exact) search', () => {
  it('splits quoted phrases from free text', () => {
    expect(parseSearchQuery('"painal"  tsunade "a b" ')).toEqual({
      phrases: ['painal', 'a b'],
      text: 'tsunade',
    });
    expect(parseSearchQuery('sem aspas')).toEqual({ phrases: [], text: 'sem aspas' });
    expect(parseSearchQuery('"" "aberta')).toEqual({ phrases: [], text: 'aberta' });
  });

  it('matches whole words only, ignoring case and accents but not typos', () => {
    const regex = exactPhraseRegex('painal');
    expect(regex.test('some Painal, ok')).toBe(true);
    expect(regex.test('painel')).toBe(false);
    expect(regex.test('painalzinho')).toBe(false);
    expect(exactPhraseRegex('ana').test('banana')).toBe(false);
    expect(exactPhraseRegex('funcao util').test('uma Função\n útil')).toBe(true);
    expect(exactPhraseRegex('é').test('café')).toBe(false);
  });
});
