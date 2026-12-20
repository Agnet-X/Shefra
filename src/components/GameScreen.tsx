import {
  CheckSquare,
  Clock,
  Crown,
  Keyboard,
  RotateCcw,
  Send,
  Shield,
  SkipForward,
  Trophy,
  X,
} from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import {
  GAME_CONFIG,
  type Language,
  type LeaderMapPayload,
  type PublicPlayer,
  type PublicRoomState,
} from '../../shared/gameTypes.ts';
import { validateClue } from '../../shared/clueValidation.ts';
import { formatEvent, teamName, TRANSLATIONS } from '../lib/i18n.ts';
import { GameBoard } from './GameBoard.tsx';
import { OnScreenKeyboard } from './OnScreenKeyboard.tsx';

interface GameScreenProps {
  room: PublicRoomState;
  me: PublicPlayer | null;
  leaderMap: LeaderMapPayload | null;
  lang: Language;
  pendingCardIndex?: number | null;
  onSubmitClue: (word: string, num: number, isUnlimited: boolean) => void;
  onGuessCard: (index: number) => void;
  onChooseBombCard: (index: number) => void;
  onEndTurn: () => void;
  onNewRound: () => void;
  onError: (msg: string) => void;
}

function useCountdown(endsAt: number | null): number | null {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!endsAt) return;
    setNow(Date.now());
    const id = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(id);
  }, [endsAt]);

  if (!endsAt) return null;
  return Math.max(0, Math.ceil((endsAt - now) / 1000));
}

function TimerRing({ secondsLeft, totalSeconds }: { secondsLeft: number; totalSeconds: number }) {
  const radius = 16;
  const circ = 2 * Math.PI * radius;
  const ratio = totalSeconds > 0 ? Math.max(0, Math.min(1, secondsLeft / totalSeconds)) : 0;
  const dashOffset = circ * (1 - ratio);
  const urgent = secondsLeft <= 10;

  return (
    <div className="relative inline-flex items-center justify-center w-10 h-10 shrink-0">
      <svg className="w-10 h-10 -rotate-90" viewBox="0 0 40 40">
        <circle
          cx="20"
          cy="20"
          r={radius}
          fill="none"
          stroke="currentColor"
          strokeWidth="3.2"
          className="text-slate-200 dark:text-slate-700"
        />
        <circle
          cx="20"
          cy="20"
          r={radius}
          fill="none"
          stroke="currentColor"
          strokeWidth="3.2"
          strokeDasharray={circ}
          strokeDashoffset={dashOffset}
          strokeLinecap="round"
          className={urgent ? 'text-rose-600 transition-all duration-200' : 'text-slate-900 dark:text-white transition-all duration-200'}
        />
      </svg>
      <span className={`absolute font-code text-xs font-bold tabular-nums ${urgent ? 'text-rose-600' : 'text-slate-900 dark:text-white'}`}>
        {secondsLeft}
      </span>
    </div>
  );
}

