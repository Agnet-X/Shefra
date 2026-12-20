# Shefra Firestore Security Specification (Phase 0)

## 1. Data Invariants
1. Every document path requires a verified Google-authenticated user (`request.auth != null && request.auth.token.email_verified == true`).
2. `/rooms/{roomCode}` cannot be listed (`allow list: if false`) so attackers cannot scrape active room codes. Single-room `get` requires knowing the exact 5-character room code matching `^[A-HJ-NP-Z2-9]{5}$`.
3. `code` and `createdAt` on `/rooms/{roomCode}` are immutable after creation; `createdAt == request.time` on create and `updatedAt == request.time` on every write.
4. No player may create a `RoomPlayer` document under another user's UID (`playerId == request.auth.uid && incoming().uid == request.auth.uid && incoming().id == request.auth.uid`).
5. Players subcollection requires the parent room document to exist (`exists(/databases/$(database)/documents/rooms/$(roomCode))`).
6. No player may list `/rooms/{roomCode}/players` unless they are already a member of that room.
7. Non-hosts cannot modify another player's `RoomPlayer` record (they can only rename/switch team/claim or step down leadership for themselves).
8. `board` <= 42 items, `clueHistory` <= 60 items, `events` <= 60 items, `nickname` 2–16 chars, `cards` in `SecretMap` <= 42 items.
9. Shadow fields (any key outside the declared allowlist) are rejected on both create and update.
10. `/rooms/{roomCode}/secrets/map` is only readable/writable by verified members of that room (`exists(/rooms/{roomCode}/players/{uid})`), and strictly only `secretDocId == 'map'`.
11. Note on serverless trade-off: Because this app runs purely on Vercel + Firebase Spark free tier without a Node backend or Cloud Functions, card resolution runs inside Firestore client transactions; therefore `secrets/map` is readable by room members during gameplay and hidden honestly by the UI. Do not store sensitive PII anywhere in rooms or player docs.

## 2. Dirty Dozen Attack Payloads (All must be rejected with PERMISSION_DENIED)
1. **Unauthenticated room create:** `{ code: "ABCDE", ... }` with `request.auth == null`.
2. **Unverified email spoof:** Authenticated token with `email_verified: false`.
3. **Room scraping list query:** `getDocs(collection(db, "rooms"))`.
4. **Invalid room code ID poisoning:** Creating `/rooms/invalid-12345-too-long`.
5. **Shadow field on room create:** Adding `isAdmin: true` to `/rooms/K7P4M`.
6. **Spoofed hostUid on room create:** Creating `/rooms/K7P4M` with `hostUid: "other-uid"`.
7. **Client-forged createdAt timestamp:** Creating `/rooms/K7P4M` with `createdAt: "2020-01-01T00:00:00Z"`.
8. **Mutating immutable room code:** Updating `code` on `/rooms/K7P4M`.
9. **Spoofed player join:** Writing `/rooms/K7P4M/players/victimUid` as `attackerUid`.
10. **Non-host editing another player:** `attackerUid` changing `victimUid.team` in `/rooms/K7P4M/players/victimUid`.
11. **Oversized nickname/array DoS:** Setting `nickname` to 500 chars or `board` to 500 items.
12. **Reading secrets map from outside the room:** `outsiderUid` (not in `/rooms/K7P4M/players`) reading `/rooms/K7P4M/secrets/map`.
