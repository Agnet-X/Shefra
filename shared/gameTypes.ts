export type Team = 'red' | 'blue';
export type PlayerTeam = Team | 'spectator';
export type CardType = 'red' | 'blue' | 'neutral' | 'bomb' | 'reflector';
export type GameMode = 'normal' | 'big';
export type GamePhase = 'lobby' | 'clue' | 'guess' | 'bomb_choice' | 'finished';
export type Language = 'ar' | 'en';
export type WordPackId =
  | 'ar_general'
  | 'en_general'
  | 'food_ar'
  | 'food_en'
  | 'movies_ar'
  | 'movies_en'
  | 'football_ar'
  | 'football_en'
  | 'egypt_ar'
  | 'egypt_en'
  | 'custom';

export interface ModeConfig {
  id: GameMode;
  cols: number;
  rows: number;
  total: number;
  startingTeamCards: number;
  otherTeamCards: number;
  bombs: number;
  reflectors: number;
  neutral: number;
}

export const BOARD_MODES: Record<GameMode, ModeConfig> = {
  normal: {
    id: 'normal',
    cols: 5,
    rows: 5,
    total: 25,
    startingTeamCards: 9,
    otherTeamCards: 8,
    bombs: 1,
    reflectors: 2,
    neutral: 5,
  },
  big: {
    id: 'big',
    cols: 7,
    rows: 6,
    total: 42,
    startingTeamCards: 15,
    otherTeamCards: 14,
    bombs: 2,
    reflectors: 2,
    neutral: 9,
  },
};

export const GAME_CONFIG = {
  ROOM_CODE_LENGTH: 5,
  ROOM_CODE_ALPHABET: 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789',
  MAX_PLAYERS_SAFETY_CAP: 200,
  MIN_NICKNAME_LEN: 2,
  MAX_NICKNAME_LEN: 16,
  DISCONNECT_GRACE_MS: 5 * 60 * 1000, // 5 minutes
  EMPTY_ROOM_CLEANUP_MS: 30 * 60 * 1000, // 30 minutes
  BOMB_CHOICE_TIMEOUT_MS: 10 * 1000, // 10 seconds
  CLUE_MIN_NUMBER: 0,
  CLUE_MAX_NUMBER: 15,
  MAX_CLUE_EMOJI: 3,
  MAX_CLUE_LENGTH: 32,
  STREAK_FOR_SHIELD: 2,
  MAX_SHIELDS_PER_TEAM: 1,
  TURN_TIMER_OPTIONS: [0, 60, 90, 120] as const,
};

export interface WordPackMeta {
  id: WordPackId;
  labelAr: string;
  labelEn: string;
  language: Language | 'mixed';
}

export const WORD_PACKS: WordPackMeta[] = [
  { id: 'ar_general', labelAr: 'عربي شامل (400+ كلمة)', labelEn: 'Arabic General (400+ words)', language: 'ar' },
  { id: 'en_general', labelAr: 'إنجليزي شامل (400+ كلمة)', labelEn: 'English General (400+ words)', language: 'en' },
  { id: 'egypt_ar', labelAr: 'ثقافة مصرية (عربي)', labelEn: 'Egyptian Culture (Arabic)', language: 'ar' },
  { id: 'egypt_en', labelAr: 'ثقافة مصرية (إنجليزي)', labelEn: 'Egyptian Culture (English)', language: 'en' },
  { id: 'food_ar', labelAr: 'طعام ومأكولات (عربي)', labelEn: 'Food & Cuisine (Arabic)', language: 'ar' },
  { id: 'food_en', labelAr: 'طعام ومأكولات (إنجليزي)', labelEn: 'Food & Cuisine (English)', language: 'en' },
  { id: 'movies_ar', labelAr: 'أفلام ومسلسلات (عربي)', labelEn: 'Movies & Series (Arabic)', language: 'ar' },
  { id: 'movies_en', labelAr: 'أفلام ومسلسلات (إنجليزي)', labelEn: 'Movies & Series (English)', language: 'en' },
  { id: 'football_ar', labelAr: 'كرة قدم (عربي)', labelEn: 'Football / Soccer (Arabic)', language: 'ar' },
  { id: 'football_en', labelAr: 'كرة قدم (إنجليزي)', labelEn: 'Football / Soccer (English)', language: 'en' },
  { id: 'custom', labelAr: 'كلمات مخصصة', labelEn: 'Custom Words', language: 'mixed' },
];

export interface LobbySettings {
  mode: GameMode;
  turnTimerSec: number; // 0 = unlimited
  enableReflector: boolean;
  enableBomb: boolean;
  enableShield: boolean;
  wordPack: WordPackId;
  customWords: string[];
  startingTeamSetting: 'random' | Team;
}

export const DEFAULT_LOBBY_SETTINGS: LobbySettings = {
  mode: 'normal',
  turnTimerSec: 90,
  enableReflector: true,
  enableBomb: true,
  enableShield: true,
  wordPack: 'ar_general',
  customWords: [],
  startingTeamSetting: 'random',
};

