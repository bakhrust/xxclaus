# XCLAUSE Firestore Security Specification (Phase 0)

## Data Invariants
1. A `/players/{userId}` document belongs exclusively to a verified Google-authenticated user (`request.auth.uid == userId && request.auth.token.email_verified == true`).
2. `ownerUid` and `createdAt` are immutable once written; `createdAt` on create and `updatedAt` on create/update must equal `request.time`.
3. `playerId` must match `^[a-zA-Z0-9_-]+$` (8..64 chars), `displayName` must be 1..24 chars, `countryCode` must match `^[A-Z]{2}$`, `totalTaps` must be an integer `0..100000000`, and `bestCombo` must be an integer `1..5`.
4. Collection listing (`/players` `allow list`) is strictly denied (`if false`) so users cannot enumerate other players' backups.
5. No unauthenticated reads or writes are permitted anywhere in Firestore.

## Dirty Dozen Adversarial Payloads (Expected: PERMISSION_DENIED)
1. Unauthenticated read or write on `/players/user123`.
2. Authenticated user with `email_verified: false` attempting create/update/get.
3. Authenticated user `uidA` attempting to read or write `/players/uidB`.
4. Create with spoofed `ownerUid` (`ownerUid: "otherUser"`).
5. Create with a shadow/ghost field (`isAdmin: true` or `role: "admin"`).
6. Update modifying immutable `ownerUid` or `createdAt`.
7. Create/update with client-forged timestamp (`updatedAt: "2026-01-01T00:00:00Z"` instead of `request.time`).
8. Oversized document ID (`/players/aaaa...200chars`).
9. Oversized `displayName` (`> 24` characters) or empty `displayName`.
10. Invalid `countryCode` (`"usa"` or `"12"` instead of `^[A-Z]{2}$`).
11. Negative or absurd `totalTaps` (`-5` or `999999999999`) or `bestCombo` (`99` or `"5"` string).
12. Blanket `list` query on `/players` collection.
