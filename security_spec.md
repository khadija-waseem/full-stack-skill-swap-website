# SkillSwap Firestore Security Spec

## 1. Data Invariants
- Every member profile document `/users/{uid}` contains NO PII (no email). Private PII (`email`, `role`, `notificationPrefs`, `blockedUids`) lives exclusively in `/users/{uid}/private/account`, readable only by the owner or a verified admin.
- Only verified admin (`request.auth.token.email_verified == true && request.auth.token.email == 'khaadeejaa2006@gmail.com'`) or a doc in `/admins/{uid}` grants admin privileges. Users cannot self-assign `role: 'admin'`.
- Sessions and messages can only be read by their exact two participants (`request.auth.uid in resource.data.participantUids`).
- Reviews cannot be self-authored (`fromUid != toUid`) and must reference an existing member doc.
- Chat messages and credit ledger transactions are immutable after creation.
- Completed, rejected, and cancelled sessions cannot transition back to active states (except by an admin).
- Learning goals and notifications can only be read/modified by their owner.
- Reports and support tickets are readable only by their author or a verified admin; only an admin can resolve/respond.
- Every document ID path variable is validated by `isValidId()` (`^[a-zA-Z0-9_-]+$`, `<= 128` chars) on single-document ops.
- Every write passes an entity-specific `isValid*()` helper checking required keys, allowed keys (`hasOnly`), types, size limits, and server timestamps (`request.time`).

## 2. Dirty Dozen Attack Payloads (All Must Return `PERMISSION_DENIED`)
1. **Shadow Field Injection on UserProfile Create:** `{ uid, appId, name, ..., isAdmin: true }` → denied by `hasOnly(...)`.
2. **Self-Role Escalation on UserPrivate Create:** `{ uid, email, role: 'admin', ... }` → denied unless `isAdmin()`.
3. **Cross-User PII Read:** User B reads `/users/userA/private/account` → denied.
4. **Email Spoof Admin Attempt:** User with `email: 'khaadeejaa2006@gmail.com'` and `email_verified: false` tries `toggleActive` → denied by `email_verified == true`.
5. **Poisoned Document ID:** Create `/users/bad id!!$$` (or >128 chars) → denied by `isValidId()`.
6. **Self-Review Attack:** Create `/reviews/x` with `fromUid == toUid` → denied.
7. **Review Impersonation:** Create `/reviews/x` with `fromUid == otherUid` → denied.
8. **Session Hijacking Read:** User C lists `/sessions` without being in `participantUids` → denied.
9. **Terminal State Resurrection:** Participant updates a `completed` session back to `accepted` → denied.
10. **Message Impersonation / Tampering:** Sender sets `senderUid != request.auth.uid` or tries to `update`/`delete` a message → denied.
11. **Value Poisoning on Update:** Update `name` with a 5000-character string or non-string boolean → denied by `isValidUserProfile()`.
12. **Blanket Query Scraping:** Unauthenticated read on `/users`, `/sessions`, `/messages`, `/tickets`, `/reports`, or `/transactions` → denied.
