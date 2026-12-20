import type { Server, Socket } from 'socket.io';
import { GAME_CONFIG, type LobbySettings, type PlayerTeam, type Team } from '../shared/gameTypes.ts';
import {
  assignLeader,
  assignTeam,
  chooseBombPenaltyCard,
  createRoom,
  disconnectSocket,
  endTurn,
  generateRoomCode,
  guessCard,
  joinRoom,
  purgeExpiredDisconnectedPlayers,
  randomizeLeaders,
  randomizeTeams,
  renamePlayer,
  resignLeader,
  returnToLobby,
  serializeLeaderMap,
  serializePublicState,
  startGame,
  submitClue,
  tickTimers,
  updateLobbySettings,
  type ServerRoom,
} from './gameEngine.ts';
import { getWordPackCounts } from './wordlistLoader.ts';

interface SocketSession {
  roomCode: string;
  playerId: string;
}

export function attachGameSocketServer(io: Server): { getActiveRoomCount: () => number; stop: () => void } {
  const rooms = new Map<string, ServerRoom>();
  const socketSessions = new Map<string, SocketSession>();

  const emitRoomState = (room: ServerRoom) => {
    io.to(room.code).emit('room:state', serializePublicState(room));
  };

  const emitLeaderMaps = (room: ServerRoom) => {
    const payload = serializeLeaderMap(room);
    for (const p of room.players.values()) {
      if (p.connected && p.socketId) {
        if (p.isLeader && room.phase !== 'lobby') {
          io.to(p.socketId).emit('room:leaderMap', payload);
        } else {
          // Ensure non-leaders never retain a stale map
          io.to(p.socketId).emit('room:leaderMap', null);
        }
      }
    }
  };

  const emitError = (socket: Socket, messageAr: string, messageEn: string, code?: string) => {
    socket.emit('error', { code: code ?? 'action_error', messageAr, messageEn });
  };

  const broadcastEvents = (room: ServerRoom, events?: unknown[]) => {
    if (!events || events.length === 0) return;
    for (const ev of events) {
      io.to(room.code).emit('game:event', ev);
    }
  };

  const leaveCurrentRoom = (socket: Socket) => {
    const session = socketSessions.get(socket.id);
    if (!session) return;
    socketSessions.delete(socket.id);

    const room = rooms.get(session.roomCode);
    if (!room) return;

    socket.leave(room.code);
    const res = disconnectSocket(room, socket.id);
    if (res.hostChanged) {
      io.to(room.code).emit('host:changed', res.hostChanged);
    }
    if (res.event) {
      io.to(room.code).emit('game:event', res.event);
    }
    emitRoomState(room);
    emitLeaderMaps(room);
  };

  // Timer tick (turn timers, bomb choice 10s timer, disconnected player purge & room cleanup)
  const interval = setInterval(() => {
    const now = Date.now();
    for (const [code, room] of rooms.entries()) {
      // Cleanup rooms with no connected players for >= 30 mins
      if (
        room.allDisconnectedAt !== null &&
        now - room.allDisconnectedAt >= GAME_CONFIG.EMPTY_ROOM_CLEANUP_MS
      ) {
        rooms.delete(code);
        continue;
      }

      const purged = purgeExpiredDisconnectedPlayers(room, now);
      const tick = tickTimers(room, now);

      if (purged > 0 || tick.changed) {
        emitRoomState(room);
        if (tick.changed) {
          emitLeaderMaps(room);
          broadcastEvents(room, tick.emittedEvents);
        }
      }
    }
  }, 500);

  io.on('connection', (socket) => {
    socket.emit('meta:wordpacks', getWordPackCounts());

    socket.on('room:check', (payload: { code?: string }, ack?: (res: { exists: boolean; code: string; phase?: string; playerCount?: number }) => void) => {
      const code = String(payload?.code ?? '').trim().toUpperCase();
      const room = rooms.get(code);
      if (typeof ack === 'function') {
        ack(room ? { exists: true, code, phase: room.phase, playerCount: room.players.size } : { exists: false, code });
      }
    });

    socket.on('room:create', (payload: { nickname?: string; token?: string }, ack?: (res: unknown) => void) => {
      leaveCurrentRoom(socket);
      const code = generateRoomCode(new Set(rooms.keys()));
      const room = createRoom(code);

      const joinRes = joinRoom(room, {
        nickname: String(payload?.nickname ?? ''),
        token: payload?.token ? String(payload.token) : undefined,
        socketId: socket.id,
      });

      if (!joinRes.ok || !joinRes.data) {
        emitError(socket, joinRes.errorAr ?? 'تعذر إنشاء الغرفة', joinRes.errorEn ?? 'Could not create room', joinRes.errorCode);
        if (typeof ack === 'function') ack({ ok: false, errorAr: joinRes.errorAr, errorEn: joinRes.errorEn });
        return;
      }

      rooms.set(code, room);
      socketSessions.set(socket.id, { roomCode: code, playerId: joinRes.data.player.id });
      socket.join(code);

      const publicState = serializePublicState(room);
      socket.emit('room:joined', {
        code,
        playerId: joinRes.data.player.id,
        token: joinRes.data.player.token,
        reconnected: false,
      });
      emitRoomState(room);
      emitLeaderMaps(room);

      if (typeof ack === 'function') {
        ack({ ok: true, code, playerId: joinRes.data.player.id, token: joinRes.data.player.token, state: publicState });
      }
    });

    socket.on('room:join', (payload: { code?: string; nickname?: string; token?: string }, ack?: (res: unknown) => void) => {
      const code = String(payload?.code ?? '').trim().toUpperCase();
      const room = rooms.get(code);
      if (!room) {
        const msgAr = 'كود الغرفة غير صحيح أو انتهت صلاحيته';
        const msgEn = 'Invalid or expired room code';
        emitError(socket, msgAr, msgEn, 'room_not_found');
        if (typeof ack === 'function') ack({ ok: false, errorAr: msgAr, errorEn: msgEn });
        return;
      }

      // If this socket is already in another room, leave it cleanly
      const existing = socketSessions.get(socket.id);
      if (existing && existing.roomCode !== code) {
        leaveCurrentRoom(socket);
      }

      const joinRes = joinRoom(room, {
        nickname: String(payload?.nickname ?? ''),
        token: payload?.token ? String(payload.token) : undefined,
        socketId: socket.id,
      });

      if (!joinRes.ok || !joinRes.data) {
        emitError(socket, joinRes.errorAr ?? 'تعذر الدخول للغرفة', joinRes.errorEn ?? 'Could not join room', joinRes.errorCode);
        if (typeof ack === 'function') ack({ ok: false, errorAr: joinRes.errorAr, errorEn: joinRes.errorEn });
        return;
      }

      socketSessions.set(socket.id, { roomCode: code, playerId: joinRes.data.player.id });
      socket.join(code);

      socket.emit('room:joined', {
        code,
        playerId: joinRes.data.player.id,
        token: joinRes.data.player.token,
        reconnected: joinRes.data.reconnected,
      });
      emitRoomState(room);
      emitLeaderMaps(room);

      if (typeof ack === 'function') {
        ack({
          ok: true,
          code,
          playerId: joinRes.data.player.id,
          token: joinRes.data.player.token,
          reconnected: joinRes.data.reconnected,
        });
      }
    });

    const withSession = (fn: (room: ServerRoom, playerId: string) => void) => {
      const session = socketSessions.get(socket.id);
      if (!session) {
        emitError(socket, 'يجب الدخول لغرفة أولاً', 'Join a room first', 'no_session');
        return;
      }
      const room = rooms.get(session.roomCode);
      if (!room) {
        emitError(socket, 'الغرفة غير موجودة', 'Room not found', 'room_not_found');
        return;
      }
      fn(room, session.playerId);
    };

    socket.on('room:leave', () => {
      leaveCurrentRoom(socket);
    });

    socket.on('player:rename', (payload: { nickname?: string }) => {
      withSession((room, playerId) => {
        const res = renamePlayer(room, playerId, String(payload?.nickname ?? ''));
        if (!res.ok) return emitError(socket, res.errorAr ?? 'خطأ', res.errorEn ?? 'Error', res.errorCode);
        emitRoomState(room);
      });
    });

    socket.on('lobby:update', (payload: Partial<LobbySettings>) => {
      withSession((room, playerId) => {
        const res = updateLobbySettings(room, playerId, payload ?? {});
        if (!res.ok) return emitError(socket, res.errorAr ?? 'خطأ', res.errorEn ?? 'Error', res.errorCode);
        emitRoomState(room);
      });
    });

    socket.on('team:assign', (payload: { targetPlayerId?: string; team?: PlayerTeam }) => {
      withSession((room, playerId) => {
        const team = payload?.team;
        if (team !== 'red' && team !== 'blue' && team !== 'spectator') return;
        const res = assignTeam(room, playerId, String(payload?.targetPlayerId ?? ''), team);
        if (!res.ok) return emitError(socket, res.errorAr ?? 'خطأ', res.errorEn ?? 'Error', res.errorCode);
        emitRoomState(room);
        if (res.leaderMapChanged) emitLeaderMaps(room);
      });
    });

    socket.on('team:randomize', () => {
      withSession((room, playerId) => {
        const res = randomizeTeams(room, playerId);
        if (!res.ok) return emitError(socket, res.errorAr ?? 'خطأ', res.errorEn ?? 'Error', res.errorCode);
        emitRoomState(room);
        emitLeaderMaps(room);
      });
    });

    socket.on('leader:assign', (payload: { targetPlayerId?: string; team?: Team }) => {
      withSession((room, playerId) => {
        const team = payload?.team;
        if (team !== 'red' && team !== 'blue') return;
        const res = assignLeader(room, playerId, String(payload?.targetPlayerId ?? ''), team);
        if (!res.ok) return emitError(socket, res.errorAr ?? 'خطأ', res.errorEn ?? 'Error', res.errorCode);
        emitRoomState(room);
        emitLeaderMaps(room);
      });
    });

    socket.on('leader:resign', (payload?: { targetPlayerId?: string }) => {
      withSession((room, playerId) => {
        const targetId = payload?.targetPlayerId ? String(payload.targetPlayerId) : playerId;
        const res = resignLeader(room, playerId, targetId);
        if (!res.ok) return emitError(socket, res.errorAr ?? 'خطأ', res.errorEn ?? 'Error', res.errorCode);
        emitRoomState(room);
        emitLeaderMaps(room);
      });
    });

    socket.on('leader:randomize', () => {
      withSession((room, playerId) => {
        const res = randomizeLeaders(room, playerId);
        if (!res.ok) return emitError(socket, res.errorAr ?? 'خطأ', res.errorEn ?? 'Error', res.errorCode);
        emitRoomState(room);
        emitLeaderMaps(room);
      });
    });

    socket.on('game:start', () => {
      withSession((room, playerId) => {
        const res = startGame(room, playerId);
        if (!res.ok) return emitError(socket, res.errorAr ?? 'خطأ', res.errorEn ?? 'Error', res.errorCode);
        emitRoomState(room);
        emitLeaderMaps(room);
        broadcastEvents(room, res.emittedEvents);
      });
    });

    socket.on('clue:submit', (payload: { word?: string; number?: number; isUnlimited?: boolean }) => {
      withSession((room, playerId) => {
        const res = submitClue(room, playerId, String(payload?.word ?? ''), Number(payload?.number), Boolean(payload?.isUnlimited));
        if (!res.ok) return emitError(socket, res.errorAr ?? 'خطأ', res.errorEn ?? 'Error', res.errorCode);
        emitRoomState(room);
        broadcastEvents(room, res.emittedEvents);
      });
    });

    socket.on('card:guess', (payload: { cardIndex?: number }) => {
      withSession((room, playerId) => {
        const idx = Number(payload?.cardIndex);
        if (!Number.isInteger(idx)) return;
        const res = guessCard(room, playerId, idx);
        if (!res.ok) {
          if (res.errorCode !== 'already_revealed') {
            emitError(socket, res.errorAr ?? 'خطأ', res.errorEn ?? 'Error', res.errorCode);
          }
          return;
        }
        emitRoomState(room);
        if (res.leaderMapChanged) emitLeaderMaps(room);
        broadcastEvents(room, res.emittedEvents);
      });
    });

    socket.on('bomb:choose', (payload: { cardIndex?: number }) => {
      withSession((room, playerId) => {
        const idx = Number(payload?.cardIndex);
        if (!Number.isInteger(idx)) return;
        const res = chooseBombPenaltyCard(room, playerId, idx);
        if (!res.ok) return emitError(socket, res.errorAr ?? 'خطأ', res.errorEn ?? 'Error', res.errorCode);
        emitRoomState(room);
        emitLeaderMaps(room);
        broadcastEvents(room, res.emittedEvents);
      });
    });

    socket.on('turn:end', () => {
      withSession((room, playerId) => {
        const res = endTurn(room, playerId);
        if (!res.ok) return emitError(socket, res.errorAr ?? 'خطأ', res.errorEn ?? 'Error', res.errorCode);
        emitRoomState(room);
        broadcastEvents(room, res.emittedEvents);
      });
    });

    socket.on('round:new', () => {
      withSession((room, playerId) => {
        const res = returnToLobby(room, playerId);
        if (!res.ok) return emitError(socket, res.errorAr ?? 'خطأ', res.errorEn ?? 'Error', res.errorCode);
        emitRoomState(room);
        emitLeaderMaps(room);
      });
    });

    socket.on('disconnect', () => {
      leaveCurrentRoom(socket);
    });
  });

  return {
    getActiveRoomCount: () => rooms.size,
    stop: () => clearInterval(interval),
  };
}
