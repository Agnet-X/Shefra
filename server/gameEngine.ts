import crypto from 'crypto';
import {
  BOARD_MODES,
  DEFAULT_LOBBY_SETTINGS,
  GAME_CONFIG,
  getBoardCounts,
  getOpponentTeam,
  type CardType,
  type ClueEntry,
  type GameEventLog,
  type GameMode,
  type LeaderMapPayload,
  type LobbySettings,
  type PlayerTeam,
  type PublicCard,
  type PublicPlayer,
  type PublicRoomState,
  type Team,
  type TeamStats,
} from '../shared/gameTypes.ts';
import {
  normalizeText,
  parseCustomWords,
  sanitizeNickname,
  validateClue,
} from '../shared/clueValidation.ts';
import { dedupeWords, loadWordPack } from './wordlistLoader.ts';

export interface ServerCard {
  index: number;
  word: string;
  secretType: CardType;
  revealed: boolean;
  wasReflectorReplaced: boolean;
  reflectedFlip: boolean;
  revealedAt: number | null;
  swappedAt: number | null;
}

export interface ServerPlayer {
  id: string;
  token: string;
  socketId: string | null;
  nickname: string;
  team: PlayerTeam;
  isLeader: boolean;
  isHost: boolean;
  connected: boolean;
  disconnectedAt: number | null;
  joinedAt: number;
}

export interface TeamRuntimeStats {
  shields: number;
  streak: number;
  correctGuesses: number;
  wrongGuesses: number;
  shieldsEarned: number;
  shieldsUsed: number;
  bombsHit: number;
  reflectorsHit: number;
}

export interface ServerRoom {
  code: string;
  phase: PublicRoomState['phase'];
  settings: LobbySettings;
  players: Map<string, ServerPlayer>;
  startingTeam: Team;
  currentTurn: Team;
  turnNumber: number;
  board: ServerCard[];
  cols: number;
  rows: number;
  currentClue: ClueEntry | null;
  guessesRemaining: number | null;
  clueHistory: ClueEntry[];
  events: GameEventLog[];
  pendingReflect: Team | null;
  bombsRevealed: number;
  bombChoice: {
    choosingTeam: Team;
    triggeredBy: Team;
    endsAt: number;
  } | null;
  turnEndsAt: number | null;
  winner: Team | null;
  winReason: 'all_revealed' | 'second_bomb' | null;
  teamStats: Record<Team, TeamRuntimeStats>;
  lastSwappedIndex: number | null;
  lastSwappedAt: number | null;
  roundNumber: number;
  createdAt: number;
  lastActivityAt: number;
  allDisconnectedAt: number | null;
}

export interface ActionResult<T = unknown> {
  ok: boolean;
  errorAr?: string;
  errorEn?: string;
  errorCode?: string;
  data?: T;
  leaderMapChanged?: boolean;
  hostChanged?: { newHostId: string; newHostNickname: string } | null;
  emittedEvents?: GameEventLog[];
}

function makeId(prefix = 'ev'): string {
  return `${prefix}_${crypto.randomBytes(5).toString('hex')}`;
}

export function generateToken(): string {
  return crypto.randomBytes(16).toString('hex');
}

export function generateRoomCode(existingCodes: Set<string>): string {
  const alphabet = GAME_CONFIG.ROOM_CODE_ALPHABET;
  const len = GAME_CONFIG.ROOM_CODE_LENGTH;
  for (let attempt = 0; attempt < 200; attempt++) {
    let code = '';
    for (let i = 0; i < len; i++) {
      code += alphabet[crypto.randomInt(0, alphabet.length)];
    }
    if (!existingCodes.has(code)) return code;
  }
  throw new Error('Failed to generate unique room code');
}

export function shuffle<T>(items: T[], rng: () => number = Math.random): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

function emptyTeamStats(): TeamRuntimeStats {
  return {
    shields: 0,
    streak: 0,
    correctGuesses: 0,
    wrongGuesses: 0,
    shieldsEarned: 0,
    shieldsUsed: 0,
    bombsHit: 0,
    reflectorsHit: 0,
  };
}

export function createRoom(code: string, now = Date.now()): ServerRoom {
  return {
    code,
    phase: 'lobby',
    settings: { ...DEFAULT_LOBBY_SETTINGS, customWords: [] },
    players: new Map(),
    startingTeam: 'red',
    currentTurn: 'red',
    turnNumber: 0,
    board: [],
    cols: BOARD_MODES.normal.cols,
    rows: BOARD_MODES.normal.rows,
    currentClue: null,
    guessesRemaining: null,
    clueHistory: [],
    events: [],
    pendingReflect: null,
    bombsRevealed: 0,
    bombChoice: null,
    turnEndsAt: null,
    winner: null,
    winReason: null,
    teamStats: {
      red: emptyTeamStats(),
      blue: emptyTeamStats(),
    },
    lastSwappedIndex: null,
    lastSwappedAt: null,
    roundNumber: 0,
    createdAt: now,
    lastActivityAt: now,
    allDisconnectedAt: now,
  };
}

function pushEvent(room: ServerRoom, event: Omit<GameEventLog, 'id' | 'timestamp'>, now = Date.now()): GameEventLog {
  const entry: GameEventLog = {
    ...event,
    id: makeId('ev'),
    timestamp: now,
  };
  room.events.push(entry);
  if (room.events.length > 150) {
    room.events.shift();
  }
  return entry;
}

