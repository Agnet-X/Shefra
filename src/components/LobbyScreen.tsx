import { Check, Copy, Crown, Link2, Pencil, Play, Shuffle, UserCog, Users } from 'lucide-react';
import { useState, type DragEvent } from 'react';
import {
  BOARD_MODES,
  GAME_CONFIG,
  WORD_PACKS,
  type Language,
  type LobbySettings,
  type PlayerTeam,
  type PublicPlayer,
  type PublicRoomState,
  type Team,
  type WordPackId,
} from '../../shared/gameTypes.ts';
import { parseCustomWords } from '../../shared/clueValidation.ts';
import { TRANSLATIONS } from '../lib/i18n.ts';

interface LobbyScreenProps {
  room: PublicRoomState;
  me: PublicPlayer | null;
  lang: Language;
  packCounts: Record<string, number>;
  onUpdateSettings: (patch: Partial<LobbySettings>) => void;
  onAssignTeam: (targetPlayerId: string, team: PlayerTeam) => void;
  onAssignLeader: (targetPlayerId: string, team: Team) => void;
  onResignLeader: (targetPlayerId: string) => void;
  onRandomizeTeams: () => void;
  onRandomizeLeaders: () => void;
  onStartGame: () => void;
  onRename: (newNick: string) => void;
}

