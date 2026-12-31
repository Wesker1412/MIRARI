import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createLocalSearchEntry, findArticleSentence, getArticleSentences } from '../src/data/localSearchCorpus.js';

const manifest = JSON.parse(fs.readFileSync(new URL('../src/data/generated/articles-manifest.json', import.meta.url)));
const search = JSON.parse(fs.readFileSync(new URL('../src/data/generated/search-index.json', import.meta.url)));
const evidence = JSON.parse(fs.readFileSync(new URL('../src/data/generated/evidence-index.json', import.meta.url)));
const publicBodies = manifest.filter((article) => article.status === 'published' && article.sections.length !== 0);
assert.deepEqual(publicBodies.map((article) => article.id), search.map((entry) => entry.articleId));
assert.deepEqual(publicBodies.map((article) => article.id), Object.keys(evidence));
let totalSentences = 0;
let totalTokens = 0;
for (const [index, article] of publicBodies.entries()) {
  const generated = search[index];
  const local = createLocalSearchEntry(article);
  const { tokens, ...metadata } = local;
  assert.deepEqual([...tokens], generated.tokens, article.slug + ': token order/content');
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
console.log(`✓ Exact lazy fallback parity: ${publicBodies.length} articles, ${totalTokens} tokens, ${totalSentences} anchored sentences; stable order and publication isolation.`);
