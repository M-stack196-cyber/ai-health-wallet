# Real e-mail provider: owner-decided demo setup (Phase C8)

Date: 2026-12-05. Rows: M01-004, M09-010, M09-019, M10-003, M10-009. Config: CFG-04.

**This is not approval of any provider for real patients.** The owner chose a Gmail account for the demo. CFG-04 stays open.

## Values the owner chose (2026-12-05)

| Question | Choice |
| --- | --- |
| Provider | A Gmail account owned by the project, sending through Gmail SMTP |
| Login | A Google App Password, created and stored by the owner in the local settings file. It is never typed in chat and never read or printed by the code. |
| Real test inbox | The same Gmail account (it sends one message to itself) |
| Doctor one-time code (OTP) | Stays valid for 10 minutes, with the retry and resend limits already in the code |

## What was built

- A new `smtp` mode for the security e-mails: verification codes, password reset, guardian invitation and the doctor code (`backend/src/auth/smtp-provider.ts`, `backend/src/auth/security-email.ts`). It plugs into the existing queue, so retries, one-send-only, dropping unsafe mail and deleting the sealed code after sending all work the same as before.
- Connection: implicit TLS to `smtp.gmail.com` port 465, with certificate checks on. Plain TCP is allowed only for a loopback test server. Any other plain connection is refused.
- Failures are sorted: a wrong login, a refused address or a bad setting is final. A busy server (4xx), a dead server or a timeout is retried (up to 3 tries). Messages show only a category, never the server's reply.
- Safety: addresses, subject and text are checked before any connection. Line breaks, extra recipients and non-ASCII subjects are refused, and lines that start with a dot are protected.
- A one-off owner command that sends one test message from the account to itself: `npm run email:smtp:check` (from `backend/`). It prints `delivered` or a failure category only.

## How the owner turns it on

Set these in `backend/.env` on your own computer. This list shows names only:

`AUTH_SECURITY_EMAIL_MODE=smtp`, `AUTH_SECURITY_EMAIL_PROVIDER_APPROVED=true`, `AUTH_SECURITY_EMAIL_FROM` (the Gmail address), `AUTH_SECURITY_EMAIL_SMTP_USER` (the same address), `AUTH_SECURITY_EMAIL_SMTP_PASSWORD` (the App Password), `AUTH_SECURITY_EMAIL_ENCRYPTION_KEY` (a random 32-byte hex key). Optional: `AUTH_SECURITY_EMAIL_SMTP_HOST`, `AUTH_SECURITY_EMAIL_SMTP_PORT`, `AUTH_SECURITY_EMAIL_SMTP_TLS`.

`AUTH_SECURITY_EMAIL_PROVIDER_APPROVED=true` records that the owner chose to use this provider. It is not a privacy or security approval.

Then run `npm run email:smtp:check`. Mail is sent by the same worker command as before (`security-email-entry.ts --drain-once`).

## What is not done

- **Gmail is a demo provider.** It allows about 500 messages a day, and the sender is the Gmail address itself. For real patients a proper provider with a verified sender domain is needed (SES, SendGrid, Postmark or similar). That stays open under CFG-04.
- **No real message has been sent by Claude.** The App Password is in the owner's file, which Claude does not read. The tests use a fake SMTP server on the same computer. Whether Gmail itself accepts the login and delivers to the inbox is **not yet tested** until the owner runs `npm run email:smtp:check`.
- **Guardian medical e-mails** (digest and serious-finding alerts) still use the synthetic provider. They contain health information, and their rules and consent wording are phase C9 (CFG-06, CFG-07, CFG-11).
- **Bounces, spam checks and delivery receipts** from the mailbox provider are not tracked.
- **Security and privacy review** of the provider has not happened.

## Evidence

- `backend/src/r5/r5.test.ts` (`npm run r5:test`): C8-01 to C8-04. A message is delivered once to the right person with the right login and no password in it. A wrong login and a refused address are final, a busy server is retried, a dead or silent server is a transport or timeout failure. The settings fail closed and no error names a value. The text is built safely.
