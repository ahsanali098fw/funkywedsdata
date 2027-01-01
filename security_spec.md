# FunkyWeds Security Specification

## 1. Data Invariants
1. **Primary Admin Authority**: Only the verified administrator (`request.auth.token.email == 'ahsanali098a@gmail.com' && request.auth.token.email_verified == true`) can edit `/profiles/funkyweds` or manage `/allowed_users/{userEmail}`.
2. **Selected Login Allowlist**: `/allowed_users/{userEmail}` stores the emails selected by the admin to log in. Non-admins can only read their own email document (`request.auth.token.email == userEmail`) to verify login eligibility and cannot list or read other users' emails (PII isolation).
3. **Editor Role Enforcement**: Posts under `/profiles/funkyweds/posts/{postId}` can be created/updated/deleted only by the primary admin or an active `editor` listed in `/allowed_users/{email}`.
4. **Email Spoofing Protection**: All privileged checks require `request.auth.token.email_verified == true`.
5. **Immutable Identity & Timestamps**: `uid`, `ownerUid`, `email`, `addedBy`, and `createdAt` cannot be mutated after creation; timestamps must equal `request.time`.

## 2. The "Dirty Dozen" Payloads
1. **Unlisted User Writing Profile**: Unlisted signed-in user updating `/profiles/funkyweds` -> `PERMISSION_DENIED`.
2. **Approved Viewer Writing Profile or Posts**: User in `/allowed_users` with `role: 'viewer'` creating/deleting posts -> `PERMISSION_DENIED`.
3. **Paused Editor Writing Posts**: User in `/allowed_users` with `role: 'editor'` and `active: false` creating posts -> `PERMISSION_DENIED`.
4. **Non-Admin Reading Another User's Allowlist Doc**: `userA@example.com` reading `/allowed_users/userB@example.com` -> `PERMISSION_DENIED`.
5. **Non-Admin Listing `/allowed_users`**: `getDocs(collection(db, 'allowed_users'))` by non-admin -> `PERMISSION_DENIED`.
6. **Non-Admin Self-Adding to Allowlist**: `attacker@example.com` creating `/allowed_users/attacker@example.com` -> `PERMISSION_DENIED`.
7. **Admin Email Spoofing (Unverified)**: `email: 'ahsanali098a@gmail.com'` with `email_verified: false` -> `PERMISSION_DENIED`.
8. **Invalid Role Injection**: Admin adding `/allowed_users/x@y.com` with `role: 'superadmin'` -> `PERMISSION_DENIED`.
9. **Ghost Field Injection on Allowlist**: Sending `{ ..., extra: true }` -> `PERMISSION_DENIED`.
10. **Editor Editing Admin Bio**: Approved `editor` updating `/profiles/funkyweds` bio -> `PERMISSION_DENIED`.
11. **Client-Forged Timestamp**: Creating allowlist or post with client timestamp -> `PERMISSION_DENIED`.
12. **Profile List Scraping**: Calling `getDocs(collection(db, "profiles"))` -> `PERMISSION_DENIED`.
