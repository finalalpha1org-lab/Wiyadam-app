# Wiyadam Guide — Phase 0 Security Specification

## 1. Data Invariants
1. **Strict Ownership & Email Verification**: Every document in `/users/{userId}` and its subcollections (`incomes`, `expenses`, `loans`, `bills`, `reminders`, `businessProducts`, `businessSales`, `businessExpenses`) belongs exclusively to `userId == request.auth.uid` with `request.auth.token.email_verified == true`.
2. **Parent Existence Gate**: No subcollection document may exist without an existing (or same-batch created) `/users/{userId}` document (`existsAfter(/databases/$(database)/documents/users/$(userId))`).
3. **Immutable Ownership & Creation Timestamps**: `uid` and `createdAt` cannot be modified after creation, and `createdAt` / `updatedAt` must equal `request.time`.
4. **Strict Payload Boundaries**: Every document enforces exact key allowlists (`hasAll` + `hasOnly` on create, action-scoped `affectedKeys().hasOnly(...)` on update), bounded string lengths, numeric ranges, and valid ID regexes (`^[a-zA-Z0-9_-]+$`).
5. **Owner-Isolated Direct Review Inbox (`/reviews/{reviewId}`)**: Any app user (including guest/local users) may `create` a strictly validated, bounded review with `status == 'new'` and `request.time` timestamps, but `get`, `list`, `update`, and `delete` are strictly restricted to the verified owner account (`request.auth.token.email_verified == true && request.auth.token.email == 'finalalpha1org@gmail.com'`).

## 2. The "Dirty Dozen" Adversarial Payloads
1. **Cross-Tenant Read/Write**: User B tries to read or write `/users/{userA}/incomes/inc1` -> `PERMISSION_DENIED`.
2. **Unverified Email Bypass**: Authenticated user with `email_verified: false` attempts write -> `PERMISSION_DENIED`.
3. **UID Spoofing on Create**: User A writes `uid: "userB"` inside `/users/{userA}/expenses/exp1` -> `PERMISSION_DENIED`.
4. **Shadow Field Injection**: User A includes `"isAdmin": true` or `"shadow": 1` in `BillEntry` or `DirectReview` create -> `PERMISSION_DENIED`.
5. **Immutable Field Tampering**: User A updates `createdAt` or `uid` on an existing `LoanEntry` -> `PERMISSION_DENIED`.
6. **Client Timestamp Forgery**: User A sends a past `createdAt` instead of `request.time` -> `PERMISSION_DENIED`.
7. **ID Poisoning**: Document ID longer than 128 chars or containing invalid symbols (`../bad$id`) -> `PERMISSION_DENIED`.
8. **Type / Boundary Poisoning on Loan**: Negative `balance: -500` or `dueDay: 35` or `annualRate: 999` -> `PERMISSION_DENIED`.
9. **Denial-of-Wallet String Bloat**: `title`, `notes`, or `DirectReview.message` / `dataUrl` exceeding `maxLength` -> `PERMISSION_DENIED`.
10. **Unbounded Arrays**: `marketPrices` array with > 30 items or `DirectReview.attachments` with > 2 items or non-image dataUrl -> `PERMISSION_DENIED`.
11. **Invalid Enum Value**: `ExpenseEntry.category` set to `"invalid_cat"`, `DirectReview.status` spoofed to `"read"` on create, or `UserSettings.lang` set to `"fr"` -> `PERMISSION_DENIED`.
12. **Blanket Read / Non-Owner Review Scrape**: Non-owner user (or spoofed unverified owner email) attempts `get`, `list`, `update`, or `delete` on `/reviews/{reviewId}` -> `PERMISSION_DENIED`.
