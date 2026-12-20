import { GAME_CONFIG } from './gameTypes.ts';

/**
 * Normalize Arabic and Latin text for fair clue comparison:
 * - Remove Arabic tashkeel (diacritics) and tatweel (kashida)
 * - Unify أ / إ / آ / ٱ -> ا
 * - Unify ة -> ه
 * - Unify ى -> ي
 * - Unify ؤ -> و and ئ -> ي (Wait: spec specifically says أ/إ/آ→ا, ة→ه, ى→ي; keep exact rules!)
 * - Lowercase Latin
 * - Strip zero-width joiners/spaces only during comparison
 */
export function normalizeText(input: string): string {
  return input
    .trim()
    // Remove tashkeel (U+064B - U+065F, U+0670, U+06D6 - U+06ED) and tatweel (U+0640)
    .replace(/[\u0640\u064B-\u065F\u0670\u06D6-\u06ED]/g, '')
    // Unify Alef forms أ إ آ ٱ -> ا
    .replace(/[أإآٱ]/g, 'ا')
    // Unify Ta Marbuta ة -> ه
    .replace(/ة/g, 'ه')
    // Unify Alef Maqsura ى -> ي
    .replace(/ى/g, 'ي')
    // Lowercase Latin
    .toLowerCase();
}

/**
 * Split a string into visual grapheme clusters so multi-codepoint emoji
 * (e.g., family emojis, skin tones, flags, variation selectors) count accurately.
 */
export function splitGraphemes(input: string): string[] {
  const SegmenterCtor = (Intl as unknown as {
    Segmenter?: new (
      locale?: string,
      options?: { granularity: 'grapheme' | 'word' | 'sentence' }
    ) => { segment(input: string): Iterable<{ segment: string }> };
  }).Segmenter;

  if (SegmenterCtor) {
    const seg = new SegmenterCtor(undefined, { granularity: 'grapheme' });
    return Array.from(seg.segment(input), (item) => item.segment);
  }
  return Array.from(input);
}

const EMOJI_TEST_REGEX = /\p{Extended_Pictographic}/u;

export function isEmojiGrapheme(grapheme: string): boolean {
  return EMOJI_TEST_REGEX.test(grapheme);
}

export function countEmojis(input: string): number {
  const graphemes = splitGraphemes(input);
  let count = 0;
  for (const g of graphemes) {
    if (isEmojiGrapheme(g)) {
      count += 1;
    }
  }
  return count;
}

export function isEmojiOnlyClue(input: string): boolean {
  const graphemes = splitGraphemes(input.trim()).filter((g) => g.trim().length > 0);
  if (graphemes.length === 0) return false;
  return graphemes.every((g) => isEmojiGrapheme(g));
}

export interface ClueValidationResult {
  valid: boolean;
  errorCode?:
    | 'empty'
    | 'contains_space'
    | 'too_long'
    | 'too_many_emoji'
    | 'invalid_number'
    | 'matches_board_word';
  messageAr?: string;
  messageEn?: string;
  conflictingWord?: string;
}

