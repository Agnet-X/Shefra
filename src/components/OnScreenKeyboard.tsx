import { Delete, Trash2 } from 'lucide-react';
import { useState } from 'react';
import type { Language } from '../../shared/gameTypes.ts';
import { GAME_CONFIG } from '../../shared/gameTypes.ts';
import { countEmojis, splitGraphemes } from '../../shared/clueValidation.ts';
import { TRANSLATIONS } from '../lib/i18n.ts';

interface OnScreenKeyboardProps {
  lang: Language;
  value: string;
  onChange: (next: string) => void;
}

const AR_ROWS = [
  ['ض', 'ص', 'ث', 'ق', 'ف', 'غ', 'ع', 'ه', 'خ', 'ح', 'ج', 'د'],
  ['ش', 'س', 'ي', 'ب', 'ل', 'ا', 'ت', 'ن', 'م', 'ك', 'ط'],
  ['ئ', 'ء', 'ؤ', 'ر', 'لا', 'ى', 'ة', 'و', 'ز', 'ظ', 'ذ'],
];

const EN_ROWS = [
  ['Q', 'W', 'E', 'R', 'T', 'Y', 'U', 'I', 'O', 'P'],
  ['A', 'S', 'D', 'F', 'G', 'H', 'J', 'K', 'L'],
  ['Z', 'X', 'C', 'V', 'B', 'N', 'M'],
];

const DIGIT_KEYS = ['0', '1', '2', '3', '4', '5', '6', '7', '8', '9'];

const EMOJI_KEYS = [
  '🔥', '💧', '🌊', '🌙', '☀️', '⭐', '⚡', '❄️', '🌪️', '🌈',
  '🦁', '🐺', '🦅', '🐍', '🐬', '🐱', '🐶', '🐎', '🐪', '🦋',
  '🍎', '🍕', '🍔', '☕', '🍵', '🍰', '🌶️', '🍞', '🍯', '🍋',
  '⚽', '🏀', '🏆', '🎯', '🎮', '🎬', '🎵', '🎨', '📚', '🎭',
  '👑', '🛡️', '⚔️', '💣', '🪞', '🔑', '🔒', '💎', '💰', '🧭',
  '❤️', '💔', '😂', '😱', '🤔', '😎', '👀', '🧠', '👻', '🚀',
  '✈️', '🚢', '🚗', '🏰', '🏜️', '🏝️', '🏔️', '⏰', '📱', '📷',
  '🇪🇬', '🌍', '🏠', '🌲', '🌵', '🌸', '🎁', '🎉', '💀', '✨',
];

export function OnScreenKeyboard({ lang, value, onChange }: OnScreenKeyboardProps) {
  const t = TRANSLATIONS[lang];
  const [tab, setTab] = useState<'ar' | 'en' | 'digits' | 'emoji'>(lang === 'ar' ? 'ar' : 'en');
  const currentEmojiCount = countEmojis(value);

  const appendChar = (ch: string, isEmoji = false) => {
    if (isEmoji && currentEmojiCount >= GAME_CONFIG.MAX_CLUE_EMOJI) {
      return;
    }
    const next = value + ch;
    if (splitGraphemes(next).length > GAME_CONFIG.MAX_CLUE_LENGTH) return;
    onChange(next);
  };

  const handleBackspace = () => {
    const graphemes = splitGraphemes(value);
    graphemes.pop();
    onChange(graphemes.join(''));
  };

  return (
    <div className="mt-3 p-3 rounded-xl bg-slate-100/90 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 animate-pop">
      <div className="flex items-center justify-between gap-2 mb-2.5 flex-wrap">
        <div className="flex items-center gap-1 p-0.5 rounded-lg bg-slate-200/80 dark:bg-slate-900/70">
          {([
            ['ar', t.kbArabic],
            ['en', t.kbEnglish],
            ['digits', t.kbDigits],
            ['emoji', t.kbEmoji],
          ] as const).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setTab(key)}
              className={`px-2.5 py-1 text-xs font-bold rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                tab === key
                  ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-1.5">
          {tab === 'emoji' && (
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400 tabular-nums me-1">
              {currentEmojiCount}/{GAME_CONFIG.MAX_CLUE_EMOJI}
            </span>
          )}
          <button
            type="button"
            onClick={handleBackspace}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white dark:bg-slate-700 border border-slate-200 dark:border-slate-600 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-600 cursor-pointer"
          >
            <Delete className="w-3.5 h-3.5" />
            <span>{t.kbBackspace}</span>
          </button>
          <button
            type="button"
            onClick={() => onChange('')}
            className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-white dark:bg-slate-700 border border-slate-200 dark:border-slate-600 text-xs font-semibold text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30 cursor-pointer"
            title={t.kbClear}
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {tab === 'ar' && (
        <div className="space-y-1.5" dir="rtl">
          {AR_ROWS.map((row, rIdx) => (
            <div key={rIdx} className="flex flex-wrap justify-center gap-1">
              {row.map((ch) => (
                <button
                  key={ch}
                  type="button"
                  onClick={() => appendChar(ch)}
                  className="min-w-[30px] sm:min-w-[34px] h-9 px-2 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-sm font-bold text-slate-900 dark:text-slate-100 hover:bg-blue-50 dark:hover:bg-slate-700 active:scale-95 transition-transform cursor-pointer"
                >
                  {ch}
                </button>
              ))}
            </div>
          ))}
        </div>
      )}

      {tab === 'en' && (
        <div className="space-y-1.5" dir="ltr">
          {EN_ROWS.map((row, rIdx) => (
            <div key={rIdx} className="flex flex-wrap justify-center gap-1">
              {row.map((ch) => (
                <button
                  key={ch}
                  type="button"
                  onClick={() => appendChar(ch.toLowerCase())}
                  className="min-w-[30px] sm:min-w-[34px] h-9 px-2 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-sm font-bold text-slate-900 dark:text-slate-100 hover:bg-blue-50 dark:hover:bg-slate-700 active:scale-95 transition-transform cursor-pointer"
                >
                  {ch}
                </button>
              ))}
            </div>
          ))}
        </div>
      )}

      {tab === 'digits' && (
        <div className="flex flex-wrap justify-center gap-1.5" dir="ltr">
          {DIGIT_KEYS.map((ch) => (
            <button
              key={ch}
              type="button"
              onClick={() => appendChar(ch)}
              className="w-10 h-10 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 font-code text-base font-bold text-slate-900 dark:text-slate-100 hover:bg-blue-50 dark:hover:bg-slate-700 active:scale-95 transition-transform cursor-pointer"
            >
              {ch}
            </button>
          ))}
        </div>
      )}

      {tab === 'emoji' && (
        <div>
          <div className="grid grid-cols-8 sm:grid-cols-10 gap-1 max-h-40 overflow-y-auto shefra-scroll p-0.5">
            {EMOJI_KEYS.map((em) => {
              const disabled = currentEmojiCount >= GAME_CONFIG.MAX_CLUE_EMOJI;
              return (
                <button
                  key={em}
                  type="button"
                  disabled={disabled}
                  onClick={() => appendChar(em, true)}
                  className="h-9 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-lg hover:scale-110 disabled:opacity-40 disabled:hover:scale-100 transition-transform cursor-pointer flex items-center justify-center"
                >
                  {em}
                </button>
              );
            })}
          </div>
          {currentEmojiCount >= GAME_CONFIG.MAX_CLUE_EMOJI && (
            <p className="mt-2 text-xs text-amber-700 dark:text-amber-400 font-medium text-center">
              {t.emojiLimitNote}
            </p>
          )}
        </div>
      )}
    </div>
  );
}