export function joinRoom(
  room: ServerRoom,
  params: {
    nickname: string;
    token?: string;
    socketId: string;
    now?: number;
  }
): ActionResult<{ player: ServerPlayer; reconnected: boolean }> {
  const now = params.now ?? Date.now();
  purgeExpiredDisconnectedPlayers(room, now);

  // Check token reconnect first
  if (params.token) {
    for (const p of room.players.values()) {
      if (p.token === params.token) {
        p.socketId = params.socketId;
        p.connected = true;
        p.disconnectedAt = null;
        room.allDisconnectedAt = null;
        room.lastActivityAt = now;

        // If room has no connected host (edge case), promote this player
        const hasConnectedHost = Array.from(room.players.values()).some((x) => x.isHost && x.connected);
        if (!hasConnectedHost) {
          for (const x of room.players.values()) x.isHost = false;
          p.isHost = true;
        }
        return { ok: true, data: { player: p, reconnected: true } };
      }
    }
  }

  // Validate nickname
  const nickCheck = sanitizeNickname(params.nickname);
  if (!nickCheck.valid) {
    return {
      ok: false,
      errorCode: 'invalid_nickname',
      errorAr: nickCheck.errorAr,
      errorEn: nickCheck.errorEn,
    };
  }

  const normNick = normalizeText(nickCheck.nickname);

  // Check nickname match for reconnect OR duplicate rejection
  for (const p of room.players.values()) {
    if (normalizeText(p.nickname) === normNick) {
      if (!p.connected) {
        // Reconnect by matching nickname inside the 5-min grace period
        p.socketId = params.socketId;
        p.connected = true;
        p.disconnectedAt = null;
        p.token = params.token || p.token;
        room.allDisconnectedAt = null;
        room.lastActivityAt = now;

        const hasConnectedHost = Array.from(room.players.values()).some((x) => x.isHost && x.connected);
        if (!hasConnectedHost) {
          for (const x of room.players.values()) x.isHost = false;
          p.isHost = true;
        }
        return { ok: true, data: { player: p, reconnected: true } };
      }
      return {
        ok: false,
        errorCode: 'duplicate_nickname',
        errorAr: 'هذا الاسم مستخدم بالفعل داخل الغرفة',
        errorEn: 'This nickname is already taken in this room',
      };
    }
  }

  if (room.players.size >= GAME_CONFIG.MAX_PLAYERS_SAFETY_CAP) {
    return {
      ok: false,
      errorCode: 'room_full',
      errorAr: 'وصلت الغرفة للحد الأقصى للأمان',
      errorEn: 'Room reached the safety player limit',
    };
  }

  const hasConnectedHost = Array.from(room.players.values()).some((p) => p.isHost && p.connected);
  const newPlayer: ServerPlayer = {
    id: makeId('pl'),
    token: params.token || generateToken(),
    socketId: params.socketId,
    nickname: nickCheck.nickname,
    team: 'spectator',
    isLeader: false,
    isHost: !hasConnectedHost,
    connected: true,
    disconnectedAt: null,
    joinedAt: now,
  };

  if (!hasConnectedHost) {
    for (const p of room.players.values()) p.isHost = false;
  }

  room.players.set(newPlayer.id, newPlayer);
  room.allDisconnectedAt = null;
  room.lastActivityAt = now;

  return { ok: true, data: { player: newPlayer, reconnected: false } };
}

export function disconnectSocket(
  room: ServerRoom,
  socketId: string,
  now = Date.now()
): { player: ServerPlayer | null; hostChanged: { newHostId: string; newHostNickname: string } | null; event?: GameEventLog } {
  let target: ServerPlayer | null = null;
  for (const p of room.players.values()) {
    if (p.socketId === socketId) {
      target = p;
      break;
    }
  }
  if (!target) return { player: null, hostChanged: null };

  target.connected = false;
  target.socketId = null;
  target.disconnectedAt = now;
  room.lastActivityAt = now;

  let hostChanged: { newHostId: string; newHostNickname: string } | null = null;
  let event: GameEventLog | undefined;

  if (target.isHost) {
    target.isHost = false;
    const nextHost = Array.from(room.players.values())
      .filter((p) => p.connected)
      .sort((a, b) => a.joinedAt - b.joinedAt)[0];

    if (nextHost) {
      nextHost.isHost = true;
      hostChanged = { newHostId: nextHost.id, newHostNickname: nextHost.nickname };
      event = pushEvent(room, { type: 'host_changed', player: nextHost.nickname }, now);
    }
  }

  const anyConnected = Array.from(room.players.values()).some((p) => p.connected);
  if (!anyConnected) {
    room.allDisconnectedAt = now;
  }

  return { player: target, hostChanged, event };
}

export function purgeExpiredDisconnectedPlayers(room: ServerRoom, now = Date.now()): number {
  let removed = 0;
  for (const [id, p] of room.players.entries()) {
    if (!p.connected && p.disconnectedAt !== null && now - p.disconnectedAt > GAME_CONFIG.DISCONNECT_GRACE_MS) {
      room.players.delete(id);
      removed += 1;
    }
  }
  return removed;
}

export function renamePlayer(
  room: ServerRoom,
  playerId: string,
  newNicknameRaw: string,
  now = Date.now()
): ActionResult {
  const player = room.players.get(playerId);
  if (!player) return { ok: false, errorAr: 'اللاعب غير موجود', errorEn: 'Player not found' };

  const check = sanitizeNickname(newNicknameRaw);
  if (!check.valid) return { ok: false, errorAr: check.errorAr, errorEn: check.errorEn };

  const norm = normalizeText(check.nickname);
  for (const p of room.players.values()) {
    if (p.id !== playerId && normalizeText(p.nickname) === norm) {
      return {
        ok: false,
        errorAr: 'هذا الاسم مستخدم بالفعل داخل الغرفة',
        errorEn: 'This nickname is already taken',
      };
    }
  }

  player.nickname = check.nickname;
  room.lastActivityAt = now;
  return { ok: true };
}

function requireHost(room: ServerRoom, playerId: string): ActionResult {
  const p = room.players.get(playerId);
  if (!p || !p.isHost) {
    return {
      ok: false,
      errorCode: 'not_host',
      errorAr: 'هذا الإجراء متاح لمنشئ الغرفة (الهوست) فقط',
      errorEn: 'Only the host can perform this action',
    };
  }
  return { ok: true };
}

