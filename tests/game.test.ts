import test from 'node:test';
import assert from 'node:assert/strict';
import { getBoardCounts } from '../shared/gameTypes.ts';
import { normalizeText, validateClue } from '../shared/clueValidation.ts';
import {
  assignLeader,
  assignTeam,
  chooseBombPenaltyCard,
  createRoom,
  disconnectSocket,
  endTurn,
  generateBoard,
  guessCard,
  joinRoom,
  resignLeader,
  serializeLeaderMap,
  serializePublicState,
  startGame,
  submitClue,
  tickTimers,
  updateLobbySettings,
} from '../server/gameEngine.ts';
import { getWordPackCounts } from '../server/wordlistLoader.ts';

function setupActiveGame(mode: 'normal' | 'big' = 'normal', startingTeam: 'red' | 'blue' = 'red') {
  const room = createRoom('ABCDE', 1000);
  const host = joinRoom(room, { nickname: 'Host', socketId: 's1', token: 't1', now: 1000 });
  const rGuess = joinRoom(room, { nickname: 'RedGuesser', socketId: 's2', token: 't2', now: 1001 });
  const bLead = joinRoom(room, { nickname: 'BlueLead', socketId: 's3', token: 't3', now: 1002 });
  const bGuess = joinRoom(room, { nickname: 'BlueGuesser', socketId: 's4', token: 't4', now: 1003 });

  const hId = host.data!.player.id;
  const rgId = rGuess.data!.player.id;
  const blId = bLead.data!.player.id;
  const bgId = bGuess.data!.player.id;

  updateLobbySettings(room, hId, { mode, startingTeamSetting: startingTeam, turnTimerSec: 90 });
  assignTeam(room, hId, hId, 'red');
  assignTeam(room, hId, rgId, 'red');
  assignTeam(room, hId, blId, 'blue');
  assignTeam(room, hId, bgId, 'blue');
  assignLeader(room, hId, hId, 'red');
  assignLeader(room, hId, blId, 'blue');

  const words = Array.from({ length: 50 }, (_, i) => `كلمة${i + 1}`);
  const startRes = startGame(room, hId, { now: 2000, wordPoolOverride: words });
  assert.equal(startRes.ok, true);

  return { room, hId, rgId, blId, bgId };
}

test('wordlists meet minimum counts (400+ AR & EN, themed packs >= 42)', () => {
  const counts = getWordPackCounts();
  assert.ok(counts.ar_general >= 400, `ar_general has ${counts.ar_general}, expected >= 400`);
  assert.ok(counts.en_general >= 400, `en_general has ${counts.en_general}, expected >= 400`);
  for (const [id, count] of Object.entries(counts)) {
    assert.ok(count >= 42, `pack ${id} has ${count}, expected >= 42 for big mode`);
  }
});

test('board generation exact counts (normal, big, toggles off)', () => {
  const words = Array.from({ length: 60 }, (_, i) => `W${i}`);

  const normalBoard = generateBoard('normal', 'red', true, true, words);
  assert.equal(normalBoard.length, 25);
  assert.equal(normalBoard.filter((c) => c.secretType === 'red').length, 9);
  assert.equal(normalBoard.filter((c) => c.secretType === 'blue').length, 8);
  assert.equal(normalBoard.filter((c) => c.secretType === 'bomb').length, 1);
  assert.equal(normalBoard.filter((c) => c.secretType === 'reflector').length, 2);
  assert.equal(normalBoard.filter((c) => c.secretType === 'neutral').length, 5);

  const bigBoard = generateBoard('big', 'blue', true, true, words);
  assert.equal(bigBoard.length, 42);
  assert.equal(bigBoard.filter((c) => c.secretType === 'blue').length, 15);
  assert.equal(bigBoard.filter((c) => c.secretType === 'red').length, 14);
  assert.equal(bigBoard.filter((c) => c.secretType === 'bomb').length, 2);
  assert.equal(bigBoard.filter((c) => c.secretType === 'reflector').length, 2);
  assert.equal(bigBoard.filter((c) => c.secretType === 'neutral').length, 9);

  // Disabled bomb & reflector convert to neutral
  const countsNoSpecial = getBoardCounts('normal', 'red', false, false);
  assert.equal(countsNoSpecial.bombs, 0);
  assert.equal(countsNoSpecial.reflectors, 0);
  assert.equal(countsNoSpecial.neutral, 8);
  assert.equal(countsNoSpecial.total, 25);
});

