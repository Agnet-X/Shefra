import { useCallback, useEffect, useRef, useState } from 'react';
import type {
  GameEventLog,
  Language,
  LeaderMapPayload,
  LobbySettings,
  PlayerTeam,
  PublicRoomState,
  Team,
} from '../shared/gameTypes.ts';
import { formatEvent, TRANSLATIONS } from './lib/i18n.ts';
import {
  getSocket,
  getStoredLang,
  getStoredMuted,
  getStoredNickname,
  getStoredRoom,
  getStoredTheme,
  getStoredToken,
  saveStoredLang,
  saveStoredMuted,
  saveStoredNickname,
  saveStoredRoom,
  saveStoredTheme,
  saveStoredToken,
} from './lib/socket.ts';
import { setSoundMuted, soundFX } from './lib/sound.ts';
import { TopBar } from './components/TopBar.tsx';
import { RulesModal } from './components/RulesModal.tsx';
import { LandingScreen } from './components/LandingScreen.tsx';
import { LobbyScreen } from './components/LobbyScreen.tsx';
import { GameScreen } from './components/GameScreen.tsx';

interface ToastItem {
  id: number;
  message: string;
  tone: 'error' | 'info' | 'success';
}

export default function App() {
  const [lang, setLang] = useState<Language>(() => getStoredLang());
  const [theme, setTheme] = useState<'light' | 'dark'>(() => getStoredTheme());
  const [muted, setMuted] = useState<boolean>(() => {
    const m = getStoredMuted();
    setSoundMuted(m);
    return m;
  });
  const [rulesOpen, setRulesOpen] = useState(false);
  const [room, setRoom] = useState<PublicRoomState | null>(null);
  const [leaderMap, setLeaderMap] = useState<LeaderMapPayload | null>(null);
  const [myPlayerId, setMyPlayerId] = useState<string | null>(null);
  const [packCounts, setPackCounts] = useState<Record<string, number>>({});
  const [busy, setBusy] = useState(false);
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const langRef = useRef(lang);
  langRef.current = lang;
  const toastIdRef = useRef(1);

  const pushToast = useCallback((message: string, tone: ToastItem['tone'] = 'info') => {
    if (!message) return;
    const id = toastIdRef.current++;
    setToasts((prev) => [...prev.slice(-3), { id, message, tone }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((item) => item.id !== id));
    }, 3600);
  }, []);

  // Read ?room=CODE from URL on first load
  const initialRoomFromUrl = (() => {
    try {
      const params = new URLSearchParams(window.location.search);
      return (params.get('room') ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 5);
    } catch {
      return '';
    }
  })();

  // Sync document dir/lang & dark class
  useEffect(() => {
    document.documentElement.lang = lang;
    document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr';
    saveStoredLang(lang);
  }, [lang]);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark');
    saveStoredTheme(theme);
  }, [theme]);

  useEffect(() => {
    setSoundMuted(muted);
    saveStoredMuted(muted);
  }, [muted]);

  // Wire Socket.IO listeners
  useEffect(() => {
    const socket = getSocket();

    const onWordPacks = (counts: Record<string, number>) => {
      setPackCounts(counts ?? {});
    };

    const onJoined = (payload: { code: string; playerId: string; token: string; reconnected: boolean }) => {
      setMyPlayerId(payload.playerId);
      saveStoredToken(payload.token);
      saveStoredRoom(payload.code);
      setBusy(false);

      // Update URL cleanly with ?room=CODE
      try {
        const url = new URL(window.location.href);
        url.searchParams.set('room', payload.code);
        window.history.replaceState({}, '', url.toString());
      } catch {
        // ignore
      }

      if (payload.reconnected) {
        pushToast(TRANSLATIONS[langRef.current].reconnectedToast, 'success');
      }
    };

    const onState = (state: PublicRoomState) => {
      setRoom(state);
    };

    const onLeaderMap = (map: LeaderMapPayload | null) => {
      setLeaderMap(map);
    };

    const onEvent = (ev: GameEventLog) => {
      const currentLang = langRef.current;
      switch (ev.type) {
        case 'reveal_own':
          soundFX.correct();
          break;
        case 'reveal_opponent':
        case 'reveal_neutral':
          soundFX.wrong();
          break;
        case 'shield_earned':
          soundFX.shieldGain();
          pushToast(formatEvent(ev, currentLang), 'success');
          break;
        case 'shield_used':
        case 'bomb_shield_saved':
        case 'reflector_shield_saved':
          soundFX.shieldUse();
          pushToast(formatEvent(ev, currentLang), 'success');
          break;
        case 'reflector_triggered':
        case 'reflector_reflected':
          soundFX.reflector();
          pushToast(formatEvent(ev, currentLang), 'info');
          break;
        case 'bomb_penalty_start':
        case 'bomb_instant_loss':
        case 'bomb_penalty_safety':
          soundFX.bomb();
          pushToast(formatEvent(ev, currentLang), 'error');
          break;
        case 'win':
          soundFX.win();
          break;
        default:
          break;
      }
    };

    const onHostChanged = (payload: { newHostNickname: string }) => {
      pushToast(`${TRANSLATIONS[langRef.current].hostChangedToast} ${payload.newHostNickname}`, 'info');
    };

    const onError = (payload: { messageAr?: string; messageEn?: string }) => {
      setBusy(false);
      const msg = langRef.current === 'ar' ? payload.messageAr : payload.messageEn;
      pushToast(msg ?? TRANSLATIONS[langRef.current].serverError, 'error');
    };

    const onReconnect = () => {
      const savedRoom = getStoredRoom();
      const savedNick = getStoredNickname();
      const token = getStoredToken();
      if (savedRoom && savedNick && token) {
        socket.emit('room:join', { code: savedRoom, nickname: savedNick, token });
      }
    };

    socket.on('meta:wordpacks', onWordPacks);
    socket.on('room:joined', onJoined);
    socket.on('room:state', onState);
    socket.on('room:leaderMap', onLeaderMap);
    socket.on('game:event', onEvent);
    socket.on('host:changed', onHostChanged);
    socket.on('error', onError);
    socket.io.on('reconnect', onReconnect);

    return () => {
      socket.off('meta:wordpacks', onWordPacks);
      socket.off('room:joined', onJoined);
      socket.off('room:state', onState);
      socket.off('room:leaderMap', onLeaderMap);
      socket.off('game:event', onEvent);
      socket.off('host:changed', onHostChanged);
      socket.off('error', onError);
      socket.io.off('reconnect', onReconnect);
    };
  }, [pushToast]);

  const handleCreateRoom = (nickname: string) => {
    setBusy(true);
    saveStoredNickname(nickname);
    getSocket().emit('room:create', { nickname, token: getStoredToken() });
  };

  const handleJoinRoom = (code: string, nickname: string) => {
    setBusy(true);
    saveStoredNickname(nickname);
    getSocket().emit('room:join', { code, nickname, token: getStoredToken() });
  };

  const handleLeaveRoom = () => {
    getSocket().emit('room:leave');
    saveStoredRoom('');
    setRoom(null);
    setLeaderMap(null);
    setMyPlayerId(null);
    try {
      const url = new URL(window.location.href);
      url.searchParams.delete('room');
      window.history.replaceState({}, '', url.toString());
    } catch {
      // ignore
    }
  };

  const handleUpdateSettings = (patch: Partial<LobbySettings>) => {
    getSocket().emit('lobby:update', patch);
  };

  const handleAssignTeam = (targetPlayerId: string, team: PlayerTeam) => {
    soundFX.click();
    getSocket().emit('team:assign', { targetPlayerId, team });
  };

  const handleAssignLeader = (targetPlayerId: string, team: Team) => {
    soundFX.click();
    getSocket().emit('leader:assign', { targetPlayerId, team });
  };

  const handleResignLeader = (targetPlayerId: string) => {
    soundFX.click();
    getSocket().emit('leader:resign', { targetPlayerId });
  };

  const handleRandomizeTeams = () => {
    soundFX.click();
    getSocket().emit('team:randomize');
  };

  const handleRandomizeLeaders = () => {
    soundFX.click();
    getSocket().emit('leader:randomize');
  };

  const handleStartGame = () => {
    soundFX.flip();
    getSocket().emit('game:start');
  };

  const handleRename = (nickname: string) => {
    saveStoredNickname(nickname);
    getSocket().emit('player:rename', { nickname });
  };

  const handleSubmitClue = (word: string, num: number, isUnlimited: boolean) => {
    soundFX.click();
    getSocket().emit('clue:submit', { word, number: num, isUnlimited });
  };

  const handleGuessCard = (cardIndex: number) => {
    soundFX.flip();
    getSocket().emit('card:guess', { cardIndex });
  };

  const handleChooseBombCard = (cardIndex: number) => {
    soundFX.flip();
    getSocket().emit('bomb:choose', { cardIndex });
  };

  const handleEndTurn = () => {
    soundFX.click();
    getSocket().emit('turn:end');
  };

  const handleNewRound = () => {
    soundFX.click();
    getSocket().emit('round:new');
  };

  const me = room?.players.find((p) => p.id === myPlayerId) ?? null;

  return (
    <div className="min-h-screen bg-[#F3F1EC] dark:bg-[#0B1120] text-slate-900 dark:text-slate-100 transition-colors">
      <TopBar
        lang={lang}
        theme={theme}
        muted={muted}
        roomCode={room?.code ?? null}
        onToggleLang={() => setLang((l) => (l === 'ar' ? 'en' : 'ar'))}
        onToggleTheme={() => setTheme((th) => (th === 'light' ? 'dark' : 'light'))}
        onToggleMute={() => setMuted((m) => !m)}
        onOpenRules={() => setRulesOpen(true)}
        onLeaveRoom={room ? handleLeaveRoom : undefined}
      />

      {/* Toast Notifications */}
      {toasts.length > 0 && (
        <div
          className="fixed top-16 inset-x-0 z-50 flex flex-col items-center gap-2 px-4 pointer-events-none"
          aria-live="polite"
        >
          {toasts.map((toast) => (
            <div
              key={toast.id}
              className={`animate-toast-in pointer-events-auto max-w-md px-4 py-2.5 rounded-xl text-sm font-bold shadow-lg border ${
                toast.tone === 'error'
                  ? 'bg-rose-700 text-white border-rose-800'
                  : toast.tone === 'success'
                  ? 'bg-emerald-700 text-white border-emerald-800'
                  : 'bg-slate-900 dark:bg-white text-white dark:text-slate-900 border-slate-800 dark:border-slate-200'
              }`}
            >
              {toast.message}
            </div>
          ))}
        </div>
      )}

      {!room && (
        <LandingScreen
          lang={lang}
          initialRoomCode={initialRoomFromUrl}
          initialNickname={getStoredNickname()}
          busy={busy}
          onCreateRoom={handleCreateRoom}
          onJoinRoom={handleJoinRoom}
          onError={(msg) => pushToast(msg, 'error')}
        />
      )}

      {room && room.phase === 'lobby' && (
        <LobbyScreen
          room={room}
          me={me}
          lang={lang}
          packCounts={packCounts}
          onUpdateSettings={handleUpdateSettings}
          onAssignTeam={handleAssignTeam}
          onAssignLeader={handleAssignLeader}
          onResignLeader={handleResignLeader}
          onRandomizeTeams={handleRandomizeTeams}
          onRandomizeLeaders={handleRandomizeLeaders}
          onStartGame={handleStartGame}
          onRename={handleRename}
        />
      )}

      {room && room.phase !== 'lobby' && (
        <GameScreen
          room={room}
          me={me}
          leaderMap={leaderMap}
          lang={lang}
          onSubmitClue={handleSubmitClue}
          onGuessCard={handleGuessCard}
          onChooseBombCard={handleChooseBombCard}
          onEndTurn={handleEndTurn}
          onNewRound={handleNewRound}
          onError={(msg) => pushToast(msg, 'error')}
        />
      )}

      <RulesModal lang={lang} open={rulesOpen} onClose={() => setRulesOpen(false)} />
    </div>
  );
}
