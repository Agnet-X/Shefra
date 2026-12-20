import { BookOpen, Copy, Check, LogOut, Moon, Sun, Volume2, VolumeX } from 'lucide-react';
import { useState } from 'react';
import type { Language } from '../../shared/gameTypes.ts';
import { TRANSLATIONS } from '../lib/i18n.ts';

interface TopBarProps {
  lang: Language;
  theme: 'light' | 'dark';
  muted: boolean;
  roomCode: string | null;
  onToggleLang: () => void;
  onToggleTheme: () => void;
  onToggleMute: () => void;
  onOpenRules: () => void;
  onLeaveRoom?: () => void;
}

export function TopBar({
  lang,
  theme,
  muted,
  roomCode,
  onToggleLang,
  onToggleTheme,
  onToggleMute,
  onOpenRules,
  onLeaveRoom,
}: TopBarProps) {
  const t = TRANSLATIONS[lang];
  const [copied, setCopied] = useState(false);

  const handleCopyCode = async () => {
    if (!roomCode) return;
    try {
      await navigator.clipboard.writeText(roomCode);
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch {
      // ignore
    }
  };

  return (
    <header className="sticky top-0 z-30 border-b border-slate-200/80 dark:border-slate-800/80 bg-[#F3F1EC]/90 dark:bg-[#0B1120]/90 backdrop-blur-md">
      <div className="max-w-7xl mx-auto px-2.5 sm:px-6 h-14 flex items-center justify-between gap-2 sm:gap-4">
        {/* Brand Zone */}
        <div className="flex items-center gap-1.5 sm:gap-3 min-w-0 shrink-0">
          <span className="font-display text-lg sm:text-xl font-extrabold tracking-tight text-slate-900 dark:text-white whitespace-nowrap shrink-0">
            {t.brand}
          </span>
          {roomCode && (
            <>
              <span className="hidden sm:inline text-slate-300 dark:text-slate-700 select-none" aria-hidden="true">
                /
              </span>
              <button
                type="button"
                onClick={handleCopyCode}
                className="inline-flex items-center gap-1 font-code text-xs sm:text-sm font-semibold tracking-wider sm:tracking-widest text-slate-700 dark:text-slate-200 hover:text-blue-700 dark:hover:text-blue-400 transition-colors cursor-pointer whitespace-nowrap shrink-0"
                title={t.copyCode}
              >
                <span dir="ltr">{roomCode}</span>
                {copied ? <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" /> : <Copy className="w-3 h-3 sm:w-3.5 sm:h-3.5 opacity-60" />}
              </button>
            </>
          )}
        </div>

        {/* Utility Controls Zone */}
        <nav className="flex items-center gap-0.5 sm:gap-2 shrink-0">
          <button
            type="button"
            onClick={onOpenRules}
            className="inline-flex items-center gap-1.5 p-1.5 sm:px-2.5 sm:py-1.5 rounded-lg text-sm font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-800 transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <BookOpen className="w-4 h-4" />
            <span className="hidden sm:inline">{t.rules}</span>
          </button>

          <button
            type="button"
            onClick={onToggleMute}
            aria-label={muted ? t.soundOff : t.soundOn}
            title={muted ? t.soundOff : t.soundOn}
            className="p-1.5 sm:p-2 rounded-lg text-slate-700 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-800 transition-colors cursor-pointer shrink-0"
          >
            {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
          </button>

          <button
            type="button"
            onClick={onToggleTheme}
            aria-label={theme === 'dark' ? t.lightMode : t.darkMode}
            title={theme === 'dark' ? t.lightMode : t.darkMode}
            className="p-1.5 sm:p-2 rounded-lg text-slate-700 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-800 transition-colors cursor-pointer shrink-0"
          >
            {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          </button>

          <button
            type="button"
            onClick={onToggleLang}
            className="px-2 py-1.5 sm:px-2.5 rounded-lg text-xs font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-200/70 dark:hover:bg-slate-800 transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            {t.switchLang}
          </button>

          {roomCode && onLeaveRoom && (
            <button
              type="button"
              onClick={onLeaveRoom}
              className="inline-flex items-center gap-1.5 p-1.5 sm:px-2.5 sm:py-1.5 rounded-lg text-sm font-medium text-rose-700 dark:text-rose-400 hover:bg-rose-500/10 transition-colors cursor-pointer whitespace-nowrap shrink-0"
              title={t.leaveRoom}
            >
              <LogOut className="w-4 h-4" />
              <span className="hidden md:inline">{t.leaveRoom}</span>
            </button>
          )}
        </nav>
      </div>
    </header>
  );
}
