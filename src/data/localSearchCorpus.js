import { tokenizeCJK } from '../../scripts/lib/cjkTokenizer.js';

// The public manifest already carries the exact same sentence records as the
// evidence index. Keep a single copy in the browser; future/unpublished bodies
// are removed from the manifest by the publication gate at build time.
export function hasPublishedBody(article) {
  return article.status === 'published' && article.sections.length > 0;
}

export function getArticleSentences(article) {
  return article.sections.flatMap((section) => section.sentences);
}

export function findArticleSentence(article, sentenceId) {
  for (const section of article.sections) {
    const sentence = section.sentences.find((entry) => entry.sentenceId === sentenceId);
    if (sentence) return sentence;
  }
  return null;
}

// Matches the builder's search-index tokenization and metadata exactly.
// Only used after the server search fails; no additional network request is
// needed, including when the reader loses connectivity after opening a page.
export function createLocalSearchEntry(document) {
  const combinedSearchText = [
    document.title,
    document.subtitle,
    document.summary,
    document.leadParagraph,
    ...(document.tags || []),
    ...getArticleSentences(document).map((sentence) => sentence.exactQuote),
  ].join(' ').toLowerCase().replace(/[\r\n\t]+/g, ' ');
  // Source tokens are either full ASCII runs or contiguous CJK 1/2/3-grams.
  // Testing membership directly avoids expanding ~600k token strings on the
  // first fallback query. The question's original token list and scoring stay
  // unchanged; tokenizeCJK still decides source-token eligibility.
  const asciiTokens = new Set(combinedSearchText.match(/[a-z0-9_.]+/g) || []);
  return {
    articleId: document.id,
    title: document.title,
    status: document.status,
    isEditorialCover: !!document.isEditorialCover,
    isEditorialPick: !!document.isEditorialPick,
    hasToken(token) {
      if (!tokenizeCJK(token).includes(token)) return false;
      return /^[a-z0-9_.]+$/.test(token)
        ? asciiTokens.has(token)
        : combinedSearchText.includes(token);
    },
  };
}