export function updateLobbySettings(
  room: ServerRoom,
  hostId: string,
  patch: Partial<LobbySettings>,
  now = Date.now()
): ActionResult {
  const auth = requireHost(room, hostId);
  if (!auth.ok) return auth;
  if (room.phase !== 'lobby') {
    return {
      ok: false,
      errorAr: 'لا يمكن تعديل الإعدادات أثناء اللعب',
      errorEn: 'Cannot modify settings during an active game',
    };
  }

  if (patch.mode === 'normal' || patch.mode === 'big') {
    room.settings.mode = patch.mode;
    room.cols = BOARD_MODES[patch.mode].cols;
    room.rows = BOARD_MODES[patch.mode].rows;
  }
  if (typeof patch.turnTimerSec === 'number') {
    const allowed = [0, 60, 90, 120];
    if (allowed.includes(patch.turnTimerSec)) {
      room.settings.turnTimerSec = patch.turnTimerSec;
    }
  }
  if (typeof patch.enableReflector === 'boolean') room.settings.enableReflector = patch.enableReflector;
  if (typeof patch.enableBomb === 'boolean') room.settings.enableBomb = patch.enableBomb;
  if (typeof patch.enableShield === 'boolean') room.settings.enableShield = patch.enableShield;
  if (patch.wordPack) room.settings.wordPack = patch.wordPack;
  if (Array.isArray(patch.customWords)) {
    room.settings.customWords = dedupeWords(patch.customWords);
  }
  if (patch.startingTeamSetting === 'random' || patch.startingTeamSetting === 'red' || patch.startingTeamSetting === 'blue') {
    room.settings.startingTeamSetting = patch.startingTeamSetting;
  }

  room.lastActivityAt = now;
  return { ok: true };
}

export function assignTeam(
  room: ServerRoom,
  actorId: string,
  targetPlayerId: string,
  team: PlayerTeam,
  now = Date.now()
): ActionResult {
  const actor = room.players.get(actorId);
  if (!actor) {
    return { ok: false, errorAr: 'اللاعب غير موجود', errorEn: 'Player not found' };
  }
  const isSelf = actorId === targetPlayerId;
  if (!actor.isHost) {
    if (!isSelf) {
      return {
        ok: false,
        errorCode: 'not_host',
        errorAr: 'هذا الإجراء متاح لمنشئ الغرفة (الهوست) فقط',
        errorEn: 'Only the host can move other players',
      };
    }
    if (room.phase !== 'lobby') {
      return {
        ok: false,
        errorCode: 'wrong_phase',
        errorAr: 'لا يمكن تغيير الفريق أثناء الجولة',
        errorEn: 'Cannot change teams during an active round',
      };
    }
  }

  const target = room.players.get(targetPlayerId);
  if (!target) {
    return { ok: false, errorAr: 'اللاعب غير موجود', errorEn: 'Player not found' };
  }

  if (target.team !== team) {
    target.team = team;
    target.isLeader = false;
  }

  room.lastActivityAt = now;
  return { ok: true, leaderMapChanged: true };
}

export function assignLeader(
  room: ServerRoom,
  actorId: string,
  targetPlayerId: string,
  team: Team,
  now = Date.now()
): ActionResult {
  const actor = room.players.get(actorId);
  if (!actor) {
    return { ok: false, errorAr: 'اللاعب غير موجود', errorEn: 'Player not found' };
  }
  const isSelf = actorId === targetPlayerId;
  if (!actor.isHost) {
    if (!isSelf) {
      return {
        ok: false,
        errorCode: 'not_host',
        errorAr: 'هذا الإجراء متاح لمنشئ الغرفة (الهوست) فقط',
        errorEn: 'Only the host can assign other players as Spymaster',
      };
    }
    if (room.phase !== 'lobby') {
      return {
        ok: false,
        errorCode: 'wrong_phase',
        errorAr: 'لا يمكن تغيير القائد أثناء الجولة',
        errorEn: 'Cannot change Spymaster during an active round',
      };
    }
  }

  const target = room.players.get(targetPlayerId);
  if (!target) {
    return { ok: false, errorAr: 'اللاعب غير موجود', errorEn: 'Player not found' };
  }

  // Non-host can only claim Spymaster if the team doesn't already have another leader
  if (!actor.isHost) {
    const existingLeader = Array.from(room.players.values()).find(
      (p) => p.team === team && p.isLeader && p.id !== target.id
    );
    if (existingLeader) {
      return {
        ok: false,
        errorCode: 'leader_taken',
        errorAr: 'يوجد قائد لهذا الفريق بالفعل (يمكن للهوست تغييره)',
        errorEn: 'This team already has a Spymaster (host can reassign)',
      };
    }
  }

  for (const p of room.players.values()) {
    if (p.team === team && p.isLeader) {
      p.isLeader = false;
    }
  }

  target.team = team;
  target.isLeader = true;
  room.lastActivityAt = now;
  return { ok: true, leaderMapChanged: true };
}

export function resignLeader(
  room: ServerRoom,
  actorId: string,
  targetPlayerId: string,
  now = Date.now()
): ActionResult {
  const actor = room.players.get(actorId);
  if (!actor) {
    return { ok: false, errorAr: 'اللاعب غير موجود', errorEn: 'Player not found' };
  }
  const isSelf = actorId === targetPlayerId;
  if (!actor.isHost) {
    if (!isSelf) {
      return {
        ok: false,
        errorCode: 'not_host',
        errorAr: 'هذا الإجراء متاح لمنشئ الغرفة (الهوست) فقط',
        errorEn: 'Only the host can remove another Spymaster',
      };
    }
    if (room.phase !== 'lobby') {
      return {
        ok: false,
        errorCode: 'wrong_phase',
        errorAr: 'لا يمكن ترك القيادة أثناء الجولة',
        errorEn: 'Cannot step down during an active round',
      };
    }
  }

  const target = room.players.get(targetPlayerId);
  if (!target) {
    return { ok: false, errorAr: 'اللاعب غير موجود', errorEn: 'Player not found' };
  }

  target.isLeader = false;
  room.lastActivityAt = now;
  return { ok: true, leaderMapChanged: true };
}

