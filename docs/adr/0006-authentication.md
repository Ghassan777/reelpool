# ADR 0006: Authentication, sessions and access control

Status: Accepted (Ghassan, 2026-12-11)
Date: 2026-12-11

## Context
ADR 0001 fixed the approach: our own auth in the API, argon2id, httpOnly cookies, sessions in
Postgres, TOTP for admins. This records the details implemented in `apps/api/src/auth`.

## Decision
- **Passwords**: argon2id, m=19 MiB, t=2, p=1 (OWASP minimum). 12–128 characters, no composition
  rules (NIST 800-63B). Unknown emails still run a dummy hash so timing doesn't reveal accounts.
  Not yet: breached-password check (HIBP), password reset (the `UserToken` table already has a
  `PASSWORD_RESET` purpose).
- **Sign-up**: email + password + `creator` or `business` + an *active* country (only LB today).
  Staff roles are never self-assigned; they are granted with `pnpm db:grant-role`. Sign-up answers
  the same whether or not the email exists; the existing owner gets an email instead.
- **Email verification**: single-use 256-bit token, 24 h, only its HMAC stored. A new link kills
  the previous one. Unverified users can sign in, see `/me`, resend the link and sign out; every
  other route returns `EMAIL_NOT_VERIFIED`.
- **Sessions**: random 256-bit token in an httpOnly, SameSite=Lax cookie (`__Host-sid` in
  production, so HTTPS-only and host-bound). The database stores HMAC-SHA256(`SESSION_SECRET`,
  token). Lifetime 30 days absolute / 7 days idle for creators and businesses, 12 hours for staff
  (all configurable). Login rotates the session; logout and logout-all revoke in the database.
  Suspension takes effect on the next request.
- **CSRF**: SameSite=Lax plus an Origin allow-list (`WEB_ORIGIN`) on every non-GET request.
- **Access control**: every route requires a session unless marked `@Public()`. Guards check
  permission keys (`@RequirePermissions`), never role names. Roles and permissions are defined in
  `packages/core/src/access.ts` and synced to the database by `pnpm db:seed`. Country-scoped roles
  are stored and returned but not yet enforced per resource (comes with the first scoped feature).
- **TOTP**: required on every session for `admin` and `super_admin`, optional for others (once
  turned on, required). RFC 6238, SHA-1, 6 digits, 30 s, ±1 step. The secret is encrypted with
  AES-256-GCM (`TOKEN_ENCRYPTION_KEY`). Each time step is accepted once (no replay). Five wrong
  codes revoke the session. Not yet: recovery codes; a locked-out admin is reset by a super admin
  (manual DB step until an admin screen exists).
- **Rate limits**: per IP and route, in memory (register 5/min, login and MFA 10/min). Fine for a
  single API process; move to a Postgres store before running several instances.
- **Audit**: register, email verify, login, logout-all, MFA enable and MFA verify are written to
  the append-only `AuditLog`. Failed logins go to the application log only.
- **Email**: an `EmailSender` port with a `log` adapter for development. Config refuses `log` in
  production, so production can't start until a real provider is chosen and integrated.

## Consequences
- Choosing an email provider is now a blocker for any deployed environment. Deferred by Ghassan
  on 2026-12-11 for budget reasons (Postmark was recommended); development keeps the `log` adapter.
- Admin recovery without recovery codes depends on a super admin being reachable.
- Multi-instance deployment needs the rate-limit store moved off process memory.