test('clue normalization and validation (Arabic forms, tashkeel, spaces, emoji)', () => {
  assert.equal(normalizeText('أَحْمَدُـ'), 'احمد');
  assert.equal(normalizeText('إِبْرَاهِيم'), 'ابراهيم');
  assert.equal(normalizeText('آمال'), 'امال');
  assert.equal(normalizeText('مَدْرَسَة'), 'مدرسه');
  assert.equal(normalizeText('موسيقى'), 'موسيقي');
  assert.equal(normalizeText('HeLLo'), 'hello');

  const boardWords = ['المدرسة', 'إبراهيم', 'موسيقى', 'Anchor'];

  // Should reject normalized match / substring / superstring
  assert.equal(validateClue('مدرسه', 2, boardWords).valid, false);
  assert.equal(validateClue('ابراه', 1, boardWords).valid, false);
  assert.equal(validateClue('موسيقيون', 1, boardWords).valid, false);
  assert.equal(validateClue('ANCHOR', 1, boardWords).valid, false);

  // Should reject spaces
  assert.equal(validateClue('كلمة ثانية', 2, boardWords).valid, false);

  // Emoji rules: up to 3 allowed, 4 rejected
  assert.equal(validateClue('🔥', 2, boardWords).valid, true);
  assert.equal(validateClue('🔥💧🌊', 3, boardWords).valid, true);
  assert.equal(validateClue('🔥💧🌊⚡', 3, boardWords).valid, false);

  // Valid number range 0..9
  assert.equal(validateClue('سماء', 0, boardWords).valid, true);
  assert.equal(validateClue('سماء', 9, boardWords).valid, true);
  assert.equal(validateClue('سماء', 10, boardWords).valid, false);
});

test('anti-cheat: public state hides unrevealed secret map while leader map exposes it', () => {
  const { room } = setupActiveGame('normal', 'red');
  const pub = serializePublicState(room);
  assert.ok(pub.board.every((c) => c.revealedType === null));

  const map = serializeLeaderMap(room);
  assert.equal(map.cards.length, 25);
  assert.ok(map.cards.some((c) => c.secretType === 'bomb'));
});

test('shield earning (2 consecutive own guesses) and protection against opponent card', () => {
  const { room, hId, rgId } = setupActiveGame('normal', 'red');
  const redCards = room.board.filter((c) => c.secretType === 'red');
  const blueCard = room.board.find((c) => c.secretType === 'blue')!;

  assert.equal(submitClue(room, hId, 'تلميح', 3).ok, true);
  // Spymaster cannot guess
  assert.equal(guessCard(room, hId, redCards[0].index).ok, false);

  // Two correct guesses earn a shield
  assert.equal(guessCard(room, rgId, redCards[0].index).ok, true);
  assert.equal(room.teamStats.red.shields, 0);
  assert.equal(guessCard(room, rgId, redCards[1].index).ok, true);
  assert.equal(room.teamStats.red.shields, 1);

  // Duplicate click on revealed card is ignored
  assert.equal(guessCard(room, rgId, redCards[1].index).ok, false);

  // Guessing opponent card consumes shield, reveals card for blue, but turn stays RED
  assert.equal(guessCard(room, rgId, blueCard.index).ok, true);
  assert.equal(blueCard.revealed, true);
  assert.equal(room.teamStats.red.shields, 0);
  assert.equal(room.currentTurn, 'red');
});