export interface PublicPlayer {
  id: string;
  nickname: string;
  team: PlayerTeam;
  isLeader: boolean;
  isHost: boolean;
  connected: boolean;
  disconnectedAt: number | null;
}

export interface PublicCard {
  index: number;
  word: string;
  revealed: boolean;
  /** Visible only if revealed === true, or after game phase === 'finished'. */
  revealedType: CardType | null;
  /**
   * When a reflector card was revealed and replaced in-place by a new hidden opponent card,
   * we track how many times it was swapped so leaders see an alert highlight.
   */
  wasReflectorReplaced: boolean;
  /** Only populated in finished phase for transparency of reflector replacement history */
  replacedFromReflector?: boolean;
  /** True if the revealed card was flipped via reflection as opponent color */
  reflectedFlip?: boolean;
  /** Timestamp of reveal for animation ordering */
  revealedAt?: number | null;
}

export interface LeaderCardInfo {
  index: number;
  secretType: CardType;
  swappedAt?: number | null;
}

export interface ClueEntry {
  id: string;
  team: Team;
  word: string;
  number: number; // 0..9
  isUnlimited?: boolean;
  submittedBy: string;
  timestamp: number;
  roundTurn: number;
}

export interface GameEventLog {
  id: string;
  type:
    | 'clue'
    | 'reveal_own'
    | 'reveal_opponent'
    | 'reveal_neutral'
    | 'bomb_penalty_start'
    | 'bomb_penalty_pick'
    | 'bomb_penalty_safety'
    | 'bomb_shield_saved'
    | 'bomb_instant_loss'
    | 'reflector_triggered'
    | 'reflector_reflected'
    | 'reflector_shield_saved'
    | 'shield_earned'
    | 'shield_used'
    | 'turn_end'
    | 'timer_expired'
    | 'host_changed'
    | 'game_start'
    | 'win';
  team?: Team;
  targetTeam?: Team;
  word?: string;
  player?: string;
  number?: number;
  reason?: string;
  timestamp: number;
}

export interface BombChoiceState {
  /** Team whose Spymaster must pick one of their own unrevealed cards */
  choosingTeam: Team;
  /** Team that triggered the bomb */
  triggeredBy: Team;
  endsAt: number;
}

export interface TeamStats {
  red: {
    remaining: number;
    targetTotal: number;
    revealed: number;
    shields: number;
    streak: number;
    correctGuesses: number;
    wrongGuesses: number;
    shieldsEarned: number;
    shieldsUsed: number;
    bombsHit: number;
    reflectorsHit: number;
  };
  blue: {
    remaining: number;
    targetTotal: number;
    revealed: number;
    shields: number;
    streak: number;
    correctGuesses: number;
    wrongGuesses: number;
    shieldsEarned: number;
    shieldsUsed: number;
    bombsHit: number;
    reflectorsHit: number;
  };
}

export interface PublicRoomState {
  code: string;
  phase: GamePhase;
  settings: LobbySettings;
  players: PublicPlayer[];
  startingTeam: Team;
  currentTurn: Team;
  turnNumber: number;
  board: PublicCard[];
  cols: number;
  rows: number;
  currentClue: ClueEntry | null;
  guessesRemaining: number | null; // null when unlimited or clue phase
  clueHistory: ClueEntry[];
  events: GameEventLog[];
  pendingReflect: Team | null;
  bombsRevealed: number;
  bombChoice: BombChoiceState | null;
  turnEndsAt: number | null;
  winner: Team | null;
  winReason: 'all_revealed' | 'second_bomb' | null;
  stats: TeamStats;
  roundNumber: number;
  /** Hooks for future confirm/vote mode (v1 = instant reveal) */
  guessMode: 'instant';
  createdAt: number;
}

export interface LeaderMapPayload {
  roomCode: string;
  cards: LeaderCardInfo[];
  lastSwappedIndex: number | null;
  lastSwappedAt: number | null;
}

export function getOpponentTeam(team: Team): Team {
  return team === 'red' ? 'blue' : 'red';
}

export function getBoardCounts(
  mode: GameMode,
  startingTeam: Team,
  enableBomb: boolean,
  enableReflector: boolean
): {
  red: number;
  blue: number;
  bombs: number;
  reflectors: number;
  neutral: number;
  total: number;
} {
  const cfg = BOARD_MODES[mode];
  const bombs = enableBomb ? cfg.bombs : 0;
  const reflectors = enableReflector ? cfg.reflectors : 0;
  const convertedToNeutral = (cfg.bombs - bombs) + (cfg.reflectors - reflectors);
  const neutral = cfg.neutral + convertedToNeutral;

  return {
    red: startingTeam === 'red' ? cfg.startingTeamCards : cfg.otherTeamCards,
    blue: startingTeam === 'blue' ? cfg.startingTeamCards : cfg.otherTeamCards,
    bombs,
    reflectors,
    neutral,
    total: cfg.total,
  };
}
