// Dirty Dozen Security Rule Verification Spec for Firestorm Royale
// Run with @firebase/rules-unit-testing against the Firestore emulator when available.
export const DIRTY_DOZEN_PAYLOADS = [
  { name: 'Ghost field on profile create', path: 'profiles/u1', payload: { uid: 'u1', isAdmin: true }, expected: 'DENY' },
  { name: 'UID spoofing on profile', path: 'profiles/u1', payload: { uid: 'victim' }, expected: 'DENY' },
  { name: 'Cross-user PII read', path: 'usersPrivate/otherUid', expected: 'DENY' },
  { name: 'Forged client timestamp', path: 'rooms/r1/messages/m1', payload: { createdAt: '2020-01-01T00:00:00Z' }, expected: 'DENY' },
  { name: 'ID poisoning (200 chars)', path: `profiles/${'a'.repeat(200)}`, expected: 'DENY' },
  { name: 'Chat message without room membership', path: 'rooms/r1/messages/m1', expected: 'DENY' },
  { name: 'Revert accepted friendRequest to pending', path: 'friendRequests/fr1', payload: { status: 'pending' }, expected: 'DENY' },
  { name: 'Unbounded friendship uids array', path: 'friendships/f1', payload: { uids: ['a', 'b', 'c'] }, expected: 'DENY' },
  { name: 'Third-party WebRTC signal read', path: 'rooms/r1/signals/s1', expected: 'DENY' },
  { name: 'Self friend request', path: 'friendRequests/frSelf', payload: { fromUid: 'u1', toUid: 'u1' }, expected: 'DENY' },
  { name: 'Inflated match report stats', path: 'matchReports/mr1', payload: { kills: 9999, rpDelta: 50000 }, expected: 'DENY' },
  { name: 'Unverified email write', path: 'profiles/uUnverified', expected: 'DENY' },
] as const;
