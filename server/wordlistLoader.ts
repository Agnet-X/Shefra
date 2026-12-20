import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import type { WordPackId } from '../shared/gameTypes.ts';
import { normalizeText } from '../shared/clueValidation.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const WORDLISTS_DIR = path.resolve(__dirname, '../wordlists');

const FILE_MAP: Record<Exclude<WordPackId, 'custom'>, string> = {
  ar_general: 'ar_general.json',
  en_general: 'en_general.json',
  egypt_ar: 'egypt_ar.json',
  egypt_en: 'egypt_en.json',
  food_ar: 'food_ar.json',
  food_en: 'food_en.json',
  movies_ar: 'movies_ar.json',
  movies_en: 'movies_en.json',
  football_ar: 'football_ar.json',
  football_en: 'football_en.json',
};

const cache = new Map<string, string[]>();

export function dedupeWords(words: string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of words) {
    const clean = String(raw ?? '').trim().replace(/\s+/g, ' ');
    if (!clean) continue;
    const key = normalizeText(clean);
    if (!seen.has(key)) {
      seen.add(key);
      out.push(clean);
    }
  }
  return out;
}

export function loadWordPack(packId: WordPackId, customWords: string[] = []): string[] {
  if (packId === 'custom') {
    return dedupeWords(customWords);
  }

  const cached = cache.get(packId);
  if (cached) return cached;

  const fileName = FILE_MAP[packId];
  const fullPath = path.join(WORDLISTS_DIR, fileName);
  const raw = fs.readFileSync(fullPath, 'utf-8');
  const parsed = JSON.parse(raw) as string[];
  const clean = dedupeWords(parsed);
  cache.set(packId, clean);
  return clean;
}

export function getWordPackCounts(): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const id of Object.keys(FILE_MAP) as Array<Exclude<WordPackId, 'custom'>>) {
    counts[id] = loadWordPack(id).length;
  }
  return counts;
}
