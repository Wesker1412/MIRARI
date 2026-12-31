import type { Article, ArticleDocument, SentenceEvidence } from '../types';

export interface LocalSearchEntry {
  articleId: string;
  title: string;
  status: Article['status'];
  isEditorialCover: boolean;
  isEditorialPick: boolean;
  hasToken(token: string): boolean;
}
export function hasPublishedBody(article: ArticleDocument): boolean;
export function getArticleSentences(article: ArticleDocument): SentenceEvidence[];
export function findArticleSentence(article: ArticleDocument, sentenceId: string): SentenceEvidence | null;
export function createLocalSearchEntry(article: ArticleDocument): LocalSearchEntry;
