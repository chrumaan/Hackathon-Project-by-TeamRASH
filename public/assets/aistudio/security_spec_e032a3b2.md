# ORBITAL RESQ — Firestore Security Specification (Phase 0 TDD)

## 1. Data Invariants
1. Every document in `/users/{userId}` and `/users/{userId}/records/{recordId}` belongs strictly to the authenticated, email-verified user whose `request.auth.uid == userId`.
2. Users cannot read, list, create, update, or delete another user's profile or historical observation records.
3. All document IDs (`userId`, `recordId`) must match `^[a-zA-Z0-9_-]+$` and be at most 128 characters.
4. `createdAt` and `updatedAt` must equal `request.time` on creation, and `createdAt` + `ownerId` + `uid` are strictly immutable after creation.
5. `keys().hasAll(...)` and `keys().hasOnly(...)` reject all undeclared "shadow fields" (`isAdmin`, `role`, `verified`, etc.), and every numeric/string field enforces bounds matching `firebase-blueprint.json`.

## 2. Adversarial "Dirty Dozen" Payloads (All Must Return PERMISSION_DENIED)
1. **Unauthenticated read** on `/users/uid1/records/rec1`.
2. **Cross-user read/list** by `uid2` on `/users/uid1/records`.
3. **Unverified email write** (`request.auth.token.email_verified == false`) creating a record.
4. **Identity spoofing**: `uid2` writing `/users/uid1/records/rec1` with `ownerId: "uid1"`.
5. **Owner mismatch**: `uid1` writing `/users/uid1/records/rec1` with `ownerId: "uid2"`.
6. **Shadow field injection**: adding `"isAdmin": true` or `"role": "superadmin"` to `UserProfile` or `ObservationRecord`.
7. **Invalid document ID poisoning**: `recordId` containing `/` or `..` or > 128 chars.
8. **String size overflow**: `operatorNote` > 600 chars or `targetName` > 160 chars.
9. **Client-forged timestamp**: `createdAt` set to a client Date instead of `request.time`.
10. **Immutable field mutation**: updating `ownerId` or `createdAt` on an existing `ObservationRecord`.
11. **Out-of-range hazard scores**: `fireRiskScore: 999` or `floodPossibilityPct: -10`.
12. **PII blanket list**: querying `/users` collection without matching `request.auth.uid`.
