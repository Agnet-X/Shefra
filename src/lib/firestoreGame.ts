import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  BOARD_MODES,
  DEFAULT_LOBBY_SETTINGS,
  GAME_CONFIG,
  getBoardCounts,
  getOpponentTeam,
  type CardType,
  type ClueEntry,
  type GameEventLog,
  type LeaderCardInfo,
  type LeaderMapPayload,
  type LobbySettings,
  type PlayerTeam,
  type PublicCard,
  type PublicPlayer,
  type PublicRoomState,
  type Team,
  type TeamStats,
} from '../../shared/gameTypes.ts';
import {
  normalizeText,
  parseCustomWords,
  sanitizeNickname,
  validateClue,
} from '../../shared/clueValidation.ts';
import { db, handleFirestoreError, OperationType } from './firebase.ts';
import { getClientWordPack } from './wordlists.ts';

interface TeamRuntimeStats {
  shields: number;
  streak: number;
  correctGuesses: number;
  wrongGuesses: number;
  shieldsEarned: number;
  shieldsUsed: number;
  bombsHit: number;
  reflectorsHit: number;
}

interface FirestoreRoomDoc {
  code: string;
  hostUid: string;
  phase: PublicRoomState['phase'];
  settings: LobbySettings;
  startingTeam: Team;
  currentTurn: Team;
  turnNumber: number;
  cols: number;
  rows: number;
  board: PublicCard[];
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
  stats: TeamStats;
  roundNumber: number;
  redLeaderUid: string | null;
  blueLeaderUid: string | null;
}

interface FirestorePlayerDoc {
  id: string;
  uid: string;
  roomCode: string;
  nickname: string;
  team: PlayerTeam;
  isLeader: boolean;
  isHost: boolean;
  connected: boolean;
}

interface FirestoreSecretMapDoc {
  roomCode: string;
  cards: LeaderCardInfo[];
  lastSwappedIndex: number | null;
  lastSwappedAt: number | null;
}

export interface ActionFeedback {
  ok: boolean;
  errorAr?: string;
  errorEn?: string;
}

function makeId(prefix = 'id'): string {
  return `${prefix}_${Math.random().toString(36).slice(2, 10)}${Date.now().toString(36).slice(-4)}`;
}

function generateRoomCode(): string {
  const alphabet = GAME_CONFIG.ROOM_CODE_ALPHABET;
  let code = '';
  for (let i = 0; i < GAME_CONFIG.ROOM_CODE_LENGTH; i++) {
    code += alphabet[Math.floor(Math.random() * alphabet.length)];
  }
  return code;
}

function shuffle<T>(items: T[]): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