test('bomb rules: normal penalty choice, safety rule, shield cancel, timeout auto-pick, big 2nd bomb instant loss', () => {
  // 1) Normal bomb choice + timeout
  const g1 = setupActiveGame('normal', 'red');
  const bomb1 = g1.room.board.find((c) => c.secretType === 'bomb')!;
  const blueCard1 = g1.room.board.find((c) => c.secretType === 'blue')!;
  submitClue(g1.room, g1.hId, 'تلميح', 2);
  guessCard(g1.room, g1.rgId, bomb1.index, 5000);
  assert.equal(g1.room.phase, 'bomb_choice');
  assert.equal(g1.room.bombChoice?.choosingTeam, 'blue');
  // Blue Spymaster chooses valid blue card
  assert.equal(chooseBombPenaltyCard(g1.room, g1.blId, blueCard1.index, { now: 6000 }).ok, true);
  assert.equal(blueCard1.revealed, true);
  assert.equal(g1.room.currentTurn, 'blue');
  assert.equal(g1.room.phase, 'clue');

  // 2) Bomb timeout auto-picks randomly
  const g2 = setupActiveGame('normal', 'red');
  const bomb2 = g2.room.board.find((c) => c.secretType === 'bomb')!;
  submitClue(g2.room, g2.hId, 'تلميح', 2);
  guessCard(g2.room, g2.rgId, bomb2.index, 1000);
  const tickRes = tickTimers(g2.room, 12000);
  assert.equal(tickRes.changed, true);
  assert.equal(g2.room.phase, 'clue');
  assert.equal(g2.room.currentTurn, 'blue');
  assert.equal(g2.room.board.filter((c) => c.secretType === 'blue' && c.revealed).length, 1);

  // 3) Safety rule: if opponent has exactly 1 card left, do NOT reveal it
  const g3 = setupActiveGame('normal', 'red');
  const blueCards3 = g3.room.board.filter((c) => c.secretType === 'blue');
  blueCards3.slice(0, -1).forEach((c) => { c.revealed = true; });
  const bomb3 = g3.room.board.find((c) => c.secretType === 'bomb')!;
  submitClue(g3.room, g3.hId, 'تلميح', 2);
  guessCard(g3.room, g3.rgId, bomb3.index, 1000);
  assert.equal(g3.room.phase, 'clue');
  assert.equal(g3.room.currentTurn, 'blue');
  assert.equal(blueCards3[blueCards3.length - 1].revealed, false);

  // 4) Shield cancels normal bomb penalty completely
  const g4 = setupActiveGame('normal', 'red');
  g4.room.teamStats.red.shields = 1;
  const bomb4 = g4.room.board.find((c) => c.secretType === 'bomb')!;
  submitClue(g4.room, g4.hId, 'تلميح', 2);
  guessCard(g4.room, g4.rgId, bomb4.index, 1000);
  assert.equal(g4.room.teamStats.red.shields, 0);
  assert.equal(g4.room.currentTurn, 'red');
  assert.equal(g4.room.phase, 'guess');

  // 5) Big mode 2nd bomb = instant loss EVEN WITH SHIELD
  const g5 = setupActiveGame('big', 'red');
  const bombs5 = g5.room.board.filter((c) => c.secretType === 'bomb');
  g5.room.teamStats.red.shields = 1;
  submitClue(g5.room, g5.hId, 'تلميح', 3);
  guessCard(g5.room, g5.rgId, bombs5[0].index, 1000); // consumes shield
  assert.equal(g5.room.teamStats.red.shields, 0);
  assert.equal(g5.room.phase, 'guess');
  // Grant shield again to prove 2nd bomb ignores it!
  g5.room.teamStats.red.shields = 1;
  guessCard(g5.room, g5.rgId, bombs5[1].index, 2000);
  assert.equal(g5.room.phase, 'finished');
  assert.equal(g5.room.winner, 'blue');
  assert.equal(g5.room.winReason, 'second_bomb');
});

test('reflector rules: swap to hidden opponent card, next own guess flips to opponent, double reflector, shield, end turn clears', () => {
  const { room, hId, rgId } = setupActiveGame('normal', 'red');
  const reflectors = room.board.filter((c) => c.secretType === 'reflector');
  const redCard = room.board.find((c) => c.secretType === 'red')!;
  const initialBlueTotal = room.board.filter((c) => c.secretType === 'blue').length;

  submitClue(room, hId, 'تلميح', 4);
  // Hit 1st reflector
  guessCard(room, rgId, reflectors[0].index, 1000);
  assert.equal(room.pendingReflect, 'red');
  assert.equal(reflectors[0].revealed, false); // replaced by hidden opponent card!
  assert.equal(reflectors[0].secretType, 'blue');
  assert.equal(reflectors[0].wasReflectorReplaced, true);
  assert.equal(room.board.filter((c) => c.secretType === 'blue').length, initialBlueTotal + 1);

  // Hit 2nd reflector immediately (no chains, pendingReflect remains 'red')
  guessCard(room, rgId, reflectors[1].index, 2000);
  assert.equal(room.pendingReflect, 'red');
  assert.equal(reflectors[1].secretType, 'blue');
  assert.equal(room.board.filter((c) => c.secretType === 'blue').length, initialBlueTotal + 2);

  // Next guess is Red's own card -> flips to BLUE and ends turn!
  guessCard(room, rgId, redCard.index, 3000);
  assert.equal(redCard.revealed, true);
  assert.equal(redCard.secretType, 'blue');
  assert.equal(redCard.reflectedFlip, true);
  assert.equal(room.currentTurn, 'blue');
  assert.equal(room.pendingReflect, null);

  // Shield cancels reflector effect (card still swaps!)
  const g2 = setupActiveGame('normal', 'red');
  g2.room.teamStats.red.shields = 1;
  const ref2 = g2.room.board.find((c) => c.secretType === 'reflector')!;
  submitClue(g2.room, g2.hId, 'تلميح', 3);
  guessCard(g2.room, g2.rgId, ref2.index, 1000);
  assert.equal(g2.room.teamStats.red.shields, 0);
  assert.equal(g2.room.pendingReflect, null);
  assert.equal(ref2.secretType, 'blue');

  // End turn clears pendingReflect
  const g3 = setupActiveGame('normal', 'red');
  const ref3 = g3.room.board.find((c) => c.secretType === 'reflector')!;
  submitClue(g3.room, g3.hId, 'تلميح', 3);
  guessCard(g3.room, g3.rgId, ref3.index, 1000);
  assert.equal(g3.room.pendingReflect, 'red');
  endTurn(g3.room, g3.rgId, 2000);
  assert.equal(g3.room.pendingReflect, null);
  assert.equal(g3.room.currentTurn, 'blue');
});

