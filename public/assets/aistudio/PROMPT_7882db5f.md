# MASTER PROMPT: Build a Multiplayer Word-Clue Board Game

You are a senior full-stack developer. Build the game described below completely, step by step, with clean runnable code. Do not skip any rule. If something is ambiguous, use the stated default and list your assumptions at the end. Ask me nothing before starting unless something blocks you completely.

## 0. Product summary
An online, accountless, real-time team word game inspired by the *idea* of "Codenames" (one-word clues + a number; teams guess words on a grid). It has its own rules: **Reflector card**, **Bomb card with penalty**, **Shield power**, big mode, and room codes.

**Legal constraints:** Do NOT use the name "Codenames", its logo, art, or its official word lists. Use a placeholder name ("Shefra / شفرة"), original UI, and write original word lists (at least 400 Arabic words and 400 English words, plus a few themed packs, e.g. food, movies, football, Egyptian culture).

## 1. Phased delivery
1. **Phase 1: Web version** (this prompt's main deliverable).
2. **Phase 2: Windows desktop app** wrapping the same client (Electron preferred; Tauri acceptable). Produce `.exe`/installer via electron-builder.
3. **Phase 3: Link both**: the desktop app and web client connect to the **same hosted server**, so players on either platform play in the same rooms. Server URL configurable by env/config.

Start with Phase 1 and structure the code so Phases 2 and 3 need no rewrite (client is a static web app; server URL configurable).

## 2. Tech stack
- **Server:** Node.js, Express, Socket.IO. In-memory state only (no database, no accounts). Authoritative game logic on the server.
- **Client:** vanilla HTML/CSS/JS (or React with Vite; keep it simple). **RTL-first, Arabic default UI**, English UI toggle. Responsive (desktop, tablet, mobile). Dark/light theme.
- Single `npm start` to run. Include a README with run/deploy (Render/Railway/Fly.io) instructions.
- Folder structure: `/server`, `/client`, `/shared` (rules constants), `/wordlists`.

## 3. Entry flow (no login)
- Landing screen: two buttons: **Create Room** and **Join Room**.
- **Create Room** → server generates a **5-character code** (uppercase letters + digits, exclude confusable chars like 0/O/1/I). The code is shown to the host and is shareable (copy button + share link `?room=CODE`).
- **Join Room** → enter the code. Invalid code → clear error.
- On entering any room: a **Nickname** field (required, 2–16 chars, unique within the room; trim; reject duplicates). Then enter the lobby.
- **Unlimited players** per room (no hard cap; add a high safety cap like 200 in config).
- **Session/reconnect:** store a random `playerToken` in localStorage. If a player disconnects and rejoins with the same room code (and token or same nickname), restore their seat, team, and role. Keep a disconnected player's seat for ~5 minutes.
- **Host migration:** if the host leaves, the host role passes automatically to another connected player. Show a notice.
- **Room cleanup:** delete a room after 30 minutes with no connected players.

## 4. Lobby (only the host can edit; everyone sees live updates)
- Game mode: **Normal (5×5 = 25)** or **Big (7×6 = 42)**.
- Turn timer: none / 60 / 90 / 120 s (configurable).
- Team assignment: host drags/assigns players to Red, Blue, or Spectators; plus a "randomize teams" button. Players with no team are spectators.
- Leaders: host picks exactly **one Spymaster per team** (or "random leaders" button). Game cannot start without 2 leaders and at least one guesser... (at minimum: both leaders exist; guessers recommended).
- Toggles: Reflector on/off, Bomb on/off, Shield on/off.
- Language / word pack: Arabic, English, themed packs, or **custom words** (host pastes a list; validate enough words for the board size).
- Starting team: random or manual.
- **Start Game** button (host only).
- Non-hosts see settings read-only.

## 5. Board composition (exact counts)
| Mode | Grid | Starting team | Other team | Bombs | Reflectors | Neutral | Total |
|---|---|---|---|---|---|---|---|
| Normal | 5×5 | 9 | 8 | 1 | 2 | 5 | 25 |
| Big | 7×6 | 15 | 14 | 2 | 2 | 9 | 42 |

- No separate "assassin" card. The Bomb is the penalty card.
- If the host disables Reflector or Bomb, convert those cards to Neutral so totals still equal the grid size.
- Words are random and unique per board. Card positions are random.

## 6. Hidden information & anti-cheat (critical)
- The **secret map** (card types for unrevealed cards) lives **only on the server**.
- Send the full map **only to the two Spymasters' sockets**. Everyone else receives only revealed cards' types.
- After the game ends, reveal the full map to everyone.
- Whenever the map changes (reflector swap), push an updated map to leaders only.
- All actions are validated server-side (correct team, correct phase, card not already revealed, etc.). Never trust the client.

## 7. Clue rules
- A clue = **one word + a number**. The team may make (number + 1) guesses. Number range 0–9 (0 and "∞" optional, default allowed 0–9).
- Input: a full on-screen/system keyboard supporting **Arabic, English, digits, and emoji**.
- **Emoji count as one word**; max **3 emoji** in a clue. No spaces allowed.
- **Validation** (server-side): the clue must not equal, contain, or be contained in any **unrevealed** board word. Before comparing, normalize Arabic: remove tashkeel and tatweel; unify أ/إ/آ → ا; ة → ه; ى → ي; lowercase Latin. Reject with a clear message.
- Clue history log visible to everyone (team color, clue, number, who).

## 8. Turn flow
1. Active team's Spymaster submits a clue.
2. Any non-leader member of the active team clicks a card → it is revealed **immediately** (no confirmation in v1; leave a hook to add confirm/vote later). Leaders cannot guess.
3. Any member of the active team can press **End Turn**.
4. If a timer is set and expires, the turn passes automatically.
5. Show clearly: whose turn, current clue, guesses remaining, scores, shield status.

## 9. Card effects (server logic)
Let `T` = the team that revealed the card, `O` = opponent.
- **Own-team card:** correct. Increment streak. Continue guessing (until guesses run out → end turn).
- **Opponent card:** card is revealed and counts for `O`. Turn ends. Streak resets.
- **Neutral:** turn ends. Streak resets.
- **Bomb:** see §10.
- **Reflector:** see §11.

Win check after **every** reveal or swap: the first team with all its cards revealed wins (this includes cards revealed for it by the opponent's mistakes, reflections, or bomb penalties).

## 10. Bomb 💣 (final rule)
**Normal mode (and first bomb in Big mode):**
1. Reveal the bomb to all. **Turn ends immediately.**
2. Opponent's **Spymaster chooses one unrevealed card of their own team's color**; it's revealed and counts for them. A **10-second timer** applies; on timeout, choose randomly.
3. **Safety rule:** if `O` has exactly **1 card left** unrevealed, do NOT reveal it; the penalty becomes only "turn ends".
4. If `T` has a Shield → the whole penalty is cancelled (turn continues, no reveal), shield consumed.

**Big mode, second bomb:** the team that reveals it **loses instantly** (the Shield does NOT protect against it).

## 11. Reflector 🪞 (final rule)
When team `T` reveals a Reflector:
1. Reveal it to all. The turn **continues** (it does not end). Set `pendingReflect = T` for the **very next guess**.
2. **The reflector card's position is replaced** by a new **hidden** card with the **opponent team's (O) color**. (Increase O's remaining target by 1.) Update the leaders' maps instantly and notify leaders (visual highlight on the changed cell).
3. The **next guess** by `T`:
   - If it is a **T-colored card** → it is revealed in **O's color** and counts for O; turn ends; streak resets.
   - If neutral or O-colored → behaves normally.
   - If bomb → normal bomb penalty (§10).
   - If another Reflector → it is revealed and replaced as in step 2; `pendingReflect` stays for the following guess (no chains).
4. If `T` has a **Shield**, the reflection is cancelled and the shield is consumed (the Reflector is still revealed and replaced).
5. If no next guess happens (turn ends or clue expires), `pendingReflect` is cleared.

## 12. Shield 🛡️ (final rule)
- Earn a Shield by making **2 correct own-team guesses in a row within the same turn**.
- **Max 1 stored** per team; it persists across turns until used.
- Protects against a wrong guess: opponent card, neutral, reflector effect, and the normal bomb penalty. It does **not** protect against the second (instant-loss) bomb in Big mode.
- When used: the card is revealed normally (an opponent card still counts for the opponent) but the **turn continues** and the negative effect is cancelled.
- Visible in UI (🛡️ next to team name). Animate on gain/use.
- Disable-able by the host in the lobby.

## 13. Win / end of game
- Win by revealing all your cards, or when the opponent triggers the instant-loss bomb.
- Show the full map, winner banner, and a summary (clues log, stats). Host gets **New Round** (keeps room, players, teams; can swap leaders and starting team).

## 14. Socket events (suggested)
Client → server: `room:create`, `room:join`, `lobby:update`, `team:assign`, `leader:assign`, `game:start`, `clue:submit`, `card:guess`, `turn:end`, `bomb:choose`, `round:new`, `player:rename`.
Server → client: `room:state` (public), `room:leaderMap` (leaders only), `game:event` (reveal, reflect, bomb, shield, swap, win), `error`, `host:changed`.
Use a single authoritative state object per room; broadcast diffs or the full public state after each action.

## 15. UI/UX requirements
- Arabic RTL default; fonts: Cairo/Tajawal (Google Fonts) with system fallbacks.
- Board grid with card flip animation, team colors, clear icons for 💣 🪞 🛡️.
- Leader view: shows secret colors on cards with a subtle marker; guessers see plain cards until revealed.
- Scoreboard (remaining cards per team), turn indicator, timer ring, clue input panel (leader), clue history.
- Mobile-friendly with large tap targets. Toasts for errors (invalid clue, not your turn).
- Sounds optional (flip, bomb, shield); mute toggle.

## 16. Quality / testing
- Unit tests for: board generation counts, clue normalization/validation (Arabic cases), bomb rules (incl. safety rule and shield), reflector rules (incl. shield and double reflector), shield earning, win detection, host migration, reconnect.
- A short list of manual test scenarios at the end.
- Handle disconnects, duplicate clicks (race conditions: ignore a second click on the same card), and invalid actions gracefully.

## 17. Deliverables
1. Complete source code, full files (no placeholders or "..." ellipses).
2. Word lists (Arabic, English, themed packs, original content).
3. `README` with local run, env vars, deployment steps for Render/Railway, and Phase 2/3 notes (Electron wrapper, packaging, configurable server URL, itch.io/MediaFire distribution note about Windows Defender warning for unsigned exes).
4. A final section listing assumptions you made and any rules you found ambiguous or unbalanced.

## 18. Backlog (do NOT build now, but architecture should allow it)
More power cards (falcon-eye, freeze, swap word), living board/earthquake events, secret traitor role, drawing/emoji/image/voice clues, reverse mode, AI spymaster personalities, AI-generated themed word lists, AI clue judge, post-round analysis, campaign/roguelike modes, daily challenge with Wordle-style share grid, streamer/audience voting mode, Egyptian-themed packs, "best clue" awards, 3-team mode, image mode, themes, stats/achievements, QR code for leader's phone view, guess confirmation/voting for large teams.

## 19. Defaults to use where rules are silent
- Shield also covers neutral cards.
- After a successful reflected guess, the turn ends.
- Bomb choice timer = 10 s.
- Emoji max = 3 per clue.
- Guess is instant (no confirmation) in v1.
- Leaders never guess.
- Spectators can see the public board and clue log but not the secret map.

Begin now with Phase 1: first give a short architecture plan, then output all files.