function emptyRuntimeStats(): TeamRuntimeStats {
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

function computeStats(
  board: PublicCard[],
  secretCards: LeaderCardInfo[],
  teamStats: Record<Team, TeamRuntimeStats>
): TeamStats {
  const count = (team: Team) => {
    let remaining = 0;
    let targetTotal = 0;
    let revealed = 0;
    for (let i = 0; i < secretCards.length; i++) {
      if (secretCards[i].secretType === team) {
        targetTotal += 1;
        if (board[i]?.revealed) revealed += 1;
        else remaining += 1;
      }
    }
    return {
      remaining,
      targetTotal,
      revealed,
      ...teamStats[team],
    };
  };

  return {
    red: count('red'),
    blue: count('blue'),
  };
}

function appendEvent(events: GameEventLog[], event: Omit<GameEventLog, 'id' | 'timestamp'>): GameEventLog[] {
  const entry: GameEventLog = {
    ...event,
    id: makeId('ev'),
    timestamp: Date.now(),
  };
  const next = [...events, entry];
  return next.length > 60 ? next.slice(-60) : next;
}

function advanceTurnState(room: FirestoreRoomDoc, nextTeam: Team, now: number): void {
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

function checkWin(
  room: FirestoreRoomDoc,
  secretCards: LeaderCardInfo[],
  now: number
): boolean {
  const stats = computeStats(room.board, secretCards, room.teamStats);
  room.stats = stats;

  const revealAllCards = () => {
    room.board = room.board.map((c, idx) => ({
      ...c,
      revealedType: secretCards[idx]?.secretType ?? c.revealedType,
    }));
  };

  if (stats.red.remaining === 0 && stats.blue.remaining === 0) {
    room.winner = room.currentTurn;
    room.winReason = 'all_revealed';
    room.phase = 'finished';
    room.turnEndsAt = null;
    room.bombChoice = null;
    room.pendingReflect = null;
    revealAllCards();
    room.events = appendEvent(room.events, { type: 'win', team: room.winner, reason: 'all_revealed' });
    return true;
  }
  if (stats.red.remaining === 0) {
    room.winner = 'red';
    room.winReason = 'all_revealed';
    room.phase = 'finished';
    room.turnEndsAt = null;
    room.bombChoice = null;
    room.pendingReflect = null;
    revealAllCards();
    room.events = appendEvent(room.events, { type: 'win', team: 'red', reason: 'all_revealed' });
    return true;
  }
  if (stats.blue.remaining === 0) {
    room.winner = 'blue';
    room.winReason = 'all_revealed';
    room.phase = 'finished';
    room.turnEndsAt = null;
    room.bombChoice = null;
    room.pendingReflect = null;
    revealAllCards();
    room.events = appendEvent(room.events, { type: 'win', team: 'blue', reason: 'all_revealed' });
    return true;
  }
  void now;
  return false;
}

function isUniqueNickname(players: FirestorePlayerDoc[], uid: string, nickname: string): boolean {
  const norm = normalizeText(nickname);
  return !players.some((p) => p.uid !== uid && normalizeText(p.nickname) === norm);
}

export async function createRoomFS(uid: string, rawNickname: string): Promise<{ code?: string } & ActionFeedback> {
  const nickCheck = sanitizeNickname(rawNickname);
  if (!nickCheck.valid) {
    return { ok: false, errorAr: nickCheck.errorAr, errorEn: nickCheck.errorEn };
  }

  let code = '';
  for (let attempt = 0; attempt < 8; attempt++) {
    const candidate = generateRoomCode();
    try {
      const snap = await getDoc(doc(db, 'rooms', candidate));
      if (!snap.exists()) {
        code = candidate;
        break;
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.GET, `rooms/${candidate}`);
    }
  }
  if (!code) {
    return { ok: false, errorAr: 'تعذر توليد كود غرفة جديد', errorEn: 'Could not generate a unique room code' };
  }

  const roomRef = doc(db, 'rooms', code);
  const playerRef = doc(db, 'rooms', code, 'players', uid);
  const initialStats = computeStats([], [], { red: emptyRuntimeStats(), blue: emptyRuntimeStats() });

  try {
    const batch = writeBatch(db);
    batch.set(roomRef, {
      code,
      hostUid: uid,
      phase: 'lobby',
      settings: { ...DEFAULT_LOBBY_SETTINGS, customWords: [] },
      startingTeam: 'red',
      currentTurn: 'red',
      turnNumber: 0,
      cols: BOARD_MODES.normal.cols,
      rows: BOARD_MODES.normal.rows,
      board: [],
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
        red: emptyRuntimeStats(),
        blue: emptyRuntimeStats(),
      },
      stats: initialStats,
      roundNumber: 0,
      redLeaderUid: null,
      blueLeaderUid: null,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    batch.set(playerRef, {
      id: uid,
      uid,
      roomCode: code,
      nickname: nickCheck.nickname,
      team: 'spectator',
      isLeader: false,
      isHost: true,
      connected: true,
      joinedAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
    return { ok: true, code };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `rooms/${code}`);
  }
}

export async function joinRoomFS(
  uid: string,
  rawCode: string,
  rawNickname: string
): Promise<{ code?: string; reconnected?: boolean } & ActionFeedback> {
  const code = rawCode.trim().toUpperCase();
  if (!/^[A-HJ-NP-Z2-9]{5}$/.test(code)) {
    return { ok: false, errorAr: 'كود الغرفة غير صحيح', errorEn: 'Invalid room code format' };
  }

  const nickCheck = sanitizeNickname(rawNickname);
  if (!nickCheck.valid) {
    return { ok: false, errorAr: nickCheck.errorAr, errorEn: nickCheck.errorEn };
  }

  const roomRef = doc(db, 'rooms', code);
  let roomSnap;
  try {
    roomSnap = await getDoc(roomRef);
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, `rooms/${code}`);
  }

  if (!roomSnap.exists()) {
    return { ok: false, errorAr: 'كود الغرفة غير صحيح أو انتهت صلاحيته', errorEn: 'Room code not found' };
  }

  const playerRef = doc(db, 'rooms', code, 'players', uid);
  let existingPlayer;
  try {
    existingPlayer = await getDoc(playerRef);
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, `rooms/${code}/players/${uid}`);
  }

  if (existingPlayer.exists()) {
    const existingData = existingPlayer.data() as FirestorePlayerDoc;
    const updatePayload: Record<string, unknown> = {
      connected: true,
      updatedAt: serverTimestamp(),
    };
    if (normalizeText(nickCheck.nickname) !== normalizeText(existingData.nickname)) {
      try {
        const q = query(
          collection(db, 'rooms', code, 'players'),
          where('roomCode', '==', code),
          limit(100)
        );
        const snap = await getDocs(q);
        const players = snap.docs.map((d) => d.data() as FirestorePlayerDoc);
        if (isUniqueNickname(players, uid, nickCheck.nickname)) {
          updatePayload.nickname = nickCheck.nickname;
        }
      } catch (error) {
        handleFirestoreError(error, OperationType.LIST, `rooms/${code}/players`);
      }
    }
    try {
      await updateDoc(playerRef, updatePayload);
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `rooms/${code}/players/${uid}`);
    }
    return { ok: true, code, reconnected: true };
  }

  // Create player record first (required by security rules before listing room players)
  const roomData = roomSnap.data() as FirestoreRoomDoc;
  try {
    await setDoc(playerRef, {
      id: uid,
      uid,
      roomCode: code,
      nickname: nickCheck.nickname,
      team: 'spectator',
      isLeader: false,
      isHost: roomData.hostUid === uid,
      connected: true,
      joinedAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `rooms/${code}/players/${uid}`);
  }

  // Verify nickname uniqueness inside room
  try {
    const q = query(
      collection(db, 'rooms', code, 'players'),
      where('roomCode', '==', code),
      limit(100)
    );
    const snap = await getDocs(q);
    const players = snap.docs.map((d) => d.data() as FirestorePlayerDoc);
    if (!isUniqueNickname(players, uid, nickCheck.nickname)) {
      await deleteDoc(playerRef);
      return {
        ok: false,
        errorAr: 'هذا الاسم مستخدم بالفعل داخل الغرفة',
        errorEn: 'This nickname is already taken in this room',
      };
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, `rooms/${code}/players`);
  }

  return { ok: true, code, reconnected: false };
}

export async function leaveRoomFS(code: string, uid: string): Promise<void> {
  const roomRef = doc(db, 'rooms', code);
  const playerRef = doc(db, 'rooms', code, 'players', uid);

  try {
    const roomSnap = await getDoc(roomRef);
    if (!roomSnap.exists()) return;
    const roomData = roomSnap.data() as FirestoreRoomDoc;

    const q = query(
      collection(db, 'rooms', code, 'players'),
      where('roomCode', '==', code),
      limit(100)
    );
    const playersSnap = await getDocs(q);
    const others = playersSnap.docs
      .map((d) => d.data() as FirestorePlayerDoc)
      .filter((p) => p.uid !== uid);

    const batch = writeBatch(db);
    batch.delete(playerRef);

    // Host migration
    if (roomData.hostUid === uid && others.length > 0) {
      const nextHost = others[0];
      batch.update(roomRef, {
        hostUid: nextHost.uid,
        updatedAt: serverTimestamp(),
      });
      batch.update(doc(db, 'rooms', code, 'players', nextHost.uid), {
        isHost: true,
        updatedAt: serverTimestamp(),
      });
    } else if (roomData.redLeaderUid === uid || roomData.blueLeaderUid === uid) {
      if (roomData.phase === 'lobby') {
        batch.update(roomRef, {
          redLeaderUid: roomData.redLeaderUid === uid ? null : roomData.redLeaderUid,
          blueLeaderUid: roomData.blueLeaderUid === uid ? null : roomData.blueLeaderUid,
          updatedAt: serverTimestamp(),
        });
      }
    }

    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `rooms/${code}/players/${uid}`);
  }
}

export function subscribeRoomFS(
  code: string,
  callbacks: {
    onRoom: (room: PublicRoomState | null) => void;
    onLeaderMap: (map: LeaderMapPayload | null) => void;
    onError: (err: unknown) => void;
  }
): () => void {
  let latestRoom: FirestoreRoomDoc | null = null;
  let latestPlayers: PublicPlayer[] = [];
  let latestSecrets: FirestoreSecretMapDoc | null = null;

  const emitCombined = () => {
    if (!latestRoom) {
      callbacks.onRoom(null);
      callbacks.onLeaderMap(null);
      return;
    }

    const publicState: PublicRoomState = {
      code: latestRoom.code,
      phase: latestRoom.phase,
      settings: latestRoom.settings,
      players: latestPlayers,
      startingTeam: latestRoom.startingTeam,
      currentTurn: latestRoom.currentTurn,
      turnNumber: latestRoom.turnNumber,
      board: latestRoom.board,
      cols: latestRoom.cols,
      rows: latestRoom.rows,
      currentClue: latestRoom.currentClue ?? null,
      guessesRemaining: latestRoom.guessesRemaining ?? null,
      clueHistory: latestRoom.clueHistory ?? [],
      events: latestRoom.events ?? [],
      pendingReflect: latestRoom.pendingReflect ?? null,
      bombsRevealed: latestRoom.bombsRevealed ?? 0,
      bombChoice: latestRoom.bombChoice ?? null,
      turnEndsAt: latestRoom.turnEndsAt ?? null,
      winner: latestRoom.winner ?? null,
      winReason: latestRoom.winReason ?? null,
      stats: latestRoom.stats,
      roundNumber: latestRoom.roundNumber ?? 0,
      guessMode: 'instant',
      createdAt: 0,
    };
    callbacks.onRoom(publicState);

    if (latestSecrets && latestRoom.phase !== 'lobby') {
      callbacks.onLeaderMap({
        roomCode: latestRoom.code,
        cards: latestSecrets.cards,
        lastSwappedIndex: latestSecrets.lastSwappedIndex ?? null,
        lastSwappedAt: latestSecrets.lastSwappedAt ?? null,
      });
    } else {
      callbacks.onLeaderMap(null);
    }
  };

  const unsubRoom = onSnapshot(
    doc(db, 'rooms', code),
    (snap) => {
      latestRoom = snap.exists() ? (snap.data() as FirestoreRoomDoc) : null;
      emitCombined();
    },
    (error) => {
      callbacks.onError(error);
      handleFirestoreError(error, OperationType.GET, `rooms/${code}`);
    }
  );

  const unsubPlayers = onSnapshot(
    query(collection(db, 'rooms', code, 'players'), where('roomCode', '==', code), limit(100)),
    (snap) => {
      latestPlayers = snap.docs.map((d) => {
        const p = d.data() as FirestorePlayerDoc;
        return {
          id: p.id,
          nickname: p.nickname,
          team: p.team,
          isLeader: p.isLeader,
          isHost: p.isHost,
          connected: p.connected,
          disconnectedAt: null,
        };
      });
      emitCombined();
    },
    (error) => {
      callbacks.onError(error);
      handleFirestoreError(error, OperationType.LIST, `rooms/${code}/players`);
    }
  );

  const unsubSecrets = onSnapshot(
    doc(db, 'rooms', code, 'secrets', 'map'),
    (snap) => {
      latestSecrets = snap.exists() ? (snap.data() as FirestoreSecretMapDoc) : null;
      emitCombined();
    },
    (error) => {
      callbacks.onError(error);
      handleFirestoreError(error, OperationType.GET, `rooms/${code}/secrets/map`);
    }
  );

  return () => {
    unsubRoom();
    unsubPlayers();
    unsubSecrets();
  };
}

export interface RoomActionContext {
  phase: PublicRoomState['phase'];
  settings: LobbySettings;
  players: PublicPlayer[];
  roundNumber: number;
}

function getContextIds(ctx: RoomActionContext) {
  const hostUid = ctx.players.find((p) => p.isHost)?.id ?? null;
  const redLeaderUid = ctx.players.find((p) => p.team === 'red' && p.isLeader)?.id ?? null;
  const blueLeaderUid = ctx.players.find((p) => p.team === 'blue' && p.isLeader)?.id ?? null;
  return { hostUid, redLeaderUid, blueLeaderUid };
}

export async function renamePlayerFS(
  code: string,
  uid: string,
  rawNickname: string,
  currentPlayers?: PublicPlayer[]
): Promise<ActionFeedback> {
  const nickCheck = sanitizeNickname(rawNickname);
  if (!nickCheck.valid) return { ok: false, errorAr: nickCheck.errorAr, errorEn: nickCheck.errorEn };

  try {
    const existingList = currentPlayers
      ? currentPlayers.map((p) => ({ uid: p.id, nickname: p.nickname }))
      : (
          await getDocs(
            query(collection(db, 'rooms', code, 'players'), where('roomCode', '==', code), limit(100))
          )
        ).docs.map((d) => d.data() as FirestorePlayerDoc);

    const norm = normalizeText(nickCheck.nickname);
    if (existingList.some((p) => p.uid !== uid && normalizeText(p.nickname) === norm)) {
      return {
        ok: false,
        errorAr: 'هذا الاسم مستخدم بالفعل داخل الغرفة',
        errorEn: 'This nickname is already taken in this room',
      };
    }

    await updateDoc(doc(db, 'rooms', code, 'players', uid), {
      nickname: nickCheck.nickname,
      updatedAt: serverTimestamp(),
    });
    return { ok: true };
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `rooms/${code}/players/${uid}`);
  }
}

