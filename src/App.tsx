import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import type {
  Language,
  LeaderMapPayload,
  LobbySettings,
  PlayerTeam,
  PublicRoomState,
  Team,
} from '../shared/gameTypes.ts';
import { formatEvent, TRANSLATIONS } from './lib/i18n.ts';
import { auth, signInWithGoogle, signOutGoogle } from './lib/firebase.ts';
import {
  assignLeaderFS,
  assignTeamFS,
  chooseBombPenaltyCardFS,
  createRoomFS,
  endTurnFS,
  guessCardFS,
  handleTimerExpiryFS,
  joinRoomFS,
  leaveRoomFS,
  randomizeLeadersFS,
  randomizeTeamsFS,
  renamePlayerFS,
  resignLeaderFS,
  returnToLobbyFS,
  startGameFS,
  submitClueFS,
  subscribeRoomFS,
  updateLobbySettingsFS,
} from './lib/firestoreGame.ts';
import { getClientWordPackCounts } from './lib/wordlists.ts';
import {
  getStoredLang,
  getStoredMuted,
  getStoredNickname,
  getStoredRoom,
  getStoredTheme,
  saveStoredLang,
  saveStoredMuted,
  saveStoredNickname,
  saveStoredRoom,
  saveStoredTheme,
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

  // Firebase Auth gate
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);

  // Active room state
  const [activeRoomCode, setActiveRoomCode] = useState<string | null>(null);
  const [room, setRoom] = useState<PublicRoomState | null>(null);
  const [leaderMap, setLeaderMap] = useState<LeaderMapPayload | null>(null);
  const [busy, setBusy] = useState(false);
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const packCounts = useMemo(() => getClientWordPackCounts(), []);
  const langRef = useRef(lang);
  langRef.current = lang;
  const toastIdRef = useRef(1);
  const lastSeenEventIdRef = useRef<string | null>(null);

  const pushToast = useCallback((message: string, tone: ToastItem['tone'] = 'info') => {
    if (!message) return;
    const id = toastIdRef.current++;
    setToasts((prev) => [...prev.slice(-3), { id, message, tone }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((item) => item.id !== id));
    }, 3600);
  }, []);

  // Read ?room=CODE from URL on first load
  const initialRoomFromUrl = useMemo(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      return (params.get('room') ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 5);
    } catch {
      return '';
    }
  }, []);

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

  // Listen to Firebase Auth state
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (firebaseUser) => {
      setUser(firebaseUser);
      setAuthReady(true);
    });
    return unsub;
  }, []);

  // Restore last room automatically once authenticated if ?room=CODE or stored room matches
  useEffect(() => {
    if (!authReady || !user || activeRoomCode) return;
    const saved = initialRoomFromUrl || getStoredRoom();
    const savedNick = getStoredNickname() || (user.displayName ?? '').trim().slice(0, 16);
    if (saved && saved.length === 5 && savedNick.length >= 2 && initialRoomFromUrl === saved) {
      // Only auto-rejoin on refresh when URL explicitly has ?room=CODE and user already joined it
      const storedRoom = getStoredRoom();
      if (storedRoom === saved) {
        setBusy(true);
        joinRoomFS(user.uid, saved, savedNick)
          .then((res) => {
            if (res.ok && res.code) {
              setActiveRoomCode(res.code);
            } else {
              saveStoredRoom('');
            }
          })
          .catch(() => {
            saveStoredRoom('');
          })
          .finally(() => setBusy(false));
      }
    }
  }, [authReady, user, activeRoomCode, initialRoomFromUrl]);

  // Subscribe to Firestore room updates
  useEffect(() => {
    if (!authReady || !user || !activeRoomCode) return;
    lastSeenEventIdRef.current = null;

    const unsubscribe = subscribeRoomFS(activeRoomCode, {
      onRoom: (nextRoom) => {
        setRoom(nextRoom);
        if (!nextRoom) {
          setActiveRoomCode(null);
          saveStoredRoom('');
          return;
        }
        // Sound & toast for newly arrived game event
        const newest = nextRoom.events[nextRoom.events.length - 1];
        if (newest && newest.id !== lastSeenEventIdRef.current) {
          const isInitial = lastSeenEventIdRef.current === null;
          lastSeenEventIdRef.current = newest.id;
          if (!isInitial) {
            const currentLang = langRef.current;
            switch (newest.type) {
              case 'reveal_own':
                soundFX.correct();
                break;
              case 'reveal_opponent':
              case 'reveal_neutral':
                soundFX.wrong();
                break;
              case 'shield_earned':
                soundFX.shieldGain();
                pushToast(formatEvent(newest, currentLang), 'success');
                break;
              case 'shield_used':
              case 'bomb_shield_saved':
              case 'reflector_shield_saved':
                soundFX.shieldUse();
                pushToast(formatEvent(newest, currentLang), 'success');
                break;
              case 'reflector_triggered':
              case 'reflector_reflected':
                soundFX.reflector();
                pushToast(formatEvent(newest, currentLang), 'info');
                break;
              case 'bomb_penalty_start':
              case 'bomb_instant_loss':
              case 'bomb_penalty_safety':
                soundFX.bomb();
                pushToast(formatEvent(newest, currentLang), 'error');
                break;
              case 'win':
                soundFX.win();
                break;
              default:
                break;
            }
          }
        }
      },
      onLeaderMap: (map) => setLeaderMap(map),
      onError: () => {
        pushToast(TRANSLATIONS[langRef.current].serverError, 'error');
      },
    });

    return unsubscribe;
  }, [authReady, user, activeRoomCode, pushToast]);

  const me = room?.players.find((p) => p.id === user?.uid) ?? null;

  // Host triggers automatic turn timer / 10s bomb timeout cleanly via Firestore transaction
  useEffect(() => {
    if (!room || !me?.isHost || !activeRoomCode) return;

    if (room.phase === 'bomb_choice' && room.bombChoice) {
      const waitMs = Math.max(0, room.bombChoice.endsAt - Date.now()) + 150;
      const timer = setTimeout(() => {
        void chooseBombPenaltyCardFS(activeRoomCode, null, null, true);
      }, waitMs);
      return () => clearTimeout(timer);
    }

    if ((room.phase === 'clue' || room.phase === 'guess') && room.turnEndsAt) {
      const waitMs = Math.max(0, room.turnEndsAt - Date.now()) + 200;
      const timer = setTimeout(() => {
        void handleTimerExpiryFS(activeRoomCode);
      }, waitMs);
      return () => clearTimeout(timer);
    }
  }, [room?.phase, room?.turnEndsAt, room?.bombChoice?.endsAt, me?.isHost, activeRoomCode]);

  const showFeedback = (res: { ok: boolean; errorAr?: string; errorEn?: string }) => {
    if (!res.ok) {
      const msg = langRef.current === 'ar' ? res.errorAr : res.errorEn;
      if (msg) pushToast(msg, 'error');
    }
  };

  const handleSignIn = async () => {
    setBusy(true);
    try {
      await signInWithGoogle();
    } catch {
      pushToast(lang === 'ar' ? 'تعذر تسجيل الدخول بحساب جوجل' : 'Google sign-in failed', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleSignOut = async () => {
    if (activeRoomCode && user) {
      try {
        await leaveRoomFS(activeRoomCode, user.uid);
      } catch {
        // ignore
      }
    }
    setActiveRoomCode(null);
    setRoom(null);
    setLeaderMap(null);
    saveStoredRoom('');
    await signOutGoogle();
  };

  const handleCreateRoom = async (nickname: string) => {
    if (!user) return;
    setBusy(true);
    try {
      saveStoredNickname(nickname);
      const res = await createRoomFS(user.uid, nickname);
      if (res.ok && res.code) {
        saveStoredRoom(res.code);
        setActiveRoomCode(res.code);
        try {
          const url = new URL(window.location.href);
          url.searchParams.set('room', res.code);
          window.history.replaceState({}, '', url.toString());
        } catch {
          // ignore
        }
      } else {
        showFeedback(res);
      }
    } catch {
      pushToast(TRANSLATIONS[lang].serverError, 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleJoinRoom = async (code: string, nickname: string) => {
    if (!user) return;
    setBusy(true);
    try {
      saveStoredNickname(nickname);
      const res = await joinRoomFS(user.uid, code, nickname);
      if (res.ok && res.code) {
        saveStoredRoom(res.code);
        setActiveRoomCode(res.code);
        try {
          const url = new URL(window.location.href);
          url.searchParams.set('room', res.code);
          window.history.replaceState({}, '', url.toString());
        } catch {
          // ignore
        }
        if (res.reconnected) {
          pushToast(TRANSLATIONS[lang].reconnectedToast, 'success');
        }
      } else {
        showFeedback(res);
      }
    } catch {
      pushToast(TRANSLATIONS[lang].serverError, 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleLeaveRoom = async () => {
    const code = activeRoomCode;
    setActiveRoomCode(null);
    setRoom(null);
    setLeaderMap(null);
    saveStoredRoom('');
    try {
      const url = new URL(window.location.href);
      url.searchParams.delete('room');
      window.history.replaceState({}, '', url.toString());
    } catch {
      // ignore
    }
    if (code && user) {
      try {
        await leaveRoomFS(code, user.uid);
      } catch {
        // ignore
      }
    }
  };

  const handleUpdateSettings = (patch: Partial<LobbySettings>) => {
    if (!activeRoomCode) return;
    void updateLobbySettingsFS(activeRoomCode, patch).catch(() =>
      pushToast(TRANSLATIONS[lang].serverError, 'error')
    );
  };

  const handleAssignTeam = (targetPlayerId: string, team: PlayerTeam) => {
    if (!activeRoomCode || !user) return;
    soundFX.click();
    void assignTeamFS(activeRoomCode, user.uid, targetPlayerId, team)
      .then(showFeedback)
      .catch(() => pushToast(TRANSLATIONS[lang].serverError, 'error'));
  };

  const handleAssignLeader = (targetPlayerId: string, team: Team) => {
    if (!activeRoomCode || !user) return;
    soundFX.click();
    void assignLeaderFS(activeRoomCode, user.uid, targetPlayerId, team)
      .then(showFeedback)
      .catch(() => pushToast(TRANSLATIONS[lang].serverError, 'error'));
  };

  const handleResignLeader = (targetPlayerId: string) => {
    if (!activeRoomCode || !user) return;
    soundFX.click();
    void resignLeaderFS(activeRoomCode, user.uid, targetPlayerId)
      .then(showFeedback)
      .catch(() => pushToast(TRANSLATIONS[lang].serverError, 'error'));
  };

  const handleRandomizeTeams = () => {
    if (!activeRoomCode) return;
    soundFX.click();
    void randomizeTeamsFS(activeRoomCode).catch(() =>
      pushToast(TRANSLATIONS[lang].serverError, 'error')
    );
  };

  const handleRandomizeLeaders = () => {
    if (!activeRoomCode) return;
    soundFX.click();
    void randomizeLeadersFS(activeRoomCode)
      .then(showFeedback)
      .catch(() => pushToast(TRANSLATIONS[lang].serverError, 'error'));
  };

  const handleStartGame = () => {
    if (!activeRoomCode) return;
    soundFX.flip();
    void startGameFS(activeRoomCode)
      .then(showFeedback)
      .catch(() => pushToast(TRANSLATIONS[lang].serverError, 'error'));
  };

  const handleRename = (nickname: string) => {
    if (!activeRoomCode || !user) return;
    saveStoredNickname(nickname);
    void renamePlayerFS(activeRoomCode, user.uid, nickname)
      .then(showFeedback)
      .catch(() => pushToast(TRANSLATIONS[lang].serverError, 'error'));
  };

  const handleSubmitClue = (word: string, num: number, isUnlimited: boolean) => {
    if (!activeRoomCode || !me) return;
    soundFX.click();
    void submitClueFS(activeRoomCode, me, word, num, isUnlimited)
      .then(showFeedback)
      .catch(() => pushToast(TRANSLATIONS[lang].serverError, 'error'));
  };

  const handleGuessCard = (cardIndex: number) => {
    if (!activeRoomCode || !me) return;
    soundFX.flip();
    void guessCardFS(activeRoomCode, me, cardIndex)
      .then(showFeedback)
      .catch(() => pushToast(TRANSLATIONS[lang].serverError, 'error'));
  };

  const handleChooseBombCard = (cardIndex: number) => {
    if (!activeRoomCode || !me) return;
    soundFX.flip();
    void chooseBombPenaltyCardFS(activeRoomCode, me, cardIndex, false)
      .then(showFeedback)
      .catch(() => pushToast(TRANSLATIONS[lang].serverError, 'error'));
  };

  const handleEndTurn = () => {
    if (!activeRoomCode || !me) return;
    soundFX.click();
    void endTurnFS(activeRoomCode, me).catch(() =>
      pushToast(TRANSLATIONS[lang].serverError, 'error')
    );
  };

  const handleNewRound = () => {
    if (!activeRoomCode) return;
    soundFX.click();
    void returnToLobbyFS(activeRoomCode).catch(() =>
      pushToast(TRANSLATIONS[lang].serverError, 'error')
    );
  };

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
          user={user}
          authReady={authReady}
          initialRoomCode={initialRoomFromUrl}
          initialNickname={getStoredNickname()}
          busy={busy}
          onSignIn={handleSignIn}
          onSignOut={handleSignOut}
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