export function validateClue(
  rawWord: string,
  clueNumber: number,
  unrevealedBoardWords: string[]
): ClueValidationResult {
  if (
    typeof clueNumber !== 'number' ||
    !Number.isInteger(clueNumber) ||
    clueNumber < GAME_CONFIG.CLUE_MIN_NUMBER ||
    clueNumber > GAME_CONFIG.CLUE_MAX_NUMBER
  ) {
    return {
      valid: false,
      errorCode: 'invalid_number',
      messageAr: `الرقم يجب أن يكون بين ${GAME_CONFIG.CLUE_MIN_NUMBER} و ${GAME_CONFIG.CLUE_MAX_NUMBER}`,
      messageEn: `Number must be between ${GAME_CONFIG.CLUE_MIN_NUMBER} and ${GAME_CONFIG.CLUE_MAX_NUMBER}`,
    };
  }

  if (typeof rawWord !== 'string') {
    return {
      valid: false,
      errorCode: 'empty',
      messageAr: 'أدخل كلمة تلميح أولاً',
      messageEn: 'Enter a clue word first',
    };
  }

  const trimmed = rawWord.trim();
  if (!trimmed) {
    return {
      valid: false,
      errorCode: 'empty',
      messageAr: 'أدخل كلمة تلميح أولاً',
      messageEn: 'Enter a clue word first',
    };
  }

  // No spaces allowed inside clue
  if (/\s/.test(trimmed)) {
    return {
      valid: false,
      errorCode: 'contains_space',
      messageAr: 'التلميح يجب أن يكون كلمة واحدة بدون مسافات',
      messageEn: 'Clue must be a single word with no spaces',
    };
  }

  const emojiCount = countEmojis(trimmed);
  if (emojiCount > GAME_CONFIG.MAX_CLUE_EMOJI) {
    return {
      valid: false,
      errorCode: 'too_many_emoji',
      messageAr: `الحد الأقصى للإيموجي في التلميح هو ${GAME_CONFIG.MAX_CLUE_EMOJI}`,
      messageEn: `Maximum ${GAME_CONFIG.MAX_CLUE_EMOJI} emojis allowed per clue`,
    };
  }

  const graphemes = splitGraphemes(trimmed);
  if (graphemes.length > GAME_CONFIG.MAX_CLUE_LENGTH) {
    return {
      valid: false,
      errorCode: 'too_long',
      messageAr: 'التلميح طويل جداً',
      messageEn: 'Clue is too long',
    };
  }

  // Pure emoji clues cannot match text board words via substring normalization
  // unless a board word itself contains that emoji.
  const normClue = normalizeText(trimmed);

  // Strip emojis when checking Arabic/Latin substring conflict if clue is mixed text+emoji
  const textOnlyClue = normalizeText(
    splitGraphemes(trimmed)
      .filter((g) => !isEmojiGrapheme(g))
      .join('')
  );

  for (const boardWord of unrevealedBoardWords) {
    const normBoard = normalizeText(boardWord);
    if (!normBoard) continue;

    // Direct match / contains / contained in (handles pure emoji too if board has emoji)
    if (normClue.length > 0 && (normClue === normBoard || normClue.includes(normBoard) || normBoard.includes(normClue))) {
      return {
        valid: false,
        errorCode: 'matches_board_word',
        conflictingWord: boardWord,
        messageAr: `التلميح ممنوع لأنه يطابق أو يشترك مع كلمة على اللوحة (${boardWord})`,
        messageEn: `Clue cannot equal, contain, or be contained in an unrevealed word (${boardWord})`,
      };
    }

    // If mixed emoji + letters, check the letter portion against board words
    if (textOnlyClue.length > 0 && textOnlyClue !== normClue) {
      if (
        textOnlyClue === normBoard ||
        textOnlyClue.includes(normBoard) ||
        normBoard.includes(textOnlyClue)
      ) {
        return {
          valid: false,
          errorCode: 'matches_board_word',
          conflictingWord: boardWord,
          messageAr: `التلميح ممنوع لأنه يشترك مع كلمة على اللوحة (${boardWord})`,
          messageEn: `Clue cannot match or overlap with an unrevealed word (${boardWord})`,
        };
      }
    }
  }

  return { valid: true };
}

export function sanitizeNickname(raw: string): { valid: boolean; nickname: string; errorAr?: string; errorEn?: string } {
  const trimmed = (raw ?? '').trim().replace(/\s+/g, ' ');
  const len = splitGraphemes(trimmed).length;
  if (len < GAME_CONFIG.MIN_NICKNAME_LEN) {
    return {
      valid: false,
      nickname: trimmed,
      errorAr: `الاسم يجب أن يكون ${GAME_CONFIG.MIN_NICKNAME_LEN} حروف على الأقل`,
      errorEn: `Nickname must be at least ${GAME_CONFIG.MIN_NICKNAME_LEN} characters`,
    };
  }
  if (len > GAME_CONFIG.MAX_NICKNAME_LEN) {
    return {
      valid: false,
      nickname: trimmed,
      errorAr: `الاسم يجب ألا يزيد عن ${GAME_CONFIG.MAX_NICKNAME_LEN} حرفاً`,
      errorEn: `Nickname must be at most ${GAME_CONFIG.MAX_NICKNAME_LEN} characters`,
    };
  }
  return { valid: true, nickname: trimmed };
}

export function parseCustomWords(raw: string): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  const parts = raw.split(/[\n,،;]+/);
  for (const part of parts) {
    const clean = part.trim().replace(/\s+/g, ' ');
    if (!clean) continue;
    const key = normalizeText(clean);
    if (!seen.has(key)) {
      seen.add(key);
      result.push(clean);
    }
  }
  return result;
}