export async function updateLobbySettingsFS(
  code: string,
  patch: Partial<LobbySettings>,
  currentSettings?: LobbySettings
): Promise<void> {
  const roomRef = doc(db, 'rooms', code);
  try {
    if (currentSettings) {
      const nextSettings: LobbySettings = {
        ...currentSettings,
        ...patch,
      };
      if (Array.isArray(patch.customWords)) {
        nextSettings.customWords = patch.customWords.slice(0, 200);
      }
      await updateDoc(roomRef, {
        settings: nextSettings,
        cols: BOARD_MODES[nextSettings.mode].cols,
        rows: BOARD_MODES[nextSettings.mode].rows,
        updatedAt: serverTimestamp(),
      });
      return;
    }

    await runTransaction(db, async (tx) => {
      const snap = await tx.get(roomRef);
      if (!snap.exists()) return;
      const room = snap.data() as FirestoreRoomDoc;
      if (room.phase !== 'lobby') return;

      const nextSettings: LobbySettings = {
        ...room.settings,
        ...patch,
      };
      if (Array.isArray(patch.customWords)) {
        nextSettings.customWords = patch.customWords.slice(0, 200);
      }

      tx.update(roomRef, {
        settings: nextSettings,
        cols: BOARD_MODES[nextSettings.mode].cols,
        rows: BOARD_MODES[nextSettings.mode].rows,
        updatedAt: serverTimestamp(),
      });
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `rooms/${code}`);
  }
}

export async function assignTeamFS(
  code: string,
  actorUid: string,
  targetUid: string,
  team: PlayerTeam,
  ctx?: RoomActionContext
): Promise<ActionFeedback> {
  const roomRef = doc(db, 'rooms', code);
  const targetRef = doc(db, 'rooms', code, 'players', targetUid);

  try {
    if (ctx) {
      const { hostUid, redLeaderUid, blueLeaderUid } = getContextIds(ctx);
      const target = ctx.players.find((p) => p.id === targetUid);
      if (!target) return { ok: false };
      if (hostUid !== actorUid && actorUid !== targetUid) return { ok: false };
      if (target.team === team) return { ok: true };

      const batch = writeBatch(db);
      batch.update(targetRef, {
        team,
        isLeader: false,
        updatedAt: serverTimestamp(),
      });
      if (target.isLeader && ctx.phase === 'lobby') {
        batch.update(roomRef, {
          redLeaderUid: redLeaderUid === targetUid ? null : redLeaderUid,
          blueLeaderUid: blueLeaderUid === targetUid ? null : blueLeaderUid,
          updatedAt: serverTimestamp(),
        });
      }
      await batch.commit();
      return { ok: true };
    }

    await runTransaction(db, async (tx) => {
      const [roomSnap, targetSnap] = await Promise.all([tx.get(roomRef), tx.get(targetRef)]);
      if (!roomSnap.exists() || !targetSnap.exists()) return;
      const room = roomSnap.data() as FirestoreRoomDoc;
      const target = targetSnap.data() as FirestorePlayerDoc;
      if (room.hostUid !== actorUid && actorUid !== targetUid) return;

      const wasTeam = target.team;
      const wasLeader = target.isLeader;
      if (wasTeam === team) return;

      tx.update(targetRef, {
        team,
        isLeader: false,
        updatedAt: serverTimestamp(),
      });

      if (wasLeader && room.phase === 'lobby') {
        tx.update(roomRef, {
          redLeaderUid: room.redLeaderUid === targetUid ? null : room.redLeaderUid,
          blueLeaderUid: room.blueLeaderUid === targetUid ? null : room.blueLeaderUid,
          updatedAt: serverTimestamp(),
        });
      }
    });
    return { ok: true };
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `rooms/${code}/players/${targetUid}`);
  }
}

