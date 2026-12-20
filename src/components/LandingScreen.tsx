import { ArrowLeft, ArrowRight, KeyRound, LogIn, LogOut, Monitor, Plus, Smartphone, Users } from 'lucide-react';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import type { User } from 'firebase/auth';
import type { Language } from '../../shared/gameTypes.ts';
import { sanitizeNickname } from '../../shared/clueValidation.ts';
import { TRANSLATIONS } from '../lib/i18n.ts';
import { DEFAULT_APK_URL, DEFAULT_EXE_URL } from '../lib/updateChecker.ts';

interface LandingScreenProps {
  lang: Language;
  user: User | null;
  authReady: boolean;
  initialRoomCode: string;
  initialNickname: string;
  busy: boolean;
  onSignIn: () => void;
  onSignOut: () => void;
  onCreateRoom: (nickname: string) => void;
  onJoinRoom: (code: string, nickname: string) => void;
  onError: (msg: string) => void;
}

export function LandingScreen({
  lang,
  user,
  authReady,
  initialRoomCode,
  initialNickname,
  busy,
  onSignIn,
  onSignOut,
  onCreateRoom,
  onJoinRoom,
  onError,
}: LandingScreenProps) {
  const t = TRANSLATIONS[lang];
  const isAr = lang === 'ar';
  const [mode, setMode] = useState<'choice' | 'create' | 'join'>(initialRoomCode ? 'join' : 'choice');
  const [nickname, setNickname] = useState(initialNickname);
  const [roomCode, setRoomCode] = useState(initialRoomCode);
  const hasPrefilledRef = useRef(Boolean(initialNickname));

  useEffect(() => {
    if (!hasPrefilledRef.current && user?.displayName) {
      hasPrefilledRef.current = true;
      const cleaned = user.displayName.trim().slice(0, 16);
      if (cleaned.length >= 2) {
        setNickname(cleaned);
      }
    }
  }, [user]);

  const BackIcon = isAr ? ArrowRight : ArrowLeft;
  const isNativeApp =
    typeof window !== 'undefined' &&
    Boolean(window.shefraDesktop?.isDesktop || window.shefraAndroid?.isAndroid?.());

  const handleSubmitCreate = (e: FormEvent) => {
    e.preventDefault();
    const check = sanitizeNickname(nickname);
    if (!check.valid) {
      onError((isAr ? check.errorAr : check.errorEn) ?? 'Invalid nickname');
      return;
    }
    onCreateRoom(check.nickname);
  };

  const handleSubmitJoin = (e: FormEvent) => {
    e.preventDefault();
    const code = roomCode.trim().toUpperCase();
    if (code.length < 4) {
      onError(t.roomNotFound);
      return;
    }
    const check = sanitizeNickname(nickname);
    if (!check.valid) {
      onError((isAr ? check.errorAr : check.errorEn) ?? 'Invalid nickname');
      return;
    }
    onJoinRoom(code, check.nickname);
  };

  return (
    <main className="min-h-[calc(100vh-3.5rem)] flex items-center justify-center px-4 sm:px-6 py-8 sm:py-12">
      <div className="w-full max-w-5xl grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-8 items-stretch">
        {/* Hero Entry Panel */}
        <section className="lg:col-span-6 flex flex-col justify-center bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-6 sm:p-10 shadow-sm">
          <div className="mb-8">
            <h1 className="font-display text-4xl sm:text-5xl font-extrabold tracking-tight text-slate-900 dark:text-white leading-tight [text-wrap:balance]">
              {t.brand}
            </h1>
            <p className="mt-3 text-base sm:text-lg text-slate-600 dark:text-slate-300 leading-relaxed max-w-md">
              {t.tagline}
            </p>
            <div className="mt-4 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs font-medium text-slate-500 dark:text-slate-400">
              <span>{isAr ? '5×5 أو 7×6' : '5×5 or 7×6'}</span>
              <span aria-hidden="true">·</span>
              <span>{isAr ? 'قنبلة بعقاب' : 'Bomb Penalty'}</span>
              <span aria-hidden="true">·</span>
              <span>{isAr ? 'عاكس وحماية' : 'Reflector & Shield'}</span>
            </div>
          </div>

          {!authReady ? (
            <div className="py-6 text-center text-sm text-slate-500 dark:text-slate-400">
              {isAr ? 'جارٍ التحقق من الجلسة…' : 'Checking session…'}
            </div>
          ) : !user ? (
            <div className="space-y-3">
              <button
                type="button"
                disabled={busy}
                onClick={onSignIn}
                className="w-full flex items-center justify-center gap-2.5 px-6 py-3.5 rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-900 font-display font-bold text-base hover:bg-slate-800 dark:hover:bg-slate-100 disabled:opacity-60 transition-colors cursor-pointer"
              >
                <LogIn className="w-5 h-5" />
                <span>{isAr ? 'تسجيل الدخول بحساب جوجل للعب' : 'Sign in with Google to play'}</span>
              </button>
              <p className="text-xs text-slate-500 dark:text-slate-400 text-center">
                {isAr
                  ? 'دخول سريع بضغطة واحدة للعب الجماعي الفوري عبر السحابة.'
                  : 'One-tap sign-in for instant real-time cloud multiplayer rooms.'}
              </p>
            </div>
          ) : (
            <>
              <div className="mb-5 pb-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2 text-xs text-slate-600 dark:text-slate-400">
                <span className="truncate font-medium">
                  {user.displayName || user.email}
                </span>
                <button
                  type="button"
                  onClick={onSignOut}
                  className="inline-flex items-center gap-1 text-rose-600 dark:text-rose-400 hover:underline font-bold cursor-pointer shrink-0"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  <span>{isAr ? 'خروج' : 'Sign out'}</span>
                </button>
              </div>

              {mode === 'choice' && (
                <div className="space-y-3">
                  <button
                    type="button"
                    onClick={() => setMode('create')}
                    className="w-full flex items-center justify-center gap-2.5 px-6 py-3.5 rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-900 font-display font-bold text-base hover:bg-slate-800 dark:hover:bg-slate-100 transition-colors cursor-pointer"
                  >
                    <Plus className="w-5 h-5" />
                    <span>{t.createRoom}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setMode('join')}
                    className="w-full flex items-center justify-center gap-2.5 px-6 py-3.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-700 font-display font-bold text-base hover:bg-slate-200/80 dark:hover:bg-slate-700 transition-colors cursor-pointer"
                  >
                    <KeyRound className="w-5 h-5" />
                    <span>{t.joinRoom}</span>
                  </button>
                </div>
              )}

              {mode === 'create' && (
                <form onSubmit={handleSubmitCreate} className="space-y-4 animate-pop">
                  <button
                    type="button"
                    onClick={() => setMode('choice')}
                    className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-500 hover:text-slate-900 dark:hover:text-white transition-colors cursor-pointer"
                  >
                    <BackIcon className="w-4 h-4" />
                    <span>{t.back}</span>
                  </button>
                  <div>
                    <label htmlFor="create-nick" className="block text-sm font-bold text-slate-800 dark:text-slate-200 mb-1.5">
                      {t.nickname}
                    </label>
                    <input
                      id="create-nick"
                      type="text"
                      autoFocus
                      maxLength={16}
                      value={nickname}
                      onChange={(e) => setNickname(e.target.value)}
                      placeholder={t.nicknamePlaceholder}
                      className="w-full px-4 py-3 rounded-xl bg-slate-50 dark:bg-slate-800/80 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white text-base focus:outline-none focus:ring-2 focus:ring-blue-600 focus:border-transparent"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={busy}
                    className="w-full px-6 py-3.5 rounded-xl bg-red-700 hover:bg-red-800 disabled:opacity-60 text-white font-display font-bold text-base transition-colors cursor-pointer"
                  >
                    {busy ? t.creating : t.createRoom}
                  </button>
                </form>
              )}

              {mode === 'join' && (
                <form onSubmit={handleSubmitJoin} className="space-y-4 animate-pop">
                  <button
                    type="button"
                    onClick={() => setMode('choice')}
                    className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-500 hover:text-slate-900 dark:hover:text-white transition-colors cursor-pointer"
                  >
                    <BackIcon className="w-4 h-4" />
                    <span>{t.back}</span>
                  </button>
                  <div>
                    <label htmlFor="join-code" className="block text-sm font-bold text-slate-800 dark:text-slate-200 mb-1.5">
                      {t.roomCode}
                    </label>
                    <input
                      id="join-code"
                      type="text"
                      dir="ltr"
                      maxLength={5}
                      value={roomCode}
                      onChange={(e) => setRoomCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))}
                      placeholder={t.roomCodePlaceholder}
                      className="w-full px-4 py-3 rounded-xl bg-slate-50 dark:bg-slate-800/80 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white font-code text-lg font-semibold tracking-widest text-center uppercase focus:outline-none focus:ring-2 focus:ring-blue-600 focus:border-transparent"
                    />
                  </div>
                  <div>
                    <label htmlFor="join-nick" className="block text-sm font-bold text-slate-800 dark:text-slate-200 mb-1.5">
                      {t.nickname}
                    </label>
                    <input
                      id="join-nick"
                      type="text"
                      autoFocus={Boolean(initialRoomCode)}
                      maxLength={16}
                      value={nickname}
                      onChange={(e) => setNickname(e.target.value)}
                      placeholder={t.nicknamePlaceholder}
                      className="w-full px-4 py-3 rounded-xl bg-slate-50 dark:bg-slate-800/80 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white text-base focus:outline-none focus:ring-2 focus:ring-blue-600 focus:border-transparent"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={busy}
                    className="w-full px-6 py-3.5 rounded-xl bg-blue-700 hover:bg-blue-800 disabled:opacity-60 text-white font-display font-bold text-base transition-colors cursor-pointer"
                  >
                    {busy ? t.joining : t.enterLobby}
                  </button>
                </form>
              )}
            </>
          )}

          {!isNativeApp && (
            <div className="mt-7 pt-5 border-t border-slate-200 dark:border-slate-800 space-y-2.5">
              <div className="text-xs font-bold text-slate-500 dark:text-slate-400">
                {isAr ? 'حمّل التطبيق مباشرة' : 'Download the app'}
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <a
                  href={DEFAULT_EXE_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/80 hover:bg-slate-100 dark:hover:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm font-bold text-slate-800 dark:text-slate-100 transition-colors"
                >
                  <Monitor className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
                  <span>{isAr ? 'ويندوز (EXE)' : 'Windows (EXE)'}</span>
                </a>
                <a
                  href={DEFAULT_APK_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/80 hover:bg-slate-100 dark:hover:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm font-bold text-slate-800 dark:text-slate-100 transition-colors"
                >
                  <Smartphone className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                  <span>{isAr ? 'أندرويد (APK)' : 'Android (APK)'}</span>
                </a>
              </div>
            </div>
          )}
        </section>

        {/* Visual Editorial Tabletop Showcase */}
        <section className="lg:col-span-6 relative rounded-2xl overflow-hidden bg-slate-900 border border-slate-200 dark:border-slate-800 min-h-[280px] lg:min-h-[460px] flex flex-col justify-end">
          <img
            src="/src/assets/images/shefra_tabletop_hero_1797771473927.jpg"
            alt={isAr ? 'طاولة لعبة شفرة' : 'Shefra board game tabletop'}
            referrerPolicy="no-referrer"
            className="absolute inset-0 w-full h-full object-cover"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-slate-950/85 via-slate-950/25 to-transparent" />
          <div className="relative z-10 p-6 sm:p-8 text-white">
            <div className="flex items-center gap-2 text-xs font-medium text-slate-200 mb-2">
              <Users className="w-4 h-4 text-amber-400" />
              <span>{isAr ? 'غرف سحابية لحظية مجاناً' : 'Instant real-time cloud rooms'}</span>
            </div>
            <p className="font-display text-lg sm:text-xl font-bold leading-snug text-white">
              {isAr
                ? 'فريقان، قائدان، وكروت قد تقلب النتيجة في لحظة.'
                : 'Two teams, two Spymasters, and special tiles that turn the game.'}
            </p>
            <p className="mt-1.5 text-sm text-slate-300">
              {isAr
                ? 'أكثر من 400 كلمة عربية وإنجليزية مع باقات ثقافة مصرية، أكل، أفلام، وكرة قدم.'
                : '400+ Arabic and English words plus Egyptian culture, food, movies, and football packs.'}
            </p>
          </div>
        </section>
      </div>
    </main>
  );
}
