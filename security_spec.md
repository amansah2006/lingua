# LinguaRead Firestore Security Specification

## 1. Data Invariants
1. **Default Deny**: No path outside `/users/{userId}` and `/users/{userId}/documents/{docId}` is readable or writable.
2. **Owner-Only PII Isolation**: A user's profile (`/users/{userId}`) contains `email` and is readable/writable strictly when `request.auth.uid == userId`.
3. **Verified Identity for Writes**: All `create`, `update`, and `delete` operations require `request.auth != null` and `request.auth.token.email_verified == true`.
4. **No Orphaned Documents**: Creating `/users/{userId}/documents/{docId}` requires the parent `/users/{userId}` profile document to exist.
5. **Immutable Identity & Timestamps**: `uid`, `ownerId`, `id`, and `createdAt` can never change after creation. `createdAt == request.time` on create; `updatedAt == request.time` on create and update.
6. **Strict Schema & Bounds**: Every string field enforces `.size()` bounds; `translations` map is capped at 10 entries; `qaHistory` array is capped at 40 entries with first-element type checks; `extractedText` is bounded at 150,000 characters to stay safely below Firestore's 1 MB document limit.
7. **Action-Based Updates**: Updates explicitly allowlist only mutable fields via `affectedKeys().hasOnly(...)`.
8. **Secure List Queries**: Listing `/users/{userId}/documents` explicitly enforces `request.auth.uid == userId && resource.data.ownerId == request.auth.uid`.

## 2. Dirty Dozen Adversarial Payloads
1. Unauthenticated read of `/users/alice/documents/doc1` -> `PERMISSION_DENIED`.
2. Unverified email write (`email_verified: false`) creating `/users/alice` -> `PERMISSION_DENIED`.
3. Cross-user profile read (`bob` reading `/users/alice`) -> `PERMISSION_DENIED`.
4. Cross-user document read (`bob` reading `/users/alice/documents/doc1`) -> `PERMISSION_DENIED`.
5. Identity spoofing (`bob` creating `/users/alice/documents/doc1` with `ownerId: "alice"`) -> `PERMISSION_DENIED`.
6. Ghost / shadow field (`{ ...validDoc, isAdmin: true }`) -> `PERMISSION_DENIED`.
7. Oversized ID injection (200-char document ID or invalid characters like `doc$bad`) -> `PERMISSION_DENIED`.
8. Unbounded array attack (`qaHistory` with 41 items) -> `PERMISSION_DENIED`.
9. Value poisoning (`fileName: 12345` or `analysis: "not-a-map"`) -> `PERMISSION_DENIED`.
10. Timestamp forgery (`createdAt` set to client date instead of `request.time`) -> `PERMISSION_DENIED`.
11. Immutable field mutation (updating `ownerId` or `createdAt` on an existing document) -> `PERMISSION_DENIED`.
12. Blanket list scrape (`bob` listing `/users/alice/documents`) -> `PERMISSION_DENIED`.