export async function assignLeaderFS(
  code: string,
  actorUid: string,
  targetUid: string,
  team: Team,
  ctx?: RoomActionContext
): Promise<ActionFeedback> {
  const roomRef = doc(db, 'rooms', code);
  const targetRef = doc(db, 'rooms', code, 'players', targetUid);

  try {
    let hostUid: string | null;
    let redLeaderUid: string | null;
    let blueLeaderUid: string | null;

    if (ctx) {
      ({ hostUid, redLeaderUid, blueLeaderUid } = getContextIds(ctx));
    } else {
      const roomSnap = await getDoc(roomRef);
      if (!roomSnap.exists()) return { ok: false, errorAr: 'الغرفة غير موجودة', errorEn: 'Room not found' };
      const room = roomSnap.data() as FirestoreRoomDoc;
      hostUid = room.hostUid;
      redLeaderUid = room.redLeaderUid;
      blueLeaderUid = room.blueLeaderUid;
    }

    const isHost = hostUid === actorUid;
    if (!isHost && actorUid !== targetUid) {
      return { ok: false, errorAr: 'هذا الإجراء للهوست فقط', errorEn: 'Host only' };
    }

    const currentLeaderUid = team === 'red' ? redLeaderUid : blueLeaderUid;
    if (!isHost && currentLeaderUid && currentLeaderUid !== targetUid) {
      return {
        ok: false,
        errorAr: 'يوجد قائد لهذا الفريق بالفعل (يمكن للهوست تغييره)',
        errorEn: 'This team already has a Spymaster',
      };
    }

    const batch = writeBatch(db);
    if (isHost && currentLeaderUid && currentLeaderUid !== targetUid) {
      batch.update(doc(db, 'rooms', code, 'players', currentLeaderUid), {
        isLeader: false,
        updatedAt: serverTimestamp(),
      });
    }
    batch.update(targetRef, {
      team,
      isLeader: true,
      updatedAt: serverTimestamp(),
    });
    batch.update(roomRef, {
      redLeaderUid: team === 'red' ? targetUid : redLeaderUid === targetUid ? null : redLeaderUid,
      blueLeaderUid: team === 'blue' ? targetUid : blueLeaderUid === targetUid ? null : blueLeaderUid,
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
    return { ok: true };
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `rooms/${code}`);
  }
}

export async function resignLeaderFS(
  code: string,
  actorUid: string,
  targetUid: string,
  ctx?: RoomActionContext
): Promise<ActionFeedback> {
  const roomRef = doc(db, 'rooms', code);
  const targetRef = doc(db, 'rooms', code, 'players', targetUid);

  try {
    let hostUid: string | null;
    let redLeaderUid: string | null;
    let blueLeaderUid: string | null;
    let phase: PublicRoomState['phase'];

    if (ctx) {
      ({ hostUid, redLeaderUid, blueLeaderUid } = getContextIds(ctx));
      phase = ctx.phase;
    } else {
      const roomSnap = await getDoc(roomRef);
      if (!roomSnap.exists()) return { ok: false };
      const room = roomSnap.data() as FirestoreRoomDoc;
      hostUid = room.hostUid;
      redLeaderUid = room.redLeaderUid;
      blueLeaderUid = room.blueLeaderUid;
      phase = room.phase;
    }

    if (hostUid !== actorUid && actorUid !== targetUid) {
      return { ok: false, errorAr: 'غير مصرح', errorEn: 'Unauthorized' };
    }

    const batch = writeBatch(db);
    batch.update(targetRef, {
      isLeader: false,
      updatedAt: serverTimestamp(),
    });
    if (phase === 'lobby') {
      batch.update(roomRef, {
        redLeaderUid: redLeaderUid === targetUid ? null : redLeaderUid,
        blueLeaderUid: blueLeaderUid === targetUid ? null : blueLeaderUid,
        updatedAt: serverTimestamp(),
      });
    }
    await batch.commit();
    return { ok: true };
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `rooms/${code}/players/${targetUid}`);
  }
}

