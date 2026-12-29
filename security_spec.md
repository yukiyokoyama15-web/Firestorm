# Firestorm Royale — Firestore Security Spec

## 1. Data Invariants
1. **PII Isolation**: Email addresses live strictly in `/usersPrivate/{uid}` and are readable/writable only by the verified owner (`request.auth.uid == uid`). Public `/profiles/{uid}` documents never include email or credentials.
2. **Identity Integrity**: Every owned document (`profiles`, `usersPrivate`, `matchReports`, `rooms/members`, `rooms/messages`, `rooms/signals`, `friendRequests`, `invites`) verifies its author/owner UID field equals `request.auth.uid`.
3. **Master Gate Membership**: Access to `/rooms/{roomId}/messages` and `/rooms/{roomId}/signals` requires both an existing parent room `/rooms/{roomId}` and an active membership doc `/rooms/{roomId}/members/{request.auth.uid}`.
4. **Terminal State Locking**: Once a `friendRequests` or `invites` document leaves `'pending'` (`'accepted'`/`'declined'`), or once a `rooms` document reaches `'finished'`, no client update is allowed.
5. **Immutable Fields & Timestamps**: `uid`, `createdAt`, `hostUid`, `fromUid`, `toUid` cannot be changed on update; `createdAt` and `updatedAt` must equal `request.time`.
6. **Anti-Shadow / Bounded Arrays**: Every `create` checks `keys().hasAll(...) && keys().hasOnly(...)`; every `update` checks `affectedKeys().hasOnly(...)`; `friendships.uids` is strictly bounded to `.size() == 2` with string elements.
7. **Match Report Integrity**: `matchReports` are immutable (`allow update, delete: if false`) with realistic per-match caps (`kills <= 60`, `damageDealt <= 30000`, `-100 <= rpDelta <= 120`).
8. **Secure List Queries**: Authenticated `profiles` and `rooms/{roomId}/members` list queries gate on `isSignedIn()`, `rooms/{roomId}/messages` gates on `isRoomMember(roomId)`, and `friendRequests`, `friendships`, `invites`, `matchReports`, and `signals` enforce `resource.data` identity predicates in `allow list`.

## 2. The "Dirty Dozen" Adversarial Payloads
1. **Ghost Field on Profile Create**: `{ ...validProfile, "isAdmin": true }` -> **DENIED** (`hasOnly`).
2. **UID Spoofing on Profile**: `{ ...validProfile, "uid": "victim_uid" }` -> **DENIED** (`data.uid == request.auth.uid`).
3. **PII Leak Read**: Non-owner reads `/usersPrivate/otherUid` -> **DENIED** (`request.auth.uid == uid`).
4. **Fake Timestamp**: `{ ...validMessage, "createdAt": "2020-01-01T00:00:00Z" }` -> **DENIED** (`== request.time`).
5. **ID Poisoning**: Creating `/profiles/` + `'a'.repeat(200)` or `/rooms/bad$id!` -> **DENIED** (`isValidId`).
6. **Chat Message Without Membership**: Non-member creates `/rooms/r1/messages/m1` -> **DENIED** (`exists(members/uid)`).
7. **Terminal State Revert**: Updating `friendRequests` from `'accepted'` back to `'pending'` -> **DENIED** (`existing().status == 'pending'`).
8. **Unbounded Array Attack**: Creating `/friendships/f1` with `uids: ['a','b','c']` -> **DENIED** (`uids.size() == 2`).
9. **WebRTC Signal Eavesdrop**: Third player reads `/rooms/r1/signals/s1` where neither `fromUid` nor `toUid` matches -> **DENIED**.
10. **Self Friend Request**: `{ fromUid: me, toUid: me, status: 'pending', ... }` -> **DENIED** (`fromUid != toUid`).
11. **Inflated Kill/RP Cheat**: `{ ...validReport, kills: 9999, rpDelta: 50000 }` -> **DENIED** (`kills <= 60 && rpDelta <= 120`).
12. **Blanket Unverified Write**: Unverified email token creates a profile/message -> **DENIED** (`email_verified == true`).