export function randomizeTeams(room: ServerRoom, hostId: string, now = Date.now(), rng = Math.random): ActionResult {
  const auth = requireHost(room, hostId);
  if (!auth.ok) return auth;

  const connectedPlayers = shuffle(
    Array.from(room.players.values()).filter((p) => p.connected),
    rng
  );

  // Also include disconnected players who are already in teams? Keep them unchanged or assign all.
  connectedPlayers.forEach((p, idx) => {
    p.team = idx % 2 === 0 ? 'red' : 'blue';
    p.isLeader = false;
  });

  room.lastActivityAt = now;
  return { ok: true, leaderMapChanged: true };
}

export function randomizeLeaders(room: ServerRoom, hostId: string, now = Date.now(), rng = Math.random): ActionResult {
  const auth = requireHost(room, hostId);
  if (!auth.ok) return auth;

  const reds = shuffle(
    Array.from(room.players.values()).filter((p) => p.team === 'red' && p.connected),
    rng
  );
  const blues = shuffle(
    Array.from(room.players.values()).filter((p) => p.team === 'blue' && p.connected),
    rng
  );

  if (reds.length === 0 || blues.length === 0) {
    return {
      ok: false,
      errorAr: 'يجب وجود لاعب واحد على الأقل في كل فريق لاختيار القائدين عشوائياً',
      errorEn: 'Need at least one connected player in each team to randomize leaders',
    };
  }

  for (const p of room.players.values()) {
    p.isLeader = false;
  }
  reds[0].isLeader = true;
  blues[0].isLeader = true;

  room.lastActivityAt = now;
  return { ok: true, leaderMapChanged: true };
}

export function generateBoard(
  mode: GameMode,
  startingTeam: Team,
  enableBomb: boolean,
  enableReflector: boolean,
  wordPool: string[],
  rng: () => number = Math.random
): ServerCard[] {
  const cfg = BOARD_MODES[mode];
  const counts = getBoardCounts(mode, startingTeam, enableBomb, enableReflector);
  const uniqueWords = dedupeWords(wordPool);

  if (uniqueWords.length < cfg.total) {
    throw new Error(`Not enough unique words: need ${cfg.total}, got ${uniqueWords.length}`);
  }

  const chosenWords = shuffle(uniqueWords, rng).slice(0, cfg.total);
  const types: CardType[] = [
    ...Array<CardType>(counts.red).fill('red'),
    ...Array<CardType>(counts.blue).fill('blue'),
    ...Array<CardType>(counts.bombs).fill('bomb'),
    ...Array<CardType>(counts.reflectors).fill('reflector'),
    ...Array<CardType>(counts.neutral).fill('neutral'),
  ];

  const shuffledTypes = shuffle(types, rng);

  return chosenWords.map((word, index) => ({
    index,
    word,
    secretType: shuffledTypes[index],
    revealed: false,
    wasReflectorReplaced: false,
    reflectedFlip: false,
    revealedAt: null,
    swappedAt: null,
  }));
}

export function startGame(
  room: ServerRoom,
  hostId: string,
  options?: { now?: number; rng?: () => number; wordPoolOverride?: string[] }
): ActionResult {
  const now = options?.now ?? Date.now();
  const rng = options?.rng ?? Math.random;

  const auth = requireHost(room, hostId);
  if (!auth.ok) return auth;

  const redLeader = Array.from(room.players.values()).find((p) => p.team === 'red' && p.isLeader);
  const blueLeader = Array.from(room.players.values()).find((p) => p.team === 'blue' && p.isLeader);

  if (!redLeader || !blueLeader) {
    return {
      ok: false,
      errorCode: 'missing_leaders',
      errorAr: 'يجب اختيار قائد (Spymaster) واحد لكل فريق قبل بدء اللعبة',
      errorEn: 'Must assign one Spymaster per team before starting',
    };
  }

  const cfg = BOARD_MODES[room.settings.mode];
  const wordPool =
    options?.wordPoolOverride ??
    loadWordPack(
      room.settings.wordPack,
      room.settings.wordPack === 'custom' ? parseCustomWords(room.settings.customWords.join('\n')) : []
    );

  if (dedupeWords(wordPool).length < cfg.total) {
    return {
      ok: false,
      errorCode: 'insufficient_words',
      errorAr: `عدد الكلمات غير كافٍ: الوضع يحتاج ${cfg.total} كلمة فريدة على الأقل`,
      errorEn: `Not enough unique words: need at least ${cfg.total} words for this mode`,
    };
  }

  const startingTeam: Team =
    room.settings.startingTeamSetting === 'random'
      ? rng() < 0.5
        ? 'red'
        : 'blue'
      : room.settings.startingTeamSetting;

  room.board = generateBoard(
    room.settings.mode,
    startingTeam,
    room.settings.enableBomb,
    room.settings.enableReflector,
    wordPool,
    rng
  );
  room.cols = cfg.cols;
  room.rows = cfg.rows;
  room.startingTeam = startingTeam;
  room.currentTurn = startingTeam;
  room.turnNumber = 1;
  room.phase = 'clue';
  room.currentClue = null;
  room.guessesRemaining = null;
  room.clueHistory = [];
  room.events = [];
  room.pendingReflect = null;
  room.bombsRevealed = 0;
  room.bombChoice = null;
  room.winner = null;
  room.winReason = null;
  room.teamStats = {
    red: emptyTeamStats(),
    blue: emptyTeamStats(),
  };
  room.lastSwappedIndex = null;
  room.lastSwappedAt = null;
  room.roundNumber += 1;
  room.turnEndsAt = room.settings.turnTimerSec > 0 ? now + room.settings.turnTimerSec * 1000 : null;
  room.lastActivityAt = now;

  const ev = pushEvent(room, { type: 'game_start', team: startingTeam }, now);

  return { ok: true, leaderMapChanged: true, emittedEvents: [ev] };
}

