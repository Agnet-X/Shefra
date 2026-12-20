import arGeneral from '../../wordlists/ar_general.json';
import enGeneral from '../../wordlists/en_general.json';
import egyptAr from '../../wordlists/egypt_ar.json';
import egyptEn from '../../wordlists/egypt_en.json';
import foodAr from '../../wordlists/food_ar.json';
import foodEn from '../../wordlists/food_en.json';
import moviesAr from '../../wordlists/movies_ar.json';
import moviesEn from '../../wordlists/movies_en.json';
import footballAr from '../../wordlists/football_ar.json';
import footballEn from '../../wordlists/football_en.json';
import type { WordPackId } from '../../shared/gameTypes.ts';
import { normalizeText } from '../../shared/clueValidation.ts';

function dedupeWords(words: string[]): string[] {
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

const PACKS: Record<Exclude<WordPackId, 'custom'>, string[]> = {
  ar_general: dedupeWords(arGeneral),
  en_general: dedupeWords(enGeneral),
  egypt_ar: dedupeWords(egyptAr),
  egypt_en: dedupeWords(egyptEn),
  food_ar: dedupeWords(foodAr),
  food_en: dedupeWords(foodEn),
  movies_ar: dedupeWords(moviesAr),
  movies_en: dedupeWords(moviesEn),
  football_ar: dedupeWords(footballAr),
  football_en: dedupeWords(footballEn),
};

export function getClientWordPack(packId: WordPackId, customWords: string[] = []): string[] {
  if (packId === 'custom') return dedupeWords(customWords);
  return PACKS[packId];
}

export function getClientWordPackCounts(): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const [id, list] of Object.entries(PACKS)) {
    counts[id] = list.length;
  }
  return counts;
}
