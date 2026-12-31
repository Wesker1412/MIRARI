import type { Article, ArticleDocument, SentenceEvidence } from '../types';

export interface LocalSearchEntry {
  articleId: string;
  title: string;
  status: Article['status'];
  isEditorialCover: boolean;
  isEditorialPick: boolean;
  tokens: Set<string>;
}
export function getArticleSentences(article: ArticleDocument): SentenceEvidence[];
export function findArticleSentence(article: ArticleDocument, sentenceId: string): SentenceEvidence | null;
export function createLocalSearchEntry(article: ArticleDocument): LocalSearchEntry;