export function GameScreen({
  room,
  me,
  leaderMap,
  lang,
  pendingCardIndex = null,
  onSubmitClue,
  onGuessCard,
  onChooseBombCard,
  onEndTurn,
  onNewRound,
  onError,
}: GameScreenProps) {
  const t = TRANSLATIONS[lang];
  const isAr = lang === 'ar';

  const [clueWord, setClueWord] = useState('');
  const [clueNum, setClueNum] = useState<number>(1);
  const [isUnlimited, setIsUnlimited] = useState(false);
  const [showKeyboard, setShowKeyboard] = useState(false);
  const [sideTab, setSideTab] = useState<'clues' | 'events' | 'players'>('clues');
  const [markMode, setMarkMode] = useState<boolean>(() => {
    try {
      return localStorage.getItem('shefra_mark_mode') !== '0';
    } catch {
      return true;
    }
  });
  const [markedIndices, setMarkedIndices] = useState<number[]>([]);

  const turnSecondsLeft = useCountdown(room.turnEndsAt);
  const bombSecondsLeft = useCountdown(room.bombChoice?.endsAt ?? null);

  const isMyClueTurn = Boolean(
    room.phase === 'clue' && me && me.isLeader && me.team === room.currentTurn
  );
  const isMyTeamGuessPhase = Boolean(
    room.phase === 'guess' && me && me.team === room.currentTurn
  );
  const isMyActiveGuesser = Boolean(isMyTeamGuessPhase && me && !me.isLeader);
  const isMyBombChoice = Boolean(
    room.phase === 'bomb_choice' &&
      room.bombChoice &&
      me &&
      me.isLeader &&
      me.team === room.bombChoice.choosingTeam
  );

  // Clear draft clue and candidate marks when turn or phase changes
  useEffect(() => {
    if (!isMyClueTurn) {
      setShowKeyboard(false);
    }
    setMarkedIndices([]);
  }, [isMyClueTurn, room.turnNumber, room.phase]);

  // Automatically remove revealed cards from candidate marks while keeping all others marked
  useEffect(() => {
    setMarkedIndices((prev) => {
      if (prev.length === 0) return prev;
      const filtered = prev.filter((idx) => !room.board[idx]?.revealed);
      return filtered.length === prev.length ? prev : filtered;
    });
  }, [room.board]);

  const toggleMarkMode = () => {
    setMarkMode((prev) => {
      const next = !prev;
      try {
        localStorage.setItem('shefra_mark_mode', next ? '1' : '0');
      } catch {
        // ignore
      }
      if (!next) setMarkedIndices([]);
      return next;
    });
  };

  const handleToggleMark = (index: number) => {
    setMarkedIndices((prev) =>
      prev.includes(index) ? prev.filter((i) => i !== index) : [...prev, index]
    );
  };

  const handleConfirmMarkedCard = (index: number) => {
    setMarkedIndices((prev) => prev.filter((i) => i !== index));
    onGuessCard(index);
  };

  const handleClueSubmit = (e: FormEvent) => {
    e.preventDefault();
    const unrevealed = room.board.filter((c) => !c.revealed).map((c) => c.word);
    const check = validateClue(clueWord, clueNum, unrevealed);
    if (!check.valid) {
      onError((isAr ? check.messageAr : check.messageEn) ?? 'Invalid clue');
      return;
    }
    onSubmitClue(clueWord.trim(), clueNum, isUnlimited);
    setClueWord('');
    setClueNum(1);
    setIsUnlimited(false);
    setShowKeyboard(false);
  };

  const turnLabel =
    room.phase === 'finished'
      ? room.winner === 'red'
        ? t.wonBannerRed
        : t.wonBannerBlue
      : room.phase === 'bomb_choice'
      ? room.bombChoice?.choosingTeam === 'red'
        ? t.bombChoiceBannerRed
        : t.bombChoiceBannerBlue
      : room.phase === 'clue'
      ? room.currentTurn === 'red'
        ? t.cluePhaseRed
        : t.cluePhaseBlue
      : room.currentTurn === 'red'
      ? t.guessPhaseRed
      : t.guessPhaseBlue;

  const isRedActive = room.currentTurn === 'red' && room.phase !== 'finished';
  const isBlueActive = room.currentTurn === 'blue' && room.phase !== 'finished';

  return (
    <main className="max-w-7xl mx-auto px-3 sm:px-6 py-4 sm:py-6 space-y-4">
      {/* Scoreboard & Turn Strip */}
      <section className="grid grid-cols-12 gap-2 sm:gap-4 items-center">
        {/* Red Score Card */}
        <div
          className={`col-span-4 sm:col-span-3 p-3 sm:p-4 rounded-2xl border-2 transition-colors ${
            isRedActive
              ? 'bg-red-700 text-white border-red-800'
              : 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white border-red-200 dark:border-red-900/60'
          }`}
        >
          <div className="flex items-center justify-between gap-1">
            <span className="font-display font-bold text-xs sm:text-sm truncate">
              ◆ {t.redShort}
            </span>
            {room.stats.red.shields > 0 && (
              <span
                className="inline-flex items-center gap-0.5 text-sm animate-shield-pulse"
                title={t.shield}
              >
                🛡️
              </span>
            )}
          </div>
          <div className="mt-1 flex items-baseline gap-1.5 tabular-nums">
            <span className="font-code text-2xl sm:text-3xl font-bold leading-none">
              {room.stats.red.remaining}
            </span>
            <span className={`text-[11px] font-medium ${isRedActive ? 'text-red-100' : 'text-slate-500 dark:text-slate-400'}`}>
              / {room.stats.red.targetTotal} {t.remainingCards}
            </span>
          </div>
          {room.settings.enableShield && room.stats.red.streak > 0 && room.stats.red.shields === 0 && (
            <div className={`mt-1 text-[10px] font-bold ${isRedActive ? 'text-amber-200' : 'text-amber-700 dark:text-amber-400'}`}>
              {t.streakLabel}: {room.stats.red.streak}/{GAME_CONFIG.STREAK_FOR_SHIELD}
            </div>
          )}
        </div>

        {/* Center Turn Status & Timer */}
        <div className="col-span-4 sm:col-span-6 p-2.5 sm:p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row items-center justify-center sm:justify-between gap-1.5 sm:gap-2 text-center sm:text-start overflow-hidden min-w-0">
          <div className="w-full min-w-0 overflow-hidden">
            <div className="font-display font-bold text-[11px] sm:text-base text-slate-900 dark:text-white leading-snug break-words line-clamp-2 sm:truncate">
              {turnLabel}
            </div>
            {room.settings.mode === 'big' && room.settings.enableBomb && (
              <div className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                💣 {t.bombCounter}: {room.bombsRevealed}/2
              </div>
            )}
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {room.phase === 'bomb_choice' && bombSecondsLeft !== null && (
              <TimerRing secondsLeft={bombSecondsLeft} totalSeconds={10} />
            )}
            {(room.phase === 'clue' || room.phase === 'guess') &&
              turnSecondsLeft !== null &&
              room.settings.turnTimerSec > 0 && (
                <TimerRing secondsLeft={turnSecondsLeft} totalSeconds={room.settings.turnTimerSec} />
              )}
          </div>
        </div>

        {/* Blue Score Card */}
        <div
          className={`col-span-4 sm:col-span-3 p-3 sm:p-4 rounded-2xl border-2 transition-colors ${
            isBlueActive
              ? 'bg-blue-700 text-white border-blue-800'
              : 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white border-blue-200 dark:border-blue-900/60'
          }`}
        >
          <div className="flex items-center justify-between gap-1">
            <span className="font-display font-bold text-xs sm:text-sm truncate">
              ● {t.blueShort}
            </span>
            {room.stats.blue.shields > 0 && (
              <span
                className="inline-flex items-center gap-0.5 text-sm animate-shield-pulse"
                title={t.shield}
              >
                🛡️
              </span>
            )}
          </div>
          <div className="mt-1 flex items-baseline gap-1.5 tabular-nums">
            <span className="font-code text-2xl sm:text-3xl font-bold leading-none">
              {room.stats.blue.remaining}
            </span>
            <span className={`text-[11px] font-medium ${isBlueActive ? 'text-blue-100' : 'text-slate-500 dark:text-slate-400'}`}>
              / {room.stats.blue.targetTotal} {t.remainingCards}
            </span>
          </div>
          {room.settings.enableShield && room.stats.blue.streak > 0 && room.stats.blue.shields === 0 && (
            <div className={`mt-1 text-[10px] font-bold ${isBlueActive ? 'text-amber-200' : 'text-amber-700 dark:text-amber-400'}`}>
              {t.streakLabel}: {room.stats.blue.streak}/{GAME_CONFIG.STREAK_FOR_SHIELD}
            </div>
          )}
        </div>
      </section>

      {/* Winner Banner */}
      {room.phase === 'finished' && room.winner && (
        <section
          className={`p-5 rounded-2xl border-2 flex flex-col sm:flex-row sm:items-center justify-between gap-4 animate-pop ${
            room.winner === 'red'
              ? 'bg-red-700 text-white border-red-900'
              : 'bg-blue-700 text-white border-blue-900'
          }`}
        >
          <div className="flex items-center gap-3">
            <Trophy className="w-8 h-8 text-amber-300 shrink-0" />
            <div>
              <h2 className="font-display text-2xl font-extrabold">
                {room.winner === 'red' ? t.wonBannerRed : t.wonBannerBlue}
              </h2>
              <p className="text-sm opacity-90">
                {room.winReason === 'second_bomb' ? t.winReasonBomb : t.winReasonAll} · {t.fullMapRevealed}
              </p>
            </div>
          </div>
          {me?.isHost && (
            <button
              type="button"
              onClick={onNewRound}
              className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-white text-slate-900 font-display font-bold text-sm hover:bg-slate-100 transition-colors cursor-pointer shrink-0"
            >
              <RotateCcw className="w-4 h-4" />
              <span>{t.newRound}</span>
            </button>
          )}
        </section>
      )}

      {/* Pending Reflector Warning */}
      {room.pendingReflect && room.phase === 'guess' && (
        <section className="px-4 py-3 rounded-xl bg-teal-600 text-white font-display font-bold text-sm flex items-center gap-2.5 animate-pop">
          <span className="text-lg">🪞</span>
          <span>{t.reflectActiveBanner}</span>
        </section>
      )}

      {/* Bomb Choice Warning */}
      {room.phase === 'bomb_choice' && room.bombChoice && (
        <section className="px-4 py-3 rounded-xl bg-zinc-900 text-amber-200 border border-amber-500/60 font-display font-bold text-sm flex items-center justify-between gap-3 animate-pop">
          <div className="flex items-center gap-2">
            <span className="text-lg">💣</span>
            <span>
              {isMyBombChoice
                ? t.bombChoiceYourAction
                : room.bombChoice.choosingTeam === 'red'
                ? t.bombChoiceBannerRed
                : t.bombChoiceBannerBlue}
            </span>
          </div>
          {bombSecondsLeft !== null && (
            <span className="font-code text-base font-bold text-amber-300 tabular-nums shrink-0">
              {bombSecondsLeft}s
            </span>
          )}
        </section>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Main Board & Controls */}
        <section className="lg:col-span-9 space-y-3.5">
          {/* Active Clue Display Bar */}
          {room.phase === 'guess' && room.currentClue && (
            <div className="px-4 py-3 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <span className="font-display text-xl sm:text-2xl font-extrabold text-slate-900 dark:text-white break-all">
                  {room.currentClue.word}
                </span>
                <span
                  className={`inline-flex items-center justify-center min-w-[36px] h-9 px-2 rounded-xl font-code text-lg font-bold text-white ${
                    room.currentClue.team === 'red' ? 'bg-red-700' : 'bg-blue-700'
                  }`}
                >
                  {room.currentClue.isUnlimited ? '∞' : room.currentClue.number}
                </span>
                <span className="text-xs font-medium text-slate-500 dark:text-slate-400 tabular-nums whitespace-nowrap">
                  {t.guessesLeft}:{' '}
                  <strong className="text-slate-900 dark:text-white">
                    {room.guessesRemaining === null ? '∞' : room.guessesRemaining}
                  </strong>
                </span>
              </div>

              {isMyTeamGuessPhase && (
                <div className="flex flex-wrap items-center gap-2">
                  {isMyActiveGuesser && (
                    <>
                      <button
                        type="button"
                        onClick={toggleMarkMode}
                        className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold border transition-colors cursor-pointer whitespace-nowrap ${
                          markMode
                            ? 'bg-amber-500 text-slate-950 border-amber-500 hover:bg-amber-400'
                            : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:bg-slate-200 dark:hover:bg-slate-700'
                        }`}
                      >
                        <CheckSquare className="w-3.5 h-3.5" />
                        <span>
                          {markMode
                            ? isAr
                              ? 'تحديد ثم تأكيد: مفعل'
                              : 'Select & Confirm: ON'
                            : isAr
                            ? 'تحديد ثم تأكيد'
                            : 'Select & Confirm'}
                        </span>
                      </button>

                      {markMode && markedIndices.length > 0 && (
                        <button
                          type="button"
                          onClick={() => setMarkedIndices([])}
                          className="inline-flex items-center gap-1 px-2.5 py-2 rounded-xl text-xs font-bold bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700 hover:bg-slate-200 dark:hover:bg-slate-700 cursor-pointer whitespace-nowrap"
                        >
                          <X className="w-3.5 h-3.5" />
                          <span>{isAr ? `مسح (${markedIndices.length})` : `Clear (${markedIndices.length})`}</span>
                        </button>
                      )}
                    </>
                  )}

                  <button
                    type="button"
                    onClick={onEndTurn}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-xs sm:text-sm font-bold hover:bg-slate-800 dark:hover:bg-slate-100 transition-colors cursor-pointer whitespace-nowrap"
                  >
                    <SkipForward className="w-4 h-4" />
                    <span>{t.endTurn}</span>
                  </button>
                </div>
              )}
            </div>
          )}

          {isMyActiveGuesser && markMode && (
            <div className="px-3 py-1.5 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-300/70 dark:border-amber-700/60 text-xs font-medium text-amber-900 dark:text-amber-200">
              {isAr
                ? 'اضغط على أي كروت لتحديدها مؤقتاً، وبعدين دوس زر «تأكيد» على الكارت اللي متأكد منه بس (والباقي يفضل محدد).'
                : 'Tap cards to mark candidates, then tap "Confirm" on only the card you are sure about.'}
            </div>
          )}

          {/* Subtle role helper note */}
          {me?.isLeader && room.phase !== 'finished' && (
            <div className="flex items-center gap-2 text-xs font-medium text-slate-600 dark:text-slate-400 px-1">
              <Crown className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
              <span>
                {t.leaderViewNote} · {t.leaderNoGuess}
              </span>
            </div>
          )}

          {/* Board Grid */}
          <GameBoard
            room={room}
            me={me}
            leaderMap={leaderMap}
            lang={lang}
            pendingCardIndex={pendingCardIndex}
            markMode={isMyActiveGuesser && markMode}
            markedIndices={markedIndices}
            onToggleMark={handleToggleMark}
            onGuessCard={handleConfirmMarkedCard}
            onChooseBombCard={onChooseBombCard}
          />

          {/* Spymaster Clue Input Panel */}
          {isMyClueTurn && (() => {
            const maxClueChoice = Math.min(
              GAME_CONFIG.CLUE_MAX_NUMBER,
              Math.max(9, room.stats[room.currentTurn].remaining)
            );
            const activeTeamBtn =
              room.currentTurn === 'red'
                ? 'bg-red-700 text-white border-red-700 shadow-sm'
                : 'bg-blue-700 text-white border-blue-700 shadow-sm';
            const submitTeamBtn =
              room.currentTurn === 'red'
                ? 'bg-red-700 hover:bg-red-800'
                : 'bg-blue-700 hover:bg-blue-800';

            return (
              <form
                onSubmit={handleClueSubmit}
                className="p-3.5 sm:p-4 rounded-2xl bg-white dark:bg-slate-900 border-2 border-slate-900/15 dark:border-slate-700 space-y-3"
              >
                <div className="text-sm font-display font-bold text-slate-900 dark:text-white">
                  {t.yourTurnClue}
                </div>

                {/* Row 1: Word Input + Keyboard + Send */}
                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    type="text"
                    value={clueWord}
                    onChange={(e) => setClueWord(e.target.value.replace(/\s+/g, ''))}
                    placeholder={t.cluePlaceholder}
                    className="flex-1 min-w-0 px-4 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-base font-bold text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />

                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => setShowKeyboard((s) => !s)}
                      className={`h-11 px-3 rounded-xl border text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap ${
                        showKeyboard
                          ? 'bg-blue-700 text-white border-blue-700'
                          : 'bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-300 dark:border-slate-700'
                      }`}
                      title={showKeyboard ? t.hideKeyboard : t.keyboard}
                    >
                      <Keyboard className="w-4 h-4" />
                      <span className="hidden md:inline">{showKeyboard ? t.hideKeyboard : t.keyboard}</span>
                    </button>

                    <button
                      type="submit"
                      className={`flex-1 sm:flex-none h-11 px-5 rounded-xl text-white font-display font-bold text-sm inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap ${submitTeamBtn}`}
                    >
                      <Send className="w-4 h-4" />
                      <span>{t.submitClue}</span>
                    </button>
                  </div>
                </div>

                {/* Row 2: Visible Tappable Number Picker (Team Guess Chances) */}
                <div className="space-y-2 pt-1 border-t border-slate-100 dark:border-slate-800">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="font-display font-bold text-slate-700 dark:text-slate-200">
                      {isAr ? 'اختر عدد الكلمات (فرص التخمين للفريق):' : 'Choose clue number (team guesses):'}
                    </span>
                    <span className="font-code font-bold text-slate-900 dark:text-white bg-slate-100 dark:bg-slate-800 px-2.5 py-1 rounded-lg tabular-nums">
                      {isUnlimited
                        ? isAr
                          ? '∞ فرص مفتوحة'
                          : '∞ Unlimited guesses'
                        : isAr
                        ? `${clueNum + 1} فرص (${clueNum} + 1 إضافية)`
                        : `${clueNum + 1} guesses (${clueNum} + 1 bonus)`}
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    {Array.from({ length: maxClueChoice + 1 }, (_, n) => {
                      const active = !isUnlimited && clueNum === n;
                      return (
                        <button
                          key={n}
                          type="button"
                          onClick={() => {
                            setIsUnlimited(false);
                            setClueNum(n);
                          }}
                          className={`min-w-[38px] h-9 sm:min-w-[40px] sm:h-10 px-2 rounded-xl border font-code text-sm sm:text-base font-bold transition-colors cursor-pointer tabular-nums ${
                            active
                              ? activeTeamBtn
                              : 'bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-700'
                          }`}
                        >
                          {n}
                        </button>
                      );
                    })}

                    <button
                      type="button"
                      onClick={() => setIsUnlimited(true)}
                      title={isAr ? 'عدد غير محدود' : 'Unlimited guesses'}
                      className={`min-w-[44px] h-9 sm:h-10 px-3 rounded-xl border font-code text-base font-bold transition-colors cursor-pointer ${
                        isUnlimited
                          ? activeTeamBtn
                          : 'bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-700'
                      }`}
                    >
                      ∞
                    </button>
                  </div>
                </div>

                {showKeyboard && (
                  <OnScreenKeyboard lang={lang} value={clueWord} onChange={setClueWord} />
                )}
              </form>
            );
          })()}

          {/* Post-Game Stats Summary */}
          {room.phase === 'finished' && (
            <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 sm:p-5 overflow-x-auto">
              <table className="w-full text-sm text-center tabular-nums">
                <thead className="text-xs font-bold text-slate-500 dark:text-slate-400 border-b border-slate-200 dark:border-slate-800">
                  <tr>
                    <th className="py-2 px-2 text-start">{isAr ? 'الفريق' : 'Team'}</th>
                    <th className="py-2 px-2">{t.statsCorrect}</th>
                    <th className="py-2 px-2">{t.statsWrong}</th>
                    <th className="py-2 px-2">🛡️ {t.statsShields}</th>
                    <th className="py-2 px-2">🪞 {t.statsReflectors}</th>
                    <th className="py-2 px-2">💣 {t.statsBombs}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {(['red', 'blue'] as const).map((team) => {
                    const s = room.stats[team];
                    return (
                      <tr key={team}>
                        <td className={`py-2.5 px-2 text-start font-display font-bold ${team === 'red' ? 'text-red-700 dark:text-red-400' : 'text-blue-700 dark:text-blue-400'}`}>
                          {team === 'red' ? `◆ ${t.redTeam}` : `● ${t.blueTeam}`}
                        </td>
                        <td className="py-2.5 px-2 font-code font-semibold">{s.correctGuesses}</td>
                        <td className="py-2.5 px-2 font-code font-semibold">{s.wrongGuesses}</td>
                        <td className="py-2.5 px-2 font-code font-semibold">{s.shieldsUsed}/{s.shieldsEarned}</td>
                        <td className="py-2.5 px-2 font-code font-semibold">{s.reflectorsHit}</td>
                        <td className="py-2.5 px-2 font-code font-semibold">{s.bombsHit}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </section>
          )}
        </section>

        {/* Side Log / Clues / Players Panel */}
        <aside className="lg:col-span-3 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-3.5 space-y-3">
          <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-800/80">
            {([
              ['clues', t.clueHistory],
              ['events', t.eventLog],
              ['players', t.players],
            ] as const).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setSideTab(key)}
                className={`py-1.5 text-xs font-bold rounded-lg transition-colors cursor-pointer truncate ${
                  sideTab === key
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="max-h-[420px] overflow-y-auto shefra-scroll space-y-2 pe-0.5">
            {sideTab === 'clues' && (
              <>
                {room.clueHistory.length === 0 ? (
                  <p className="text-xs text-slate-500 dark:text-slate-400 text-center py-6">
                    {t.noClues}
                  </p>
                ) : (
                  room.clueHistory.map((cl) => (
                    <div
                      key={cl.id}
                      className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/70 dark:border-slate-700/70 flex items-center justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span className={`font-bold text-xs ${cl.team === 'red' ? 'text-red-700 dark:text-red-400' : 'text-blue-700 dark:text-blue-400'}`}>
                            {cl.team === 'red' ? '◆' : '●'} {cl.word}
                          </span>
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate mt-0.5">
                          {cl.submittedBy}
                        </div>
                      </div>
                      <span
                        className={`font-code text-xs font-bold px-2 py-1 rounded-lg text-white shrink-0 ${
                          cl.team === 'red' ? 'bg-red-700' : 'bg-blue-700'
                        }`}
                      >
                        {cl.isUnlimited ? '∞' : cl.number}
                      </span>
                    </div>
                  ))
                )}
              </>
            )}

            {sideTab === 'events' && (
              <>
                {room.events.length === 0 ? (
                  <p className="text-xs text-slate-500 dark:text-slate-400 text-center py-6">
                    {t.noEvents}
                  </p>
                ) : (
                  [...room.events].reverse().map((ev) => (
                    <div
                      key={ev.id}
                      className="text-xs leading-relaxed text-slate-700 dark:text-slate-300 py-1.5 border-b border-slate-100 dark:border-slate-800 last:border-b-0"
                    >
                      {formatEvent(ev, lang)}
                    </div>
                  ))
                )}
              </>
            )}

            {sideTab === 'players' && (
              <div className="space-y-1.5">
                {room.players.map((p) => (
                  <div
                    key={p.id}
                    className={`flex items-center justify-between gap-2 p-2 rounded-xl bg-slate-50 dark:bg-slate-800/50 text-xs ${
                      !p.connected ? 'opacity-50' : ''
                    }`}
                  >
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span className={p.team === 'red' ? 'text-red-600' : p.team === 'blue' ? 'text-blue-600' : 'text-slate-400'}>
                        {p.team === 'red' ? '◆' : p.team === 'blue' ? '●' : '○'}
                      </span>
                      <span className="font-semibold text-slate-900 dark:text-slate-100 truncate">
                        {p.nickname}
                      </span>
                    </div>
                    <span className="text-[11px] text-slate-500 dark:text-slate-400 whitespace-nowrap">
                      {[p.isLeader ? t.spymaster : '', p.isHost ? t.host : '', !p.connected ? t.disconnected : '']
                        .filter(Boolean)
                        .join(' · ')}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>

          {me?.isHost && room.phase !== 'finished' && (
            <button
              type="button"
              onClick={onNewRound}
              className="w-full py-2 px-3 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer inline-flex items-center justify-center gap-1.5"
            >
              <Clock className="w-3.5 h-3.5 hidden" />
              <Shield className="w-3.5 h-3.5 hidden" />
              <RotateCcw className="w-3.5 h-3.5" />
              <span>{t.newRound}</span>
            </button>
          )}
        </aside>
      </div>
    </main>
  );
}