export function returnToLobby(room: ServerRoom, hostId: string, now = Date.now()): ActionResult {
  const auth = requireHost(room, hostId);
  if (!auth.ok) return auth;

  room.phase = 'lobby';
  room.board = [];
  room.currentClue = null;
  room.guessesRemaining = null;
  room.pendingReflect = null;
  room.bombChoice = null;
  room.turnEndsAt = null;
  room.winner = null;
  room.winReason = null;
  room.bombsRevealed = 0;
  room.lastSwappedIndex = null;
  room.lastSwappedAt = null;
  room.lastActivityAt = now;
  return { ok: true, leaderMapChanged: true };
}

function advanceTurn(room: ServerRoom, nextTeam: Team, now: number): void {
  room.currentTurn = nextTeam;
  room.turnNumber += 1;
  room.phase = 'clue';
  room.currentClue = null;
  room.guessesRemaining = null;
  room.pendingReflect = null;
  room.bombChoice = null;
  room.teamStats.red.streak = 0;
  room.teamStats.blue.streak = 0;
  room.turnEndsAt = room.settings.turnTimerSec > 0 ? now + room.settings.turnTimerSec * 1000 : null;
}

function countRemainingByType(room: ServerRoom, type: CardType): number {
  let count = 0;
  for (const c of room.board) {
    if (!c.revealed && c.secretType === type) count += 1;
  }
  return count;
}

function countTotalByType(room: ServerRoom, type: CardType): number {
  let count = 0;
  for (const c of room.board) {
    if (c.secretType === type) count += 1;
  }
  return count;
}

function countRevealedByType(room: ServerRoom, type: CardType): number {
  let count = 0;
  for (const c of room.board) {
    if (c.revealed && c.secretType === type) count += 1;
  }
  return count;
}

function checkWin(room: ServerRoom, now: number, emitted: GameEventLog[]): boolean {
  const redRem = countRemainingByType(room, 'red');
  const blueRem = countRemainingByType(room, 'blue');

  if (redRem === 0 && blueRem === 0) {
    // Edge case (shouldn't happen normally): active team wins
    room.winner = room.currentTurn;
    room.winReason = 'all_revealed';
    room.phase = 'finished';
    room.turnEndsAt = null;
    room.bombChoice = null;
    room.pendingReflect = null;
    emitted.push(pushEvent(room, { type: 'win', team: room.winner, reason: 'all_revealed' }, now));
    return true;
  }
  if (redRem === 0) {
    room.winner = 'red';
    room.winReason = 'all_revealed';
    room.phase = 'finished';
    room.turnEndsAt = null;
    room.bombChoice = null;
    room.pendingReflect = null;
    emitted.push(pushEvent(room, { type: 'win', team: 'red', reason: 'all_revealed' }, now));
    return true;
  }
  if (blueRem === 0) {
    room.winner = 'blue';
    room.winReason = 'all_revealed';
    room.phase = 'finished';
    room.turnEndsAt = null;
    room.bombChoice = null;
    room.pendingReflect = null;
    emitted.push(pushEvent(room, { type: 'win', team: 'blue', reason: 'all_revealed' }, now));
    return true;
  }
  return false;
}

export function submitClue(
  room: ServerRoom,
  playerId: string,
  word: string,
  number: number,
  isUnlimited = false,
  now = Date.now()
): ActionResult {
  const player = room.players.get(playerId);
  if (!player) return { ok: false, errorAr: 'اللاعب غير موجود', errorEn: 'Player not found' };

  if (room.phase !== 'clue') {
    return {
      ok: false,
      errorCode: 'wrong_phase',
      errorAr: 'ليس وقت إرسال التلميح الآن',
      errorEn: 'Not in the clue phase right now',
    };
  }
  if (player.team !== room.currentTurn || !player.isLeader) {
    return {
      ok: false,
      errorCode: 'not_active_leader',
      errorAr: 'فقط قائد الفريق صاحب الدور يمكنه إرسال التلميح',
      errorEn: 'Only the active team Spymaster can submit a clue',
    };
  }

  const unrevealedWords = room.board.filter((c) => !c.revealed).map((c) => c.word);
  const check = validateClue(word, number, unrevealedWords);
  if (!check.valid) {
    return {
      ok: false,
      errorCode: check.errorCode,
      errorAr: check.messageAr,
      errorEn: check.messageEn,
    };
  }

  const cleanWord = word.trim();
  const clueEntry: ClueEntry = {
    id: makeId('cl'),
    team: room.currentTurn,
    word: cleanWord,
    number,
    isUnlimited: Boolean(isUnlimited),
    submittedBy: player.nickname,
    timestamp: now,
    roundTurn: room.turnNumber,
  };

  room.currentClue = clueEntry;
  room.clueHistory.unshift(clueEntry);
  room.phase = 'guess';
  room.pendingReflect = null;
  room.teamStats[room.currentTurn].streak = 0;
  room.guessesRemaining = isUnlimited ? null : number + 1;
  room.turnEndsAt = room.settings.turnTimerSec > 0 ? now + room.settings.turnTimerSec * 1000 : null;
  room.lastActivityAt = now;

  const ev = pushEvent(
    room,
    {
      type: 'clue',
      team: room.currentTurn,
      word: cleanWord,
      number,
      player: player.nickname,
    },
    now
  );

  return { ok: true, emittedEvents: [ev] };
}