test('win detection triggers when opponent mistake reveals last card', () => {
  const { room, hId, rgId } = setupActiveGame('normal', 'red');
  const blueCards = room.board.filter((c) => c.secretType === 'blue');
  blueCards.slice(0, -1).forEach((c) => { c.revealed = true; });
  const lastBlue = blueCards[blueCards.length - 1];

  submitClue(room, hId, 'تلميح', 2);
  guessCard(room, rgId, lastBlue.index, 1000);
  assert.equal(room.phase, 'finished');
  assert.equal(room.winner, 'blue');
  assert.equal(room.winReason, 'all_revealed');
});

test('host migration and player reconnect by token or nickname', () => {
  const room = createRoom('ROOM1', 1000);
  const p1 = joinRoom(room, { nickname: 'Alice', socketId: 's1', token: 'tokA', now: 1000 });
  const p2 = joinRoom(room, { nickname: 'Bob', socketId: 's2', token: 'tokB', now: 1001 });
  assert.equal(p1.data!.player.isHost, true);
  assert.equal(p2.data!.player.isHost, false);

  // Duplicate online nickname rejected
  const dup = joinRoom(room, { nickname: 'alice', socketId: 's3', token: 'tokC', now: 1002 });
  assert.equal(dup.ok, false);

  // Host disconnects -> Bob becomes host
  const disc = disconnectSocket(room, 's1', 2000);
  assert.equal(disc.hostChanged?.newHostNickname, 'Bob');
  assert.equal(p2.data!.player.isHost, true);
  assert.equal(p1.data!.player.isHost, false);

  // Alice reconnects with token -> seat restored
  const recon = joinRoom(room, { nickname: 'Alice', socketId: 's4', token: 'tokA', now: 3000 });
  assert.equal(recon.ok, true);
  assert.equal(recon.data?.reconnected, true);
  assert.equal(recon.data?.player.id, p1.data!.player.id);
});

test('non-host players can switch their own team and claim/resign open Spymaster role in lobby', () => {
  const room = createRoom('SELF1', 1000);
  const host = joinRoom(room, { nickname: 'Host', socketId: 's1', token: 't1', now: 1000 });
  const bob = joinRoom(room, { nickname: 'Bob', socketId: 's2', token: 't2', now: 1001 });
  const carol = joinRoom(room, { nickname: 'Carol', socketId: 's3', token: 't3', now: 1002 });

  const hId = host.data!.player.id;
  const bId = bob.data!.player.id;
  const cId = carol.data!.player.id;

  // Bob moves himself to Red and claims open Red Spymaster
  assert.equal(assignTeam(room, bId, bId, 'red').ok, true);
  assert.equal(bob.data!.player.team, 'red');
  assert.equal(assignLeader(room, bId, bId, 'red').ok, true);
  assert.equal(bob.data!.player.isLeader, true);

  // Carol cannot steal Red Spymaster while Bob holds it
  assert.equal(assignLeader(room, cId, cId, 'red').ok, false);
  // Carol cannot move Bob
  assert.equal(assignTeam(room, cId, bId, 'blue').ok, false);

  // Bob steps down -> Carol can claim Red Spymaster
  assert.equal(resignLeader(room, bId, bId).ok, true);
  assert.equal(bob.data!.player.isLeader, false);
  assert.equal(assignLeader(room, cId, cId, 'red').ok, true);
  assert.equal(carol.data!.player.isLeader, true);

  // Host can still override anyone
  assert.equal(assignTeam(room, hId, cId, 'blue').ok, true);
  assert.equal(carol.data!.player.team, 'blue');
  assert.equal(carol.data!.player.isLeader, false);
});
