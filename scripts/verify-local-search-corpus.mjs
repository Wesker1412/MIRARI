import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createLocalSearchEntry, findArticleSentence, getArticleSentences, hasPublishedBody } from '../src/data/localSearchCorpus.js';

const manifest = JSON.parse(fs.readFileSync(new URL('../src/data/generated/articles-manifest.json', import.meta.url)));
const search = JSON.parse(fs.readFileSync(new URL('../src/data/generated/search-index.json', import.meta.url)));
const evidence = JSON.parse(fs.readFileSync(new URL('../src/data/generated/evidence-index.json', import.meta.url)));
const publicBodies = manifest.filter(hasPublishedBody);
const fixture = publicBodies[0];
assert.equal(hasPublishedBody({ ...fixture, status: 'draft' }), false);
assert.equal(hasPublishedBody({ ...fixture, status: 'published', publishedDate: '2999-12-31', sections: [] }), false);
assert.equal(hasPublishedBody({ ...fixture, status: 'published', publishedDate: '2000-01-01', sections: [] }), false);
assert.deepEqual(publicBodies.map((article) => article.id), search.map((entry) => entry.articleId));
assert.deepEqual(publicBodies.map((article) => article.id), Object.keys(evidence));
let totalSentences = 0;
let totalTokens = 0;
let negatives = 0;
const globalTokens = search.flatMap((entry) => entry.tokens);
for (const [index, article] of publicBodies.entries()) {
  const generated = search[index];
  const local = createLocalSearchEntry(article);
  const { hasToken, ...metadata } = local;
  const expectedTokens = new Set(generated.tokens);
  for (const token of expectedTokens) {
    assert.equal(hasToken(token), true, article.slug + ': missing token ' + token);
  }
  // Probe tokens from other articles (including both positive and negative
  // cases) and boundary examples that the original tokenizer does not emit.
  const candidates = [
    ...Array.from({ length: 256 }, (_, i) => globalTokens[(index * 1097 + i * 2371) % globalTokens.length]),
    '的', '我們', '.', 'a', 'A', 'RL', '不存在的關鍵字', '雙擺運動', 'xYz_123', 'x.y', '量子', '1.0', 'a-b', '科學 文章',
  ];
  for (const token of candidates) {
    assert.equal(hasToken(token), expectedTokens.has(token), article.slug + ': token membership ' + token);
    negatives += Number(!expectedTokens.has(token));
  }
  assert.deepEqual(metadata, Object.fromEntries(Object.keys(metadata).map((key) => [key, generated[key]])));
  const original = evidence[article.id];
  assert.deepEqual(getArticleSentences(article), original, article.slug + ': exact evidence');
  for (const sentence of original) {
    assert.deepEqual(findArticleSentence(article, sentence.sentenceId), sentence,
      article.slug + ': sentence anchor ' + sentence.sentenceId);
  }
  assert.equal(findArticleSentence(article, 'does-not-exist'), null);
  totalSentences += original.length;
  totalTokens += generated.tokens.length;
}
const publicIds = new Set(publicBodies.map((article) => article.id));
for (const article of manifest) {
  if (!publicIds.has(article.id)) {
    assert.deepEqual(article.sections, [], article.slug + ': unpublished body isolation');
  }
}
console.log(`✓ Exact lazy fallback parity: ${publicBodies.length} articles, ${totalTokens} positive tokens, ${negatives} negative token probes, ${totalSentences} anchored sentences; stable order and publication isolation.`);