export function guessCard(
  room: ServerRoom,
  playerId: string,
  cardIndex: number,
  now = Date.now()
): ActionResult {
  const player = room.players.get(playerId);
  if (!player) return { ok: false, errorAr: 'اللاعب غير موجود', errorEn: 'Player not found' };

  if (room.phase !== 'guess') {
    return {
      ok: false,
      errorCode: 'wrong_phase',
      errorAr: 'انتظر تلميح القائد أولاً',
      errorEn: 'Wait for your Spymaster clue first',
    };
  }
  if (player.team !== room.currentTurn) {
    return {
      ok: false,
      errorCode: 'not_your_turn',
      errorAr: 'ليس دور فريقك الآن',
      errorEn: 'It is not your team turn',
    };
  }
  if (player.isLeader) {
    return {
      ok: false,
      errorCode: 'leader_cannot_guess',
      errorAr: 'القائد لا يمكنه التخمين',
      errorEn: 'Spymasters cannot guess cards',
    };
  }

  const card = room.board[cardIndex];
  if (!card) {
    return { ok: false, errorAr: 'كارت غير صالح', errorEn: 'Invalid card index' };
  }
  if (card.revealed) {
    // Gracefully ignore duplicate clicks / race conditions
    return {
      ok: false,
      errorCode: 'already_revealed',
      errorAr: 'هذا الكارت مكشوف بالفعل',
      errorEn: 'Card is already revealed',
    };
  }

  const T = room.currentTurn;
  const O = getOpponentTeam(T);
  const emitted: GameEventLog[] = [];
  let leaderMapChanged = false;
  const wasReflectPending = room.pendingReflect === T;

  const consumeGuessOrEndTurn = () => {
    if (room.guessesRemaining !== null) {
      room.guessesRemaining -= 1;
      if (room.guessesRemaining <= 0) {
        emitted.push(pushEvent(room, { type: 'turn_end', team: T, reason: 'guesses_exhausted' }, now));
        advanceTurn(room, O, now);
      }
    }
  };

  room.lastActivityAt = now;

  // --- CASE 1: BOMB ---
  if (card.secretType === 'bomb') {
    card.revealed = true;
    card.revealedAt = now;
    room.bombsRevealed += 1;
    room.teamStats[T].bombsHit += 1;
    room.teamStats[T].streak = 0;
    room.pendingReflect = null;

    // Big mode, SECOND bomb = INSTANT LOSS (Shield does NOT protect)
    if (room.settings.mode === 'big' && room.bombsRevealed >= 2) {
      room.winner = O;
      room.winReason = 'second_bomb';
      room.phase = 'finished';
      room.turnEndsAt = null;
      room.bombChoice = null;
      emitted.push(pushEvent(room, { type: 'bomb_instant_loss', team: T, targetTeam: O, word: card.word, player: player.nickname }, now));
      emitted.push(pushEvent(room, { type: 'win', team: O, reason: 'second_bomb' }, now));
      return { ok: true, leaderMapChanged: true, emittedEvents: emitted };
    }

    // Normal bomb (or 1st bomb in Big mode)
    if (room.settings.enableShield && room.teamStats[T].shields > 0) {
      room.teamStats[T].shields -= 1;
      room.teamStats[T].shieldsUsed += 1;
      emitted.push(pushEvent(room, { type: 'bomb_shield_saved', team: T, word: card.word, player: player.nickname }, now));
      consumeGuessOrEndTurn();
      return { ok: true, leaderMapChanged: true, emittedEvents: emitted };
    }

    // No shield: turn ends immediately
    room.turnEndsAt = null;
    const oppRemaining = countRemainingByType(room, O);
    if (oppRemaining <= 1) {
      // Safety rule: if opponent has exactly 1 card left unrevealed, do NOT reveal it
      emitted.push(pushEvent(room, { type: 'bomb_penalty_safety', team: T, targetTeam: O, word: card.word, player: player.nickname }, now));
      advanceTurn(room, O, now);
      return { ok: true, leaderMapChanged: true, emittedEvents: emitted };
    }

    // Opponent Spymaster picks one of their own unrevealed cards (10s timer)
    room.phase = 'bomb_choice';
    room.bombChoice = {
      choosingTeam: O,
      triggeredBy: T,
      endsAt: now + GAME_CONFIG.BOMB_CHOICE_TIMEOUT_MS,
    };
    emitted.push(pushEvent(room, { type: 'bomb_penalty_start', team: T, targetTeam: O, word: card.word, player: player.nickname }, now));
    return { ok: true, leaderMapChanged: true, emittedEvents: emitted };
  }

  // --- CASE 2: REFLECTOR ---
  if (card.secretType === 'reflector') {
    room.teamStats[T].reflectorsHit += 1;
    // Reflector card's position is replaced by a NEW HIDDEN card with opponent team's (O) color
    card.revealed = false;
    card.secretType = O;
    card.wasReflectorReplaced = true;
    card.swappedAt = now;
    room.lastSwappedIndex = card.index;
    room.lastSwappedAt = now;
    leaderMapChanged = true;

    if (room.settings.enableShield && room.teamStats[T].shields > 0) {
      // Shield cancels the reflection effect and is consumed (card still replaced!)
      room.teamStats[T].shields -= 1;
      room.teamStats[T].shieldsUsed += 1;
      room.pendingReflect = null;
      emitted.push(
        pushEvent(
          room,
          { type: 'reflector_shield_saved', team: T, targetTeam: O, word: card.word, player: player.nickname },
          now
        )
      );
    } else {
      // Turn continues; pendingReflect stays/sets to T for the next guess (no chains)
      room.pendingReflect = T;
      emitted.push(
        pushEvent(
          room,
          { type: 'reflector_triggered', team: T, targetTeam: O, word: card.word, player: player.nickname },
          now
        )
      );
    }

    consumeGuessOrEndTurn();
    return { ok: true, leaderMapChanged, emittedEvents: emitted };
  }

  // --- CASE 3: OWN-TEAM CARD ---
  if (card.secretType === T) {
    if (wasReflectPending) {
      room.pendingReflect = null;

      // Shield protects against reflector effect!
      if (room.settings.enableShield && room.teamStats[T].shields > 0) {
        room.teamStats[T].shields -= 1;
        room.teamStats[T].shieldsUsed += 1;
        card.revealed = true;
        card.revealedAt = now;
        room.teamStats[T].correctGuesses += 1;
        room.teamStats[T].streak += 1;
        emitted.push(
          pushEvent(room, { type: 'reflector_shield_saved', team: T, word: card.word, player: player.nickname }, now)
        );
        if (checkWin(room, now, emitted)) {
          return { ok: true, leaderMapChanged: true, emittedEvents: emitted };
        }
        consumeGuessOrEndTurn();
        return { ok: true, leaderMapChanged: true, emittedEvents: emitted };
      }

      // Reflected! Counts for opponent O, turn ends, streak resets
      card.secretType = O;
      card.revealed = true;
      card.reflectedFlip = true;
      card.revealedAt = now;
      room.teamStats[T].wrongGuesses += 1;
      room.teamStats[T].streak = 0;
      emitted.push(
        pushEvent(room, { type: 'reflector_reflected', team: T, targetTeam: O, word: card.word, player: player.nickname }, now)
      );
      if (checkWin(room, now, emitted)) {
        return { ok: true, leaderMapChanged: true, emittedEvents: emitted };
      }
      advanceTurn(room, O, now);
      return { ok: true, leaderMapChanged: true, emittedEvents: emitted };
    }

    // Normal own-team correct guess
    card.revealed = true;
    card.revealedAt = now;
    room.teamStats[T].correctGuesses += 1;
    room.teamStats[T].streak += 1;
    emitted.push(pushEvent(room, { type: 'reveal_own', team: T, word: card.word, player: player.nickname }, now));

    // Shield earning: 2 correct own-team guesses in a row in same turn (max 1 stored)
    if (
      room.settings.enableShield &&
      room.teamStats[T].streak >= GAME_CONFIG.STREAK_FOR_SHIELD &&
      room.teamStats[T].shields < GAME_CONFIG.MAX_SHIELDS_PER_TEAM
    ) {
      room.teamStats[T].shields = 1;
      room.teamStats[T].shieldsEarned += 1;
      room.teamStats[T].streak = 0;
      emitted.push(pushEvent(room, { type: 'shield_earned', team: T }, now));
    }

    if (checkWin(room, now, emitted)) {
      return { ok: true, leaderMapChanged: false, emittedEvents: emitted };
    }
    consumeGuessOrEndTurn();
    return { ok: true, leaderMapChanged: false, emittedEvents: emitted };
  }

  // --- CASE 4: OPPONENT CARD ---
  if (card.secretType === O) {
    room.pendingReflect = null;
    card.revealed = true;
    card.revealedAt = now;
    room.teamStats[T].wrongGuesses += 1;
    room.teamStats[T].streak = 0;
    emitted.push(
      pushEvent(room, { type: 'reveal_opponent', team: T, targetTeam: O, word: card.word, player: player.nickname }, now)
    );

    if (checkWin(room, now, emitted)) {
      return { ok: true, leaderMapChanged: false, emittedEvents: emitted };
    }

    if (room.settings.enableShield && room.teamStats[T].shields > 0) {
      room.teamStats[T].shields -= 1;
      room.teamStats[T].shieldsUsed += 1;
      emitted.push(pushEvent(room, { type: 'shield_used', team: T, word: card.word }, now));
      consumeGuessOrEndTurn();
    } else {
      advanceTurn(room, O, now);
    }
    return { ok: true, leaderMapChanged: false, emittedEvents: emitted };
  }

  // --- CASE 5: NEUTRAL CARD ---
  room.pendingReflect = null;
  card.revealed = true;
  card.revealedAt = now;
  room.teamStats[T].wrongGuesses += 1;
  room.teamStats[T].streak = 0;
  emitted.push(pushEvent(room, { type: 'reveal_neutral', team: T, word: card.word, player: player.nickname }, now));

  if (room.settings.enableShield && room.teamStats[T].shields > 0) {
    room.teamStats[T].shields -= 1;
    room.teamStats[T].shieldsUsed += 1;
    emitted.push(pushEvent(room, { type: 'shield_used', team: T, word: card.word }, now));
    consumeGuessOrEndTurn();
  } else {
    advanceTurn(room, O, now);
  }
  return { ok: true, leaderMapChanged: false, emittedEvents: emitted };
}