export async function randomizeTeamsFS(code: string, currentPlayers?: PublicPlayer[]): Promise<void> {
  try {
    const rawPlayers = currentPlayers
      ? currentPlayers.map((p) => ({ uid: p.id }))
      : (
          await getDocs(
            query(collection(db, 'rooms', code, 'players'), where('roomCode', '==', code), limit(100))
          )
        ).docs.map((d) => d.data() as FirestorePlayerDoc);
    const players = shuffle(rawPlayers);

    const batch = writeBatch(db);
    players.forEach((p, idx) => {
      batch.update(doc(db, 'rooms', code, 'players', p.uid), {
        team: idx % 2 === 0 ? 'red' : 'blue',
        isLeader: false,
        updatedAt: serverTimestamp(),
      });
    });
    batch.update(doc(db, 'rooms', code), {
      redLeaderUid: null,
      blueLeaderUid: null,
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `rooms/${code}/players`);
  }
}

export async function randomizeLeadersFS(
  code: string,
  currentPlayers?: PublicPlayer[]
): Promise<ActionFeedback> {
  try {
    const players = currentPlayers
      ? currentPlayers.map((p) => ({ uid: p.id, team: p.team, isLeader: p.isLeader }))
      : (
          await getDocs(
            query(collection(db, 'rooms', code, 'players'), where('roomCode', '==', code), limit(100))
          )
        ).docs.map((d) => d.data() as FirestorePlayerDoc);
    const reds = shuffle(players.filter((p) => p.team === 'red'));
    const blues = shuffle(players.filter((p) => p.team === 'blue'));

    if (reds.length === 0 || blues.length === 0) {
      return {
        ok: false,
        errorAr: 'يجب وجود لاعب واحد على الأقل في كل فريق لاختيار القائدين عشوائياً',
        errorEn: 'Need at least one player in each team to randomize leaders',
      };
    }

    const batch = writeBatch(db);
    for (const p of players) {
      const shouldLead = p.uid === reds[0].uid || p.uid === blues[0].uid;
      if (p.isLeader !== shouldLead) {
        batch.update(doc(db, 'rooms', code, 'players', p.uid), {
          isLeader: shouldLead,
          updatedAt: serverTimestamp(),
        });
      }
    }
    batch.update(doc(db, 'rooms', code), {
      redLeaderUid: reds[0].uid,
      blueLeaderUid: blues[0].uid,
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
    return { ok: true };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `rooms/${code}`);
  }
}

export async function startGameFS(code: string, ctx?: RoomActionContext): Promise<ActionFeedback> {
  const roomRef = doc(db, 'rooms', code);
  const secretsRef = doc(db, 'rooms', code, 'secrets', 'map');

  try {
    let settings: LobbySettings;
    let roundNumber: number;
    let players: { uid: string; team: PlayerTeam; isLeader: boolean }[];

    if (ctx) {
      settings = ctx.settings;
      roundNumber = ctx.roundNumber;
      players = ctx.players.map((p) => ({ uid: p.id, team: p.team, isLeader: p.isLeader }));
    } else {
      const [roomSnap, playersSnap] = await Promise.all([
        getDoc(roomRef),
        getDocs(query(collection(db, 'rooms', code, 'players'), where('roomCode', '==', code), limit(100))),
      ]);
      if (!roomSnap.exists()) return { ok: false };
      const room = roomSnap.data() as FirestoreRoomDoc;
      settings = room.settings;
      roundNumber = room.roundNumber ?? 0;
      players = playersSnap.docs.map((d) => d.data() as FirestorePlayerDoc);
    }

    const room = { settings, roundNumber };

    const redLeader = players.find((p) => p.team === 'red' && p.isLeader);
    const blueLeader = players.find((p) => p.team === 'blue' && p.isLeader);
    if (!redLeader || !blueLeader) {
      return {
        ok: false,
        errorAr: 'يجب اختيار قائد (Spymaster) واحد لكل فريق قبل بدء اللعبة',
        errorEn: 'Assign one Spymaster per team before starting',
      };
    }

    const cfg = BOARD_MODES[room.settings.mode];
    const wordPool = getClientWordPack(
      room.settings.wordPack,
      room.settings.wordPack === 'custom' ? parseCustomWords(room.settings.customWords.join('\n')) : []
    );

    if (wordPool.length < cfg.total) {
      return {
        ok: false,
        errorAr: `عدد الكلمات غير كافٍ: الوضع يحتاج ${cfg.total} كلمة فريدة على الأقل`,
        errorEn: `Need at least ${cfg.total} unique words for this mode`,
      };
    }

    const startingTeam: Team =
      room.settings.startingTeamSetting === 'random'
        ? Math.random() < 0.5
          ? 'red'
          : 'blue'
        : room.settings.startingTeamSetting;

    const counts = getBoardCounts(
      room.settings.mode,
      startingTeam,
      room.settings.enableBomb,
      room.settings.enableReflector
    );
    const chosenWords = shuffle(wordPool).slice(0, cfg.total);
    const types: CardType[] = shuffle([
      ...Array<CardType>(counts.red).fill('red'),
      ...Array<CardType>(counts.blue).fill('blue'),
      ...Array<CardType>(counts.bombs).fill('bomb'),
      ...Array<CardType>(counts.reflectors).fill('reflector'),
      ...Array<CardType>(counts.neutral).fill('neutral'),
    ]);

    const board: PublicCard[] = chosenWords.map((word, index) => ({
      index,
      word,
      revealed: false,
      revealedType: null,
      wasReflectorReplaced: false,
      reflectedFlip: false,
      revealedAt: null,
    }));

    const secretCards: LeaderCardInfo[] = types.map((secretType, index) => ({
      index,
      secretType,
      swappedAt: null,
    }));

    const teamStats: Record<Team, TeamRuntimeStats> = {
      red: emptyRuntimeStats(),
      blue: emptyRuntimeStats(),
    };
    const stats = computeStats(board, secretCards, teamStats);
    const now = Date.now();

    const batch = writeBatch(db);
    batch.set(secretsRef, {
      roomCode: code,
      cards: secretCards,
      lastSwappedIndex: null,
      lastSwappedAt: null,
      updatedAt: serverTimestamp(),
    });
    batch.update(roomRef, {
      phase: 'clue',
      board,
      cols: cfg.cols,
      rows: cfg.rows,
      startingTeam,
      currentTurn: startingTeam,
      turnNumber: 1,
      currentClue: null,
      guessesRemaining: null,
      clueHistory: [],
      events: appendEvent([], { type: 'game_start', team: startingTeam }),
      pendingReflect: null,
      bombsRevealed: 0,
      bombChoice: null,
      turnEndsAt: room.settings.turnTimerSec > 0 ? now + room.settings.turnTimerSec * 1000 : null,
      winner: null,
      winReason: null,
      teamStats,
      stats,
      roundNumber: (room.roundNumber ?? 0) + 1,
      redLeaderUid: redLeader.uid,
      blueLeaderUid: blueLeader.uid,
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
    return { ok: true };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `rooms/${code}`);
  }
}

export async function returnToLobbyFS(code: string): Promise<void> {
  const roomRef = doc(db, 'rooms', code);
  try {
    await updateDoc(roomRef, {
      phase: 'lobby',
      board: [],
      currentClue: null,
      guessesRemaining: null,
      pendingReflect: null,
      bombChoice: null,
      turnEndsAt: null,
      winner: null,
      winReason: null,
      bombsRevealed: 0,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `rooms/${code}`);
  }
}

export async function submitClueFS(
  code: string,
  player: PublicPlayer,
  word: string,
  num: number,
  isUnlimited: boolean
): Promise<ActionFeedback> {
  const roomRef = doc(db, 'rooms', code);
  try {
    let feedback: ActionFeedback = { ok: true };
    await runTransaction(db, async (tx) => {
      const snap = await tx.get(roomRef);
      if (!snap.exists()) return;
      const room = snap.data() as FirestoreRoomDoc;
      if (room.phase !== 'clue' || player.team !== room.currentTurn || !player.isLeader) {
        feedback = {
          ok: false,
          errorAr: 'فقط قائد الفريق صاحب الدور يمكنه إرسال التلميح',
          errorEn: 'Only the active team Spymaster can submit a clue',
        };
        return;
      }

      const unrevealed = room.board.filter((c) => !c.revealed).map((c) => c.word);
      const check = validateClue(word, num, unrevealed);
      if (!check.valid) {
        feedback = { ok: false, errorAr: check.messageAr, errorEn: check.messageEn };
        return;
      }

      const now = Date.now();
      const clueEntry: ClueEntry = {
        id: makeId('cl'),
        team: room.currentTurn,
        word: word.trim(),
        number: num,
        isUnlimited: Boolean(isUnlimited),
        submittedBy: player.nickname,
        timestamp: now,
        roundTurn: room.turnNumber,
      };

      const nextHistory = [clueEntry, ...(room.clueHistory ?? [])].slice(0, 60);
      room.teamStats[room.currentTurn].streak = 0;

      tx.update(roomRef, {
        currentClue: clueEntry,
        clueHistory: nextHistory,
        phase: 'guess',
        pendingReflect: null,
        guessesRemaining: isUnlimited ? null : num + 1,
        turnEndsAt: room.settings.turnTimerSec > 0 ? now + room.settings.turnTimerSec * 1000 : null,
        teamStats: room.teamStats,
        events: appendEvent(room.events, {
          type: 'clue',
          team: room.currentTurn,
          word: clueEntry.word,
          number: num,
          player: player.nickname,
        }),
        updatedAt: serverTimestamp(),
      });
    });
    return feedback;
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `rooms/${code}`);
  }
}

export async function guessCardFS(
  code: string,
  player: PublicPlayer,
  cardIndex: number
): Promise<ActionFeedback> {
  const roomRef = doc(db, 'rooms', code);
  const secretsRef = doc(db, 'rooms', code, 'secrets', 'map');

  try {
    let feedback: ActionFeedback = { ok: true };
    await runTransaction(db, async (tx) => {
      const [roomSnap, secSnap] = await Promise.all([tx.get(roomRef), tx.get(secretsRef)]);
      if (!roomSnap.exists() || !secSnap.exists()) return;

      const room = roomSnap.data() as FirestoreRoomDoc;
      const secrets = secSnap.data() as FirestoreSecretMapDoc;

      if (room.phase !== 'guess') {
        feedback = { ok: false, errorAr: 'انتظر تلميح القائد أولاً', errorEn: 'Wait for clue first' };
        return;
      }
      if (player.team !== room.currentTurn) {
        feedback = { ok: false, errorAr: 'ليس دور فريقك الآن', errorEn: 'Not your team turn' };
        return;
      }
      if (player.isLeader) {
        feedback = { ok: false, errorAr: 'القائد لا يمكنه التخمين', errorEn: 'Spymasters cannot guess' };
        return;
      }

      const card = room.board[cardIndex];
      const secretCard = secrets.cards[cardIndex];
      if (!card || !secretCard || card.revealed) return;

      const now = Date.now();
      const T = room.currentTurn;
      const O = getOpponentTeam(T);
      const wasReflectPending = room.pendingReflect === T;
      let secretChanged = false;

      const consumeGuessOrEndTurn = () => {
        if (room.guessesRemaining !== null) {
          room.guessesRemaining -= 1;
          if (room.guessesRemaining <= 0) {
            room.events = appendEvent(room.events, { type: 'turn_end', team: T, reason: 'guesses_exhausted' });
            advanceTurnState(room, O, now);
          }
        }
      };

      // --- BOMB ---
      if (secretCard.secretType === 'bomb') {
        card.revealed = true;
        card.revealedType = 'bomb';
        card.revealedAt = now;
        room.bombsRevealed += 1;
        room.teamStats[T].bombsHit += 1;
        room.teamStats[T].streak = 0;
        room.pendingReflect = null;

        if (room.settings.mode === 'big' && room.bombsRevealed >= 2) {
          room.winner = O;
          room.winReason = 'second_bomb';
          room.phase = 'finished';
          room.turnEndsAt = null;
          room.bombChoice = null;
          room.board = room.board.map((c, idx) => ({
            ...c,
            revealedType: secrets.cards[idx]?.secretType ?? c.revealedType,
          }));
          room.events = appendEvent(room.events, { type: 'bomb_instant_loss', team: T, targetTeam: O, word: card.word, player: player.nickname });
          room.events = appendEvent(room.events, { type: 'win', team: O, reason: 'second_bomb' });
        } else if (room.settings.enableShield && room.teamStats[T].shields > 0) {
          room.teamStats[T].shields -= 1;
          room.teamStats[T].shieldsUsed += 1;
          room.events = appendEvent(room.events, { type: 'bomb_shield_saved', team: T, word: card.word, player: player.nickname });
          consumeGuessOrEndTurn();
        } else {
          room.turnEndsAt = null;
          const oppRem = secrets.cards.filter((sc, idx) => sc.secretType === O && !room.board[idx]?.revealed).length;
          if (oppRem <= 1) {
            room.events = appendEvent(room.events, { type: 'bomb_penalty_safety', team: T, targetTeam: O, word: card.word, player: player.nickname });
            advanceTurnState(room, O, now);
          } else {
            room.phase = 'bomb_choice';
            room.bombChoice = {
              choosingTeam: O,
              triggeredBy: T,
              endsAt: now + GAME_CONFIG.BOMB_CHOICE_TIMEOUT_MS,
            };
            room.events = appendEvent(room.events, { type: 'bomb_penalty_start', team: T, targetTeam: O, word: card.word, player: player.nickname });
          }
        }
      }
      // --- REFLECTOR ---
      else if (secretCard.secretType === 'reflector') {
        room.teamStats[T].reflectorsHit += 1;
        card.revealed = false;
        card.revealedType = null;
        card.wasReflectorReplaced = true;
        secretCard.secretType = O;
        secretCard.swappedAt = now;
        secrets.lastSwappedIndex = card.index;
        secrets.lastSwappedAt = now;
        secretChanged = true;

        if (room.settings.enableShield && room.teamStats[T].shields > 0) {
          room.teamStats[T].shields -= 1;
          room.teamStats[T].shieldsUsed += 1;
          room.pendingReflect = null;
          room.events = appendEvent(room.events, { type: 'reflector_shield_saved', team: T, targetTeam: O, word: card.word, player: player.nickname });
        } else {
          room.pendingReflect = T;
          room.events = appendEvent(room.events, { type: 'reflector_triggered', team: T, targetTeam: O, word: card.word, player: player.nickname });
        }
        consumeGuessOrEndTurn();
      }
      // --- OWN TEAM CARD ---
      else if (secretCard.secretType === T) {
        if (wasReflectPending) {
          room.pendingReflect = null;
          if (room.settings.enableShield && room.teamStats[T].shields > 0) {
            room.teamStats[T].shields -= 1;
            room.teamStats[T].shieldsUsed += 1;
            card.revealed = true;
            card.revealedType = T;
            card.revealedAt = now;
            room.teamStats[T].correctGuesses += 1;
            room.teamStats[T].streak += 1;
            room.events = appendEvent(room.events, { type: 'reflector_shield_saved', team: T, word: card.word, player: player.nickname });
            if (!checkWin(room, secrets.cards, now)) consumeGuessOrEndTurn();
          } else {
            secretCard.secretType = O;
            secretChanged = true;
            card.revealed = true;
            card.revealedType = O;
            card.reflectedFlip = true;
            card.revealedAt = now;
            room.teamStats[T].wrongGuesses += 1;
            room.teamStats[T].streak = 0;
            room.events = appendEvent(room.events, { type: 'reflector_reflected', team: T, targetTeam: O, word: card.word, player: player.nickname });
            if (!checkWin(room, secrets.cards, now)) advanceTurnState(room, O, now);
          }
        } else {
          card.revealed = true;
          card.revealedType = T;
          card.revealedAt = now;
          room.teamStats[T].correctGuesses += 1;
          room.teamStats[T].streak += 1;
          room.events = appendEvent(room.events, { type: 'reveal_own', team: T, word: card.word, player: player.nickname });
          if (
            room.settings.enableShield &&
            room.teamStats[T].streak >= GAME_CONFIG.STREAK_FOR_SHIELD &&
            room.teamStats[T].shields < GAME_CONFIG.MAX_SHIELDS_PER_TEAM
          ) {
            room.teamStats[T].shields = 1;
            room.teamStats[T].shieldsEarned += 1;
            room.teamStats[T].streak = 0;
            room.events = appendEvent(room.events, { type: 'shield_earned', team: T });
          }
          if (!checkWin(room, secrets.cards, now)) consumeGuessOrEndTurn();
        }
      }
      // --- OPPONENT CARD ---
      else if (secretCard.secretType === O) {
        room.pendingReflect = null;
        card.revealed = true;
        card.revealedType = O;
        card.revealedAt = now;
        room.teamStats[T].wrongGuesses += 1;
        room.teamStats[T].streak = 0;
        room.events = appendEvent(room.events, { type: 'reveal_opponent', team: T, targetTeam: O, word: card.word, player: player.nickname });
        if (!checkWin(room, secrets.cards, now)) {
          if (room.settings.enableShield && room.teamStats[T].shields > 0) {
            room.teamStats[T].shields -= 1;
            room.teamStats[T].shieldsUsed += 1;
            room.events = appendEvent(room.events, { type: 'shield_used', team: T, word: card.word });
            consumeGuessOrEndTurn();
          } else {
            advanceTurnState(room, O, now);
          }
        }
      }
      // --- NEUTRAL CARD ---
      else {
        room.pendingReflect = null;
        card.revealed = true;
        card.revealedType = 'neutral';
        card.revealedAt = now;
        room.teamStats[T].wrongGuesses += 1;
        room.teamStats[T].streak = 0;
        room.events = appendEvent(room.events, { type: 'reveal_neutral', team: T, word: card.word, player: player.nickname });
        if (room.settings.enableShield && room.teamStats[T].shields > 0) {
          room.teamStats[T].shields -= 1;
          room.teamStats[T].shieldsUsed += 1;
          room.events = appendEvent(room.events, { type: 'shield_used', team: T, word: card.word });
          consumeGuessOrEndTurn();
        } else {
          advanceTurnState(room, O, now);
        }
      }

      room.stats = computeStats(room.board, secrets.cards, room.teamStats);

      if (secretChanged) {
        tx.update(secretsRef, {
          cards: secrets.cards,
          lastSwappedIndex: secrets.lastSwappedIndex ?? null,
          lastSwappedAt: secrets.lastSwappedAt ?? null,
          updatedAt: serverTimestamp(),
        });
      }

      tx.update(roomRef, {
        phase: room.phase,
        currentTurn: room.currentTurn,
        turnNumber: room.turnNumber,
        board: room.board,
        currentClue: room.currentClue ?? null,
        guessesRemaining: room.guessesRemaining ?? null,
        events: room.events,
        pendingReflect: room.pendingReflect ?? null,
        bombsRevealed: room.bombsRevealed,
        bombChoice: room.bombChoice ?? null,
        turnEndsAt: room.turnEndsAt ?? null,
        winner: room.winner ?? null,
        winReason: room.winReason ?? null,
        teamStats: room.teamStats,
        stats: room.stats,
        updatedAt: serverTimestamp(),
      });
    });
    return feedback;
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `rooms/${code}`);
  }
}

export async function chooseBombPenaltyCardFS(
  code: string,
  player: PublicPlayer | null,
  cardIndex: number | null,
  isTimeout = false
): Promise<ActionFeedback> {
  const roomRef = doc(db, 'rooms', code);
  const secretsRef = doc(db, 'rooms', code, 'secrets', 'map');

  try {
    await runTransaction(db, async (tx) => {
      const [roomSnap, secSnap] = await Promise.all([tx.get(roomRef), tx.get(secretsRef)]);
      if (!roomSnap.exists() || !secSnap.exists()) return;
      const room = roomSnap.data() as FirestoreRoomDoc;
      const secrets = secSnap.data() as FirestoreSecretMapDoc;
      if (room.phase !== 'bomb_choice' || !room.bombChoice) return;

      const choosingTeam = room.bombChoice.choosingTeam;
      if (!isTimeout) {
        if (!player || player.team !== choosingTeam || !player.isLeader) return;
      }

      const candidates = secrets.cards
        .map((sc, idx) => ({ sc, card: room.board[idx] }))
        .filter(({ sc, card }) => sc.secretType === choosingTeam && card && !card.revealed);

      const now = Date.now();
      if (candidates.length > 0) {
        const picked =
          isTimeout || cardIndex === null
            ? candidates[Math.floor(Math.random() * candidates.length)]
            : candidates.find(({ card }) => card.index === cardIndex);
        if (!picked) return;

        picked.card.revealed = true;
        picked.card.revealedType = choosingTeam;
        picked.card.revealedAt = now;
        room.events = appendEvent(room.events, {
          type: 'bomb_penalty_pick',
          team: choosingTeam,
          word: picked.card.word,
          player: player?.nickname,
          reason: isTimeout ? 'timeout' : 'leader_choice',
        });
      }

      if (!checkWin(room, secrets.cards, now)) {
        advanceTurnState(room, choosingTeam, now);
      }
      room.stats = computeStats(room.board, secrets.cards, room.teamStats);

      tx.update(roomRef, {
        phase: room.phase,
        currentTurn: room.currentTurn,
        turnNumber: room.turnNumber,
        board: room.board,
        currentClue: room.currentClue ?? null,
        guessesRemaining: room.guessesRemaining ?? null,
        events: room.events,
        pendingReflect: room.pendingReflect ?? null,
        bombChoice: room.bombChoice ?? null,
        turnEndsAt: room.turnEndsAt ?? null,
        winner: room.winner ?? null,
        winReason: room.winReason ?? null,
        teamStats: room.teamStats,
        stats: room.stats,
        updatedAt: serverTimestamp(),
      });
    });
    return { ok: true };
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `rooms/${code}`);
  }
}

export async function endTurnFS(code: string, player: PublicPlayer): Promise<void> {
  const roomRef = doc(db, 'rooms', code);
  try {
    await runTransaction(db, async (tx) => {
      const snap = await tx.get(roomRef);
      if (!snap.exists()) return;
      const room = snap.data() as FirestoreRoomDoc;
      if (room.phase !== 'guess' || player.team !== room.currentTurn) return;

      const T = room.currentTurn;
      const O = getOpponentTeam(T);
      room.events = appendEvent(room.events, { type: 'turn_end', team: T, player: player.nickname, reason: 'manual' });
      advanceTurnState(room, O, Date.now());

      tx.update(roomRef, {
        phase: room.phase,
        currentTurn: room.currentTurn,
        turnNumber: room.turnNumber,
        currentClue: null,
        guessesRemaining: null,
        pendingReflect: null,
        bombChoice: null,
        turnEndsAt: room.turnEndsAt ?? null,
        teamStats: room.teamStats,
        events: room.events,
        updatedAt: serverTimestamp(),
      });
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `rooms/${code}`);
  }
}

export async function handleTimerExpiryFS(code: string): Promise<void> {
  const roomRef = doc(db, 'rooms', code);
  try {
    await runTransaction(db, async (tx) => {
      const snap = await tx.get(roomRef);
      if (!snap.exists()) return;
      const room = snap.data() as FirestoreRoomDoc;
      const now = Date.now();
      if ((room.phase === 'clue' || room.phase === 'guess') && room.turnEndsAt !== null && now >= room.turnEndsAt) {
        const T = room.currentTurn;
        const O = getOpponentTeam(T);
        room.events = appendEvent(room.events, { type: 'timer_expired', team: T });
        advanceTurnState(room, O, now);

        tx.update(roomRef, {
          phase: room.phase,
          currentTurn: room.currentTurn,
          turnNumber: room.turnNumber,
          currentClue: null,
          guessesRemaining: null,
          pendingReflect: null,
          bombChoice: null,
          turnEndsAt: room.turnEndsAt ?? null,
          teamStats: room.teamStats,
          events: room.events,
          updatedAt: serverTimestamp(),
        });
      }
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `rooms/${code}`);
  }
}