export function LobbyScreen({
  room,
  me,
  lang,
  packCounts,
  onUpdateSettings,
  onAssignTeam,
  onAssignLeader,
  onResignLeader,
  onRandomizeTeams,
  onRandomizeLeaders,
  onStartGame,
  onRename,
}: LobbyScreenProps) {
  const t = TRANSLATIONS[lang];
  const isAr = lang === 'ar';
  const isHost = Boolean(me?.isHost);

  const [copiedCode, setCopiedCode] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [editingName, setEditingName] = useState(false);
  const [nickDraft, setNickDraft] = useState(me?.nickname ?? '');
  const [customText, setCustomText] = useState(room.settings.customWords.join('\n'));
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [dropZone, setDropZone] = useState<PlayerTeam | null>(null);

  const redPlayers = room.players.filter((p) => p.team === 'red');
  const bluePlayers = room.players.filter((p) => p.team === 'blue');
  const spectators = room.players.filter((p) => p.team === 'spectator');

  const redLeader = redPlayers.find((p) => p.isLeader);
  const blueLeader = bluePlayers.find((p) => p.isLeader);
  const requiredWords = BOARD_MODES[room.settings.mode].total;
  const customParsed = parseCustomWords(customText);
  const hasEnoughWords =
    room.settings.wordPack === 'custom'
      ? customParsed.length >= requiredWords
      : (packCounts[room.settings.wordPack] ?? requiredWords) >= requiredWords;

  const canStart = Boolean(redLeader && blueLeader && hasEnoughWords);

  const shareUrl =
    typeof window !== 'undefined'
      ? `${window.location.origin}${window.location.pathname}?room=${room.code}`
      : `?room=${room.code}`;

  const copyCode = async () => {
    try {
      await navigator.clipboard.writeText(room.code);
      setCopiedCode(true);
      setTimeout(() => setCopiedCode(false), 1600);
    } catch {
      // ignore
    }
  };

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 1600);
    } catch {
      // ignore
    }
  };

  const handleSaveRename = () => {
    if (nickDraft.trim()) {
      onRename(nickDraft.trim());
    }
    setEditingName(false);
  };

  const handleCustomBlur = () => {
    if (!isHost) return;
    onUpdateSettings({ customWords: parseCustomWords(customText) });
  };

  const handleDragStart = (e: DragEvent, playerId: string) => {
    const canDrag = isHost || playerId === me?.id;
    if (!canDrag) return;
    setDraggingId(playerId);
    e.dataTransfer.setData('text/plain', playerId);
    e.dataTransfer.effectAllowed = 'move';
  };

  const handleDrop = (e: DragEvent, team: PlayerTeam) => {
    e.preventDefault();
    setDropZone(null);
    const id = e.dataTransfer.getData('text/plain') || draggingId;
    setDraggingId(null);
    if (!id) return;
    if (isHost || id === me?.id) {
      onAssignTeam(id, team);
    }
  };

  const renderPlayerCard = (p: PublicPlayer) => {
    const isMe = p.id === me?.id;
    const canManageThis = isHost || isMe;
    const teamHasLeader = p.team === 'red' ? Boolean(redLeader) : p.team === 'blue' ? Boolean(blueLeader) : false;
    const canClaimLeader =
      (p.team === 'red' || p.team === 'blue') && !p.isLeader && (isHost || !teamHasLeader);
    const canResignLeader = p.isLeader && (isHost || isMe);

    return (
      <div
        key={p.id}
        draggable={canManageThis && !editingName}
        onDragStart={(e) => handleDragStart(e, p.id)}
        onDragEnd={() => {
          setDraggingId(null);
          setDropZone(null);
        }}
        className={`flex flex-col gap-2 p-2.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 ${
          canManageThis ? 'cursor-grab active:cursor-grabbing' : ''
        } ${!p.connected ? 'opacity-55' : ''}`}
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 min-w-0">
            {p.isLeader && (
              <Crown className={`w-4 h-4 shrink-0 ${p.team === 'red' ? 'text-red-600' : 'text-blue-600'}`} />
            )}
            <span className="font-semibold text-sm text-slate-900 dark:text-slate-100 truncate">
              {p.nickname}
            </span>
            <span className="text-[11px] text-slate-500 dark:text-slate-400 whitespace-nowrap">
              {[
                isMe ? t.you : '',
                p.isHost ? t.host : '',
                p.isLeader ? t.spymaster : '',
                !p.connected ? t.disconnected : '',
              ]
                .filter(Boolean)
                .join(' · ')}
            </span>
          </div>
          {isMe && !editingName && (
            <button
              type="button"
              onClick={() => {
                setNickDraft(p.nickname);
                setEditingName(true);
              }}
              className="p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
              title={t.editName}
            >
              <Pencil className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        {isMe && editingName && (
          <div className="flex items-center gap-1.5">
            <input
              type="text"
              value={nickDraft}
              maxLength={16}
              onChange={(e) => setNickDraft(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && handleSaveRename()}
              className="flex-1 min-w-0 px-2 py-1 text-xs rounded-lg bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700"
            />
            <button
              type="button"
              onClick={handleSaveRename}
              className="px-2 py-1 text-xs font-bold rounded-lg bg-slate-900 dark:bg-white text-white dark:text-slate-900 cursor-pointer"
            >
              {t.save}
            </button>
            <button
              type="button"
              onClick={() => setEditingName(false)}
              className="px-2 py-1 text-xs rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            >
              {t.cancel}
            </button>
          </div>
        )}

        {canManageThis && (
          <div className="flex flex-wrap items-center gap-1">
            {p.team !== 'red' && (
              <button
                type="button"
                onClick={() => onAssignTeam(p.id, 'red')}
                className="px-2 py-0.5 rounded-md text-[11px] font-bold bg-red-50 dark:bg-red-950/40 text-red-700 dark:text-red-300 hover:bg-red-100 dark:hover:bg-red-900/50 cursor-pointer"
              >
                {t.moveRed}
              </button>
            )}
            {p.team !== 'blue' && (
              <button
                type="button"
                onClick={() => onAssignTeam(p.id, 'blue')}
                className="px-2 py-0.5 rounded-md text-[11px] font-bold bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300 hover:bg-blue-100 dark:hover:bg-blue-900/50 cursor-pointer"
              >
                {t.moveBlue}
              </button>
            )}
            {p.team !== 'spectator' && (
              <button
                type="button"
                onClick={() => onAssignTeam(p.id, 'spectator')}
                className="px-2 py-0.5 rounded-md text-[11px] font-medium bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700 cursor-pointer"
              >
                {t.moveSpec}
              </button>
            )}
            {canClaimLeader && (
              <button
                type="button"
                onClick={() => onAssignLeader(p.id, p.team as Team)}
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-bold bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300 hover:bg-amber-100 dark:hover:bg-amber-900/50 cursor-pointer"
              >
                <Crown className="w-3 h-3" />
                {isMe ? t.becomeLeader : t.makeLeader}
              </button>
            )}
            {canResignLeader && (
              <button
                type="button"
                onClick={() => onResignLeader(p.id)}
                className="px-2 py-0.5 rounded-md text-[11px] font-medium bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700 cursor-pointer"
              >
                {t.stepDownLeader}
              </button>
            )}
          </div>
        )}
      </div>
    );
  };

  return (
    <main className="max-w-7xl mx-auto px-4 sm:px-6 py-6 sm:py-8 space-y-6">
      {/* Room Code & Share Strip */}
      <section className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
        <div>
          <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
            {t.roomCode} · {room.players.filter((p) => p.connected).length} {t.players}
          </div>
          <div className="mt-1 flex items-center gap-3">
            <span dir="ltr" className="font-code text-3xl sm:text-4xl font-bold tracking-[0.2em] text-slate-900 dark:text-white">
              {room.code}
            </span>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={copyCode}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-sm font-bold text-slate-800 dark:text-slate-100 transition-colors cursor-pointer"
          >
            {copiedCode ? <Check className="w-4 h-4 text-emerald-600" /> : <Copy className="w-4 h-4" />}
            <span>{copiedCode ? t.copied : t.copyCode}</span>
          </button>
          <button
            type="button"
            onClick={copyLink}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-slate-900 dark:bg-white hover:bg-slate-800 dark:hover:bg-slate-100 text-sm font-bold text-white dark:text-slate-900 transition-colors cursor-pointer"
          >
            {copiedLink ? <Check className="w-4 h-4 text-emerald-400 dark:text-emerald-600" /> : <Link2 className="w-4 h-4" />}
            <span>{copiedLink ? t.copied : t.copyLink}</span>
          </button>
        </div>
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Teams & Players Column */}
        <section className="lg:col-span-7 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-sm text-slate-600 dark:text-slate-400">
              <Users className="w-4 h-4" />
              <span>{t.dragHint}</span>
            </div>
            {isHost && (
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={onRandomizeTeams}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-800 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                >
                  <Shuffle className="w-3.5 h-3.5" />
                  <span>{t.randomizeTeams}</span>
                </button>
                <button
                  type="button"
                  onClick={onRandomizeLeaders}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-800 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                >
                  <UserCog className="w-3.5 h-3.5" />
                  <span>{t.randomizeLeaders}</span>
                </button>
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {/* Red Team Drop Zone */}
            <div
              onDragOver={(e) => {
                if (!isHost && draggingId !== me?.id) return;
                e.preventDefault();
                setDropZone('red');
              }}
              onDragLeave={() => setDropZone(null)}
              onDrop={(e) => handleDrop(e, 'red')}
              className={`rounded-2xl p-4 border transition-colors min-h-[190px] space-y-2.5 ${
                dropZone === 'red'
                  ? 'bg-red-100/80 dark:bg-red-950/50 border-red-500'
                  : 'bg-red-50/70 dark:bg-red-950/20 border-red-200/80 dark:border-red-900/50'
              }`}
            >
              <div className="flex items-center justify-between gap-2 pb-2 border-b border-red-200/70 dark:border-red-900/50">
                <div className="flex items-center gap-2">
                  <h3 className="font-display font-bold text-red-800 dark:text-red-300">
                    ◆ {t.redTeam}
                  </h3>
                  <span className="text-xs font-code font-semibold text-red-700 dark:text-red-400">
                    {redPlayers.length}
                  </span>
                </div>
                {me && me.team !== 'red' && (
                  <button
                    type="button"
                    onClick={() => onAssignTeam(me.id, 'red')}
                    className="px-2.5 py-1 rounded-lg text-[11px] font-bold bg-red-700 hover:bg-red-800 text-white transition-colors cursor-pointer"
                  >
                    {t.joinTeam}
                  </button>
                )}
              </div>
              {redPlayers.length === 0 ? (
                <p className="text-xs text-red-700/60 dark:text-red-300/50 py-6 text-center">
                  {isAr ? 'لا يوجد لاعبون بعد' : 'No players yet'}
                </p>
              ) : (
                redPlayers.map(renderPlayerCard)
              )}
            </div>

            {/* Blue Team Drop Zone */}
            <div
              onDragOver={(e) => {
                if (!isHost && draggingId !== me?.id) return;
                e.preventDefault();
                setDropZone('blue');
              }}
              onDragLeave={() => setDropZone(null)}
              onDrop={(e) => handleDrop(e, 'blue')}
              className={`rounded-2xl p-4 border transition-colors min-h-[190px] space-y-2.5 ${
                dropZone === 'blue'
                  ? 'bg-blue-100/80 dark:bg-blue-950/50 border-blue-500'
                  : 'bg-blue-50/70 dark:bg-blue-950/20 border-blue-200/80 dark:border-blue-900/50'
              }`}
            >
              <div className="flex items-center justify-between gap-2 pb-2 border-b border-blue-200/70 dark:border-blue-900/50">
                <div className="flex items-center gap-2">
                  <h3 className="font-display font-bold text-blue-800 dark:text-blue-300">
                    ● {t.blueTeam}
                  </h3>
                  <span className="text-xs font-code font-semibold text-blue-700 dark:text-blue-400">
                    {bluePlayers.length}
                  </span>
                </div>
                {me && me.team !== 'blue' && (
                  <button
                    type="button"
                    onClick={() => onAssignTeam(me.id, 'blue')}
                    className="px-2.5 py-1 rounded-lg text-[11px] font-bold bg-blue-700 hover:bg-blue-800 text-white transition-colors cursor-pointer"
                  >
                    {t.joinTeam}
                  </button>
                )}
              </div>
              {bluePlayers.length === 0 ? (
                <p className="text-xs text-blue-700/60 dark:text-blue-300/50 py-6 text-center">
                  {isAr ? 'لا يوجد لاعبون بعد' : 'No players yet'}
                </p>
              ) : (
                bluePlayers.map(renderPlayerCard)
              )}
            </div>
          </div>

          {/* Spectators Drop Zone */}
          <div
            onDragOver={(e) => {
              if (!isHost && draggingId !== me?.id) return;
              e.preventDefault();
              setDropZone('spectator');
            }}
            onDragLeave={() => setDropZone(null)}
            onDrop={(e) => handleDrop(e, 'spectator')}
            className={`rounded-2xl p-4 border transition-colors space-y-2.5 ${
              dropZone === 'spectator'
                ? 'bg-slate-200 dark:bg-slate-800 border-slate-500'
                : 'bg-slate-100/80 dark:bg-slate-900/60 border-slate-200 dark:border-slate-800'
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <h3 className="font-display font-bold text-sm text-slate-700 dark:text-slate-300">
                  {t.spectators}
                </h3>
                <span className="text-xs font-code font-semibold text-slate-500">
                  {spectators.length}
                </span>
              </div>
              {me && me.team !== 'spectator' && (
                <button
                  type="button"
                  onClick={() => onAssignTeam(me.id, 'spectator')}
                  className="px-2.5 py-1 rounded-lg text-[11px] font-bold bg-slate-700 hover:bg-slate-800 dark:bg-slate-200 dark:hover:bg-white text-white dark:text-slate-900 transition-colors cursor-pointer"
                >
                  {t.moveSpec}
                </button>
              )}
            </div>
            {spectators.length > 0 && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {spectators.map(renderPlayerCard)}
              </div>
            )}
          </div>
        </section>

        {/* Settings & Start Column */}
        <section className="lg:col-span-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 sm:p-6 space-y-5">
          <div>
            <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
              {t.settings}
            </h2>
            {!isHost && (
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                {t.readOnlySettings}
              </p>
            )}
          </div>

          {/* Board Mode */}
          <div>
            <div className="text-xs font-bold text-slate-600 dark:text-slate-400 mb-2">{t.gameMode}</div>
            <div className="grid grid-cols-2 gap-2">
              {(['normal', 'big'] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  disabled={!isHost}
                  onClick={() => onUpdateSettings({ mode: m })}
                  className={`px-3 py-2.5 rounded-xl text-sm font-bold border transition-colors cursor-pointer disabled:cursor-default ${
                    room.settings.mode === m
                      ? 'bg-slate-900 dark:bg-white text-white dark:text-slate-900 border-slate-900 dark:border-white'
                      : 'bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-700'
                  }`}
                >
                  {m === 'normal' ? t.modeNormal : t.modeBig}
                </button>
              ))}
            </div>
          </div>

          {/* Turn Timer */}
          <div>
            <div className="text-xs font-bold text-slate-600 dark:text-slate-400 mb-2">{t.turnTimer}</div>
            <div className="grid grid-cols-4 gap-1.5">
              {GAME_CONFIG.TURN_TIMER_OPTIONS.map((sec) => (
                <button
                  key={sec}
                  type="button"
                  disabled={!isHost}
                  onClick={() => onUpdateSettings({ turnTimerSec: sec })}
                  className={`py-2 rounded-xl text-xs font-bold border transition-colors cursor-pointer disabled:cursor-default tabular-nums ${
                    room.settings.turnTimerSec === sec
                      ? 'bg-slate-900 dark:bg-white text-white dark:text-slate-900 border-slate-900 dark:border-white'
                      : 'bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-700'
                  }`}
                >
                  {sec === 0 ? t.noTimer : `${sec}${t.seconds}`}
                </button>
              ))}
            </div>
          </div>

          {/* Starting Team */}
          <div>
            <div className="text-xs font-bold text-slate-600 dark:text-slate-400 mb-2">{t.startingTeam}</div>
            <div className="grid grid-cols-3 gap-1.5">
              {([
                ['random', t.random],
                ['red', t.redShort],
                ['blue', t.blueShort],
              ] as const).map(([val, label]) => (
                <button
                  key={val}
                  type="button"
                  disabled={!isHost}
                  onClick={() => onUpdateSettings({ startingTeamSetting: val })}
                  className={`py-2 rounded-xl text-xs font-bold border transition-colors cursor-pointer disabled:cursor-default ${
                    room.settings.startingTeamSetting === val
                      ? val === 'red'
                        ? 'bg-red-700 text-white border-red-700'
                        : val === 'blue'
                        ? 'bg-blue-700 text-white border-blue-700'
                        : 'bg-slate-900 dark:bg-white text-white dark:text-slate-900 border-slate-900 dark:border-white'
                      : 'bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          {/* Special Card Toggles */}
          <div>
            <div className="text-xs font-bold text-slate-600 dark:text-slate-400 mb-2">{t.specialCards}</div>
            <div className="grid grid-cols-3 gap-2">
              {([
                ['enableReflector', '🪞', t.reflector],
                ['enableBomb', '💣', t.bomb],
                ['enableShield', '🛡️', t.shield],
              ] as const).map(([key, icon, label]) => {
                const active = room.settings[key];
                return (
                  <button
                    key={key}
                    type="button"
                    disabled={!isHost}
                    onClick={() => onUpdateSettings({ [key]: !active })}
                    className={`py-2.5 px-2 rounded-xl text-xs font-bold border transition-colors cursor-pointer disabled:cursor-default flex flex-col items-center gap-1 ${
                      active
                        ? 'bg-amber-50 dark:bg-amber-950/30 text-slate-900 dark:text-amber-100 border-amber-400/70 dark:border-amber-600/60'
                        : 'bg-slate-50 dark:bg-slate-800/50 text-slate-400 dark:text-slate-500 border-slate-200 dark:border-slate-800 line-through'
                    }`}
                  >
                    <span className="text-base">{icon}</span>
                    <span>{label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Word Pack */}
          <div>
            <label htmlFor="wordpack-select" className="block text-xs font-bold text-slate-600 dark:text-slate-400 mb-2">
              {t.wordPack}
            </label>
            <select
              id="wordpack-select"
              disabled={!isHost}
              value={room.settings.wordPack}
              onChange={(e) => onUpdateSettings({ wordPack: e.target.value as WordPackId })}
              className="w-full px-3 py-2.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-sm font-semibold text-slate-900 dark:text-slate-100 disabled:opacity-75"
            >
              {WORD_PACKS.map((wp) => (
                <option key={wp.id} value={wp.id}>
                  {isAr ? wp.labelAr : wp.labelEn}
                  {wp.id !== 'custom' && packCounts[wp.id] ? ` (${packCounts[wp.id]})` : ''}
                </option>
              ))}
            </select>

            {room.settings.wordPack === 'custom' && (
              <div className="mt-2.5 space-y-1.5">
                <textarea
                  disabled={!isHost}
                  rows={4}
                  value={isHost ? customText : room.settings.customWords.join('\n')}
                  onChange={(e) => setCustomText(e.target.value)}
                  onBlur={handleCustomBlur}
                  placeholder={t.customWordsPlaceholder}
                  className="w-full p-3 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs text-slate-900 dark:text-slate-100"
                />
                <div className={`text-xs font-medium tabular-nums ${hasEnoughWords ? 'text-emerald-700 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}`}>
                  {isHost ? customParsed.length : room.settings.customWords.length} {t.customWordsCount}
                  {!hasEnoughWords && ` · ${t.needMoreWords} ${requiredWords}`}
                </div>
              </div>
            )}
          </div>

          {/* Start Action */}
          <div className="pt-2 border-t border-slate-200 dark:border-slate-800 space-y-2">
            {isHost ? (
              <>
                <button
                  type="button"
                  disabled={!canStart}
                  onClick={onStartGame}
                  className="w-full flex items-center justify-center gap-2 px-6 py-3.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 disabled:bg-slate-300 dark:disabled:bg-slate-800 disabled:text-slate-500 text-white font-display font-bold text-base transition-colors cursor-pointer disabled:cursor-not-allowed"
                >
                  <Play className="w-5 h-5" />
                  <span>{t.startGame}</span>
                </button>
                {(!redLeader || !blueLeader) && (
                  <p className="text-xs text-center text-amber-700 dark:text-amber-400 font-medium">
                    {t.needTwoLeaders}
                  </p>
                )}
              </>
            ) : (
              <div className="py-3 px-4 rounded-xl bg-slate-100 dark:bg-slate-800/70 text-center text-sm font-medium text-slate-600 dark:text-slate-300">
                {t.waitingHost}
              </div>
            )}
          </div>
        </section>
      </div>
    </main>
  );
}