export function chooseBombPenaltyCard(
  room: ServerRoom,
  playerId: string | null,
  cardIndex: number | null,
  options?: { isTimeout?: boolean; now?: number; rng?: () => number }
): ActionResult {
  const now = options?.now ?? Date.now();
  const rng = options?.rng ?? Math.random;

  if (room.phase !== 'bomb_choice' || !room.bombChoice) {
    return {
      ok: false,
      errorCode: 'wrong_phase',
      errorAr: 'لا يوجد اختيار قنبلة حالياً',
      errorEn: 'No active bomb penalty choice right now',
    };
  }

  const choosingTeam = room.bombChoice.choosingTeam;
  let actorNickname: string | undefined;

  if (!options?.isTimeout) {
    if (!playerId) return { ok: false, errorAr: 'غير مصرح', errorEn: 'Unauthorized' };
    const player = room.players.get(playerId);
    if (!player || player.team !== choosingTeam || !player.isLeader) {
      return {
        ok: false,
        errorCode: 'not_choosing_leader',
        errorAr: 'فقط قائد الفريق الخصم يمكنه اختيار الكارت',
        errorEn: 'Only the opponent Spymaster can choose the bonus card',
      };
    }
    actorNickname = player.nickname;
  }

  const candidates = room.board.filter((c) => !c.revealed && c.secretType === choosingTeam);
  if (candidates.length === 0) {
    advanceTurn(room, choosingTeam, now);
    return { ok: true, emittedEvents: [] };
  }

  let chosen: ServerCard | undefined;
  if (options?.isTimeout || cardIndex === null) {
    chosen = candidates[Math.floor(rng() * candidates.length)];
  } else {
    chosen = room.board[cardIndex];
    if (!chosen || chosen.revealed || chosen.secretType !== choosingTeam) {
      return {
        ok: false,
        errorCode: 'invalid_bomb_pick',
        errorAr: 'اختر كارت غير مكشوف من لون فريقك فقط',
        errorEn: 'Pick an unrevealed card belonging to your own team',
      };
    }
  }

  chosen.revealed = true;
  chosen.revealedAt = now;
  const emitted: GameEventLog[] = [];
  emitted.push(
    pushEvent(
      room,
      {
        type: 'bomb_penalty_pick',
        team: choosingTeam,
        word: chosen.word,
        player: actorNickname,
        reason: options?.isTimeout ? 'timeout' : 'leader_choice',
      },
      now
    )
  );

  room.lastActivityAt = now;

  if (checkWin(room, now, emitted)) {
    return { ok: true, leaderMapChanged: true, emittedEvents: emitted };
  }

  advanceTurn(room, choosingTeam, now);
  return { ok: true, leaderMapChanged: true, emittedEvents: emitted };
}

