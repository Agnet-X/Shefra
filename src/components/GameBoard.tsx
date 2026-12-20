import { Check } from 'lucide-react';
import type { CardType, Language, LeaderMapPayload, PublicCard, PublicPlayer, PublicRoomState } from '../../shared/gameTypes.ts';
import { teamName } from '../lib/i18n.ts';

interface GameBoardProps {
  room: PublicRoomState;
  me: PublicPlayer | null;
  leaderMap: LeaderMapPayload | null;
  lang: Language;
  pendingCardIndex?: number | null;
  markMode?: boolean;
  markedIndices?: number[];
  onToggleMark?: (index: number) => void;
  onGuessCard: (index: number) => void;
  onChooseBombCard: (index: number) => void;
}

function typeMarker(type: CardType): string {
  switch (type) {
    case 'red':
      return '◆';
    case 'blue':
      return '●';
    case 'bomb':
      return '💣';
    case 'reflector':
      return '🪞';
    default:
      return '—';
  }
}

export function GameBoard({
  room,
  me,
  leaderMap,
  lang,
  pendingCardIndex = null,
  markMode = false,
  markedIndices = [],
  onToggleMark,
  onGuessCard,
  onChooseBombCard,
}: GameBoardProps) {
  const isAr = lang === 'ar';
  const isLeader = Boolean(me?.isLeader && room.phase !== 'finished');
  const isBig = room.cols === 7;
  const isMyGuessTurn = Boolean(
    room.phase === 'guess' && me && !me.isLeader && me.team === room.currentTurn
  );
  const isMyBombChoice = Boolean(
    room.phase === 'bomb_choice' &&
      room.bombChoice &&
      me &&
      me.isLeader &&
      me.team === room.bombChoice.choosingTeam
  );

  const secretByIndex = new Map<number, CardType>();
  if (leaderMap && isLeader && leaderMap.roomCode === room.code) {
    for (const c of leaderMap.cards) {
      secretByIndex.set(c.index, c.secretType);
    }
  }
  const markedSet = new Set(markedIndices);

  const getCardClasses = (
    card: PublicCard,
    secretType: CardType | null,
    canBombPick: boolean,
    justSwapped: boolean,
    isMarked: boolean
  ) => {
    // Revealed card (or finished phase full map)
    if (card.revealed || room.phase === 'finished') {
      const displayType = card.revealedType ?? secretType ?? 'neutral';
      const dimUnrevealedAtEnd = room.phase === 'finished' && !card.revealed ? 'opacity-75 saturate-75 border-dashed' : '';

      switch (displayType) {
        case 'red':
          return `bg-red-700 text-white border-red-800 shadow-inner ${dimUnrevealedAtEnd}`;
        case 'blue':
          return `bg-blue-700 text-white border-blue-800 shadow-inner ${dimUnrevealedAtEnd}`;
        case 'bomb':
          return `bg-zinc-900 text-amber-300 border-amber-500/80 shadow-inner ${dimUnrevealedAtEnd}`;
        case 'reflector':
          return `bg-teal-700 text-white border-teal-800 shadow-inner ${dimUnrevealedAtEnd}`;
        default:
          return `bg-stone-300 dark:bg-slate-700 text-stone-700 dark:text-slate-200 border-stone-400/70 dark:border-slate-600 ${dimUnrevealedAtEnd}`;
      }
    }

    // Bomb penalty selectable card (for choosing Spymaster only)
    if (canBombPick) {
      const accent =
        room.bombChoice?.choosingTeam === 'red'
          ? 'ring-3 ring-red-500 bg-red-100 dark:bg-red-950/60 border-red-500 text-red-950 dark:text-red-100 animate-pulse'
          : 'ring-3 ring-blue-500 bg-blue-100 dark:bg-blue-950/60 border-blue-500 text-blue-950 dark:text-blue-100 animate-pulse';
      return `${accent} cursor-pointer hover:scale-[1.03]`;
    }

    // Leader secret view on unrevealed card
    if (secretType) {
      const swapRing = justSwapped ? 'ring-3 ring-teal-400 animate-swap-flash' : '';
      switch (secretType) {
        case 'red':
          return `bg-red-50 dark:bg-red-950/40 text-red-950 dark:text-red-100 border-red-400 dark:border-red-700 ${swapRing}`;
        case 'blue':
          return `bg-blue-50 dark:bg-blue-950/40 text-blue-950 dark:text-blue-100 border-blue-400 dark:border-blue-700 ${swapRing}`;
        case 'bomb':
          return `bg-zinc-200 dark:bg-zinc-800 text-zinc-950 dark:text-amber-200 border-zinc-700 dark:border-amber-500/80 ${swapRing}`;
        case 'reflector':
          return `bg-teal-50 dark:bg-teal-950/40 text-teal-950 dark:text-teal-100 border-teal-500 dark:border-teal-600 ${swapRing}`;
        default:
          return `bg-stone-50 dark:bg-slate-800/80 text-stone-700 dark:text-slate-300 border-stone-300 dark:border-slate-700 ${swapRing}`;
      }
    }

    // Candidate marked card (not yet confirmed)
    if (isMarked && isMyGuessTurn) {
      return 'bg-amber-50 dark:bg-amber-950/50 text-amber-950 dark:text-amber-100 border-amber-400 ring-2 ring-amber-400/80 shadow-md cursor-pointer';
    }

    // Public unrevealed card
    const interactive = isMyGuessTurn
      ? 'hover:-translate-y-0.5 hover:border-slate-400 dark:hover:border-slate-500 hover:shadow-md active:scale-[0.98] cursor-pointer'
      : 'cursor-default';
    return `bg-white dark:bg-slate-800/95 text-slate-900 dark:text-slate-100 border-slate-200/90 dark:border-slate-700/90 shadow-sm ${interactive}`;
  };

  return (
    <div className="w-full overflow-x-auto pb-1">
      <div
        className={`grid gap-1.5 sm:gap-2.5 ${
          isBig ? 'grid-cols-7 min-w-[540px] sm:min-w-0' : 'grid-cols-5'
        }`}
      >
        {room.board.map((card) => {
          const secretType = secretByIndex.get(card.index) ?? null;
          const canBombPick = Boolean(
            isMyBombChoice &&
              !card.revealed &&
              secretType === room.bombChoice?.choosingTeam
          );
          const canClickGuess = isMyGuessTurn && !card.revealed;
          const isMarked = Boolean(markMode && canClickGuess && markedSet.has(card.index));
          const justSwapped = Boolean(
            isLeader &&
              leaderMap?.lastSwappedIndex === card.index &&
              card.wasReflectorReplaced &&
              !card.revealed
          );

          const shownType =
            card.revealed || room.phase === 'finished' ? card.revealedType : secretType;

          const isPending = pendingCardIndex === card.index && !card.revealed;
          const isDisabled = (!canClickGuess && !canBombPick) || pendingCardIndex !== null;

          const handleCardTap = () => {
            if (isDisabled) return;
            if (canBombPick) {
              onChooseBombCard(card.index);
            } else if (canClickGuess) {
              if (markMode && onToggleMark) {
                onToggleMark(card.index);
              } else {
                onGuessCard(card.index);
              }
            }
          };

          const sharedClass = `relative group rounded-xl border-2 transition-all duration-150 flex flex-col items-center justify-center text-center select-none ${
            isBig
              ? 'min-h-[60px] sm:min-h-[72px] lg:min-h-[78px] px-1 py-1.5'
              : 'min-h-[66px] sm:min-h-[84px] lg:min-h-[94px] px-1.5 py-2'
          } ${card.revealed ? 'animate-card-reveal' : ''} ${
            isPending ? 'scale-[0.96] opacity-75 ring-3 ring-amber-400 animate-pulse' : ''
          } ${getCardClasses(card, secretType, canBombPick, justSwapped, isMarked)}`;

          const cardInner = (
            <>
              {/* Subtle type marker (for Spymaster or revealed cards) */}
              {shownType && (
                <span
                  className={`absolute top-1 end-1.5 leading-none font-bold ${
                    shownType === 'bomb' || shownType === 'reflector' ? 'text-xs sm:text-sm' : 'text-[10px]'
                  } ${card.revealed ? 'opacity-90' : 'opacity-80'}`}
                  aria-hidden="true"
                >
                  {typeMarker(shownType)}
                </span>
              )}

              {/* Candidate marker badge when selected but not confirmed yet */}
              {isMarked && !isPending && (
                <span
                  className="absolute top-1 end-1.5 text-[10px] leading-none font-bold text-amber-600 dark:text-amber-300"
                  aria-hidden="true"
                >
                  ●
                </span>
              )}

              {/* Public badge when a cell previously held a Reflector and was replaced by a hidden opponent card */}
              {card.wasReflectorReplaced && !card.revealed && (
                <span
                  className="absolute top-1 start-1.5 text-[11px] leading-none"
                  title={
                    isLeader && secretType
                      ? `${isAr ? 'استُبدل لـ' : 'Swapped to'} ${teamName(secretType as 'red' | 'blue', lang)}`
                      : isAr
                      ? 'كان عاكساً واستُبدل بكارت مخفي جديد'
                      : 'Replaced from Reflector'
                  }
                >
                  🪞
                </span>
              )}

              {/* Reflected flip indicator on revealed card */}
              {card.revealed && card.reflectedFlip && (
                <span
                  className="absolute top-1 start-1.5 text-[11px] leading-none"
                  title={isAr ? 'تم عكسه' : 'Reflected'}
                >
                  🪞
                </span>
              )}

              <span
                className={`font-display font-bold leading-tight break-words max-w-full ${
                  isBig
                    ? 'text-[11px] sm:text-xs lg:text-sm'
                    : 'text-xs sm:text-sm lg:text-base'
                }`}
              >
                {card.word}
              </span>

              {isMarked && !isPending && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onGuessCard(card.index);
                  }}
                  aria-label={isAr ? `تأكيد ${card.word}` : `Confirm ${card.word}`}
                  className="mt-1.5 w-full max-w-[92%] inline-flex items-center justify-center gap-0.5 px-1.5 sm:px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 active:scale-95 text-white text-[10px] sm:text-xs font-bold shadow-sm transition-colors cursor-pointer whitespace-nowrap"
                >
                  <Check className="w-3 h-3 shrink-0" />
                  <span>{isAr ? 'تأكيد' : 'Confirm'}</span>
                </button>
              )}
            </>
          );

          if (isMarked) {
            return (
              <div
                key={card.index}
                role="button"
                tabIndex={isDisabled ? -1 : 0}
                aria-busy={isPending}
                aria-pressed="true"
                onClick={handleCardTap}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    handleCardTap();
                  }
                }}
                className={sharedClass}
              >
                {cardInner}
              </div>
            );
          }

          return (
            <button
              key={card.index}
              type="button"
              disabled={isDisabled}
              aria-busy={isPending}
              onClick={handleCardTap}
              className={sharedClass}
            >
              {cardInner}
            </button>
          );
        })}
      </div>
    </div>
  );
}
