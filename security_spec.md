# Wiyadam Guide — Phase 0 Security Specification

## 1. Data Invariants
1. **Strict Ownership & Email Verification**: Every document in `/users/{userId}` and its subcollections (`incomes`, `expenses`, `loans`, `bills`) belongs exclusively to `userId == request.auth.uid` with `request.auth.token.email_verified == true`.
2. **Parent Existence Gate**: No `incomes`, `expenses`, `loans`, or `bills` document may exist without an existing (or same-batch created) `/users/{userId}` document (`existsAfter(/databases/$(database)/documents/users/$(userId))`).
3. **Immutable Ownership & Creation Timestamps**: `uid` and `createdAt` cannot be modified after creation, and `createdAt` / `updatedAt` must equal `request.time`.
4. **Strict Payload Boundaries**: Every document enforces exact key allowlists (`hasAll` + `hasOnly` on create, action-scoped `affectedKeys().hasOnly(...)` on update), bounded string lengths, numeric ranges, and valid ID regexes (`^[a-zA-Z0-9_-]+$`).

## 2. The "Dirty Dozen" Adversarial Payloads
1. **Cross-Tenant Read/Write**: User B tries to read or write `/users/{userA}/incomes/inc1` -> `PERMISSION_DENIED`.
2. **Unverified Email Bypass**: Authenticated user with `email_verified: false` attempts write -> `PERMISSION_DENIED`.
3. **UID Spoofing on Create**: User A writes `uid: "userB"` inside `/users/{userA}/expenses/exp1` -> `PERMISSION_DENIED`.
4. **Shadow Field Injection**: User A includes `"isAdmin": true` or `"shadow": 1` in `BillEntry` create -> `PERMISSION_DENIED`.
5. **Immutable Field Tampering**: User A updates `createdAt` or `uid` on an existing `LoanEntry` -> `PERMISSION_DENIED`.
6. **Client Timestamp Forgery**: User A sends a past `createdAt` instead of `request.time` -> `PERMISSION_DENIED`.
7. **ID Poisoning**: Document ID longer than 128 chars or containing invalid symbols (`../bad$id`) -> `PERMISSION_DENIED`.
8. **Type / Boundary Poisoning on Loan**: Negative `balance: -500` or `dueDay: 35` or `annualRate: 999` -> `PERMISSION_DENIED`.
9. **Denial-of-Wallet String Bloat**: `title` or `notes` exceeding `maxLength` (e.g., 500KB string) -> `PERMISSION_DENIED`.
10. **Unbounded Market Prices Array**: `marketPrices` array with > 15 items or invalid element fields -> `PERMISSION_DENIED`.
11. **Invalid Enum Value**: `ExpenseEntry.category` set to `"invalid_cat"` or `UserSettings.lang` set to `"fr"` -> `PERMISSION_DENIED`.
12. **Blanket Collection Group / Root Scrape**: Authenticated user attempts `get` or `list` on `/users` or `/test/connection` -> `PERMISSION_DENIED`.