export function endTurn(room: ServerRoom, playerId: string, now = Date.now()): ActionResult {
  const player = room.players.get(playerId);
  if (!player) return { ok: false, errorAr: 'اللاعب غير موجود', errorEn: 'Player not found' };

  if (room.phase !== 'guess') {
    return {
      ok: false,
      errorCode: 'wrong_phase',
      errorAr: 'لا يمكن إنهاء الدور الآن',
      errorEn: 'Cannot end turn right now',
    };
  }
  if (player.team !== room.currentTurn) {
    return {
      ok: false,
      errorCode: 'not_your_turn',
      errorAr: 'فقط أعضاء الفريق صاحب الدور يمكنهم إنهاء الدور',
      errorEn: 'Only active team members can end the turn',
    };
  }

  const T = room.currentTurn;
  const O = getOpponentTeam(T);
  const ev = pushEvent(room, { type: 'turn_end', team: T, player: player.nickname, reason: 'manual' }, now);
  advanceTurn(room, O, now);
  room.lastActivityAt = now;

  return { ok: true, emittedEvents: [ev] };
}

export function tickTimers(room: ServerRoom, now = Date.now()): { changed: boolean; emittedEvents: GameEventLog[] } {
  const emitted: GameEventLog[] = [];

  if (room.phase === 'bomb_choice' && room.bombChoice && now >= room.bombChoice.endsAt) {
    const res = chooseBombPenaltyCard(room, null, null, { isTimeout: true, now });
    if (res.ok && res.emittedEvents) {
      return { changed: true, emittedEvents: res.emittedEvents };
    }
  }

  if ((room.phase === 'clue' || room.phase === 'guess') && room.turnEndsAt !== null && now >= room.turnEndsAt) {
    const T = room.currentTurn;
    const O = getOpponentTeam(T);
    emitted.push(pushEvent(room, { type: 'timer_expired', team: T }, now));
    advanceTurn(room, O, now);
    return { changed: true, emittedEvents: emitted };
  }

  return { changed: false, emittedEvents: emitted };
}

export function buildPublicStats(room: ServerRoom): TeamStats {
  return {
    red: {
      remaining: countRemainingByType(room, 'red'),
      targetTotal: countTotalByType(room, 'red'),
      revealed: countRevealedByType(room, 'red'),
      ...room.teamStats.red,
    },
    blue: {
      remaining: countRemainingByType(room, 'blue'),
      targetTotal: countTotalByType(room, 'blue'),
      revealed: countRevealedByType(room, 'blue'),
      ...room.teamStats.blue,
    },
  };
}

export function serializePublicState(room: ServerRoom): PublicRoomState {
  const revealAll = room.phase === 'finished';

  const board: PublicCard[] = room.board.map((c) => ({
    index: c.index,
    word: c.word,
    revealed: c.revealed,
    revealedType: c.revealed || revealAll ? c.secretType : null,
    wasReflectorReplaced: c.wasReflectorReplaced,
    reflectedFlip: c.reflectedFlip,
    revealedAt: c.revealedAt,
  }));

  const players: PublicPlayer[] = Array.from(room.players.values())
    .sort((a, b) => a.joinedAt - b.joinedAt)
    .map((p) => ({
      id: p.id,
      nickname: p.nickname,
      team: p.team,
      isLeader: p.isLeader,
      isHost: p.isHost,
      connected: p.connected,
      disconnectedAt: p.disconnectedAt,
    }));

  return {
    code: room.code,
    phase: room.phase,
    settings: {
      ...room.settings,
      customWords: [...room.settings.customWords],
    },
    players,
    startingTeam: room.startingTeam,
    currentTurn: room.currentTurn,
    turnNumber: room.turnNumber,
    board,
    cols: room.cols,
    rows: room.rows,
    currentClue: room.currentClue,
    guessesRemaining: room.guessesRemaining,
    clueHistory: room.clueHistory,
    events: room.events.slice(-60),
    pendingReflect: room.pendingReflect,
    bombsRevealed: room.bombsRevealed,
    bombChoice: room.bombChoice ? { ...room.bombChoice } : null,
    turnEndsAt: room.turnEndsAt,
    winner: room.winner,
    winReason: room.winReason,
    stats: buildPublicStats(room),
    roundNumber: room.roundNumber,
    guessMode: 'instant',
    createdAt: room.createdAt,
  };
}

export function serializeLeaderMap(room: ServerRoom): LeaderMapPayload {
  return {
    roomCode: room.code,
    cards: room.board.map((c) => ({
      index: c.index,
      secretType: c.secretType,
      swappedAt: c.swappedAt,
    })),
    lastSwappedIndex: room.lastSwappedIndex,
    lastSwappedAt: room.lastSwappedAt,
  };
}
