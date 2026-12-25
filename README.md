# Club Desk

Club Desk brings event planning, task boards, blocker tracking, multi-round recruitment, event registration, and transactional email communications into one calm workspace — with **zero external npm dependencies** (Node.js >= 22.13.0 and built-in `node:sqlite`).

## Quick Start

1. Check your Node version:
   ```bash
   npm run check
   ```
2. Copy `.env.example` to `.env` (never commit `.env`):
   ```bash
   cp .env.example .env
   ```
3. Run the automated test suite (uses an isolated `:memory:` database in dry-run mode):
   ```bash
   npm test
   ```
4. Start the server:
   ```bash
   npm start
   ```
5. Open [http://127.0.0.1:3000](http://127.0.0.1:3000) and sign in with a demo account (`riya@club.test`, `ananya@club.test`, or `aditi@club.test` with password `clubdesk-demo`), or register as a student.

> By default in development, `EMAIL_DRY_RUN=true`. No real emails are sent — messages are logged to the server console and recorded in **Email Center -> Email History**.

## Project Layout

- `public/` — Landing page, workspace UI, Opportunity Hub, Selection Center, and Admin Email Center.
- `src/server.mjs` — HTTP server, security headers, origin checks, API routes, unsubscribe page, and Resend webhook endpoint.
- `src/env.mjs` — Minimal zero-dependency `.env` loader (never overrides existing environment variables or logs secret values).
- `src/store.mjs` — SQLite schema, safe idempotent migrations, and starter fixture/template seeding.
- `src/planner.mjs` — Events (edit, cancel, capacity, location, start time), tasks, blockers, reviews, and task email triggers.
- `src/opportunities.mjs` — Opportunities, rounds, applications, evaluations, interviews (schedule & reschedule), teams, and recruitment email triggers.
- `src/registrations.mjs` — Event participant registration system (duplicate prevention, capacity limits, cancellations, privacy-safe listings).
- `src/mailer.mjs` — Resend REST integration, dry-run mode, email validation, header sanitization, HTML email templates, status lookup, and webhook HMAC verification.
- `src/notifications.mjs` — Transactional email engine, idempotency keys, exponential retry backoff, communication preferences, and automatic event reminder scheduler (`3d`, `1d`, `2h`).
- `src/emails.mjs` — Admin Email Center backend (Team Emails, Event Participant Emails, Scheduled Emails, History, Templates, recipient selection, live preview).
- `src/scheduler.mjs` — Standalone persistent scheduler process (`npm run scheduler` or `npm run scheduler:once` for cron).
- `tests/email.test.mjs` — Automated `node:test` suite for email triggers, duplicates, reminders, permissions, preferences, and Email Center.

## Environment Variables

Configure these in `.env` locally or in your hosting platform's secret manager (never commit `.env` or API keys to Git):

| Variable | Default | Purpose |
| --- | --- | --- |
| `PORT` | `3000` | HTTP server port |
| `NODE_ENV` | `development` | `development` defaults to dry-run; `production` enables live Resend if `RESEND_API_KEY` is present and `EMAIL_DRY_RUN` is not `true` |
| `APP_BASE_URL` | `http://127.0.0.1:3000` | Public base URL used for task links, interview links, and unsubscribe URLs in emails |
| `CLUB_DB` | `./data/club.sqlite` | Optional alternate SQLite database path (or `:memory:`) |
| `CLUB_FIXTURE` | `./fixtures/club.json` | Optional alternate seed fixture JSON |
| `EMAIL_DRY_RUN` | `true` (dev) | Keep `true` for safe console dry-run; set `false` to send real emails via Resend |
| `EMAIL_PROVIDER` | `console` | `console` (dry-run) or `resend` (live Resend REST API) |
| `RESEND_API_KEY` | *(unset)* | Secret API key from Resend (`re_...`). Required for real delivery |
| `EMAIL_FROM` | `Club Desk <onboarding@resend.dev>` | Verified sender address (use your own verified domain in production) |
| `EMAIL_REPLY_TO` | *(empty)* | Default Reply-To email address for outgoing messages |
| `EMAIL_ALLOW_TEST_DOMAIN` | `false` | When `false`, live Resend mode skips `.test` / `.local` placeholder emails |
| `EVENT_REMINDERS_ENABLED` | `true` | Enables automatic `3d`, `1d`, and `2h` event & team reminders |
| `EVENT_TIMEZONE_OFFSET` | `+05:30` | Offset used with `event.day` and `event.start_time` when calculating reminder times |
| `EMAIL_POLL_INTERVAL_MS` | `30000` | Scheduler polling interval in milliseconds (minimum `5000`) |
| `EMAIL_MAX_RETRIES` | `3` | Maximum send attempts for transient provider/network failures |
| `EMAIL_RETRY_BASE_MS` | `60000` | Base delay for exponential backoff retries (capped at 30 minutes) |
| `EMAIL_UNSUBSCRIBE_SECRET` | *(optional)* | Secret configured for production hygiene |
| `RESEND_WEBHOOK_SECRET` | *(unset)* | Svix signing secret (`whsec_...`) to verify `POST /api/webhooks/resend` delivery events |

## Enabling Real Email Sending with Resend

Real email delivery is **disabled by default** until you provide a valid API key and verified sender configuration:

1. Create an account at [https://resend.com](https://resend.com).
2. Add and verify your club's domain in **Resend -> Domains** by adding the DNS records Resend provides (SPF/TXT, DKIM, and optional DMARC).
   - Without a verified domain, `onboarding@resend.dev` works **only** as a sandbox sender for your own Resend account email address.
3. Generate an API key in **Resend -> API Keys** with sending permission.
4. Set these values in your server's `.env` (or hosting environment variables):
   ```env
   EMAIL_DRY_RUN=false
   EMAIL_PROVIDER=resend
   RESEND_API_KEY=re_your_real_key_here
   EMAIL_FROM="Club Desk <noreply@yourverifieddomain.edu>"
   EMAIL_REPLY_TO=secretary@yourverifieddomain.edu
   APP_BASE_URL=https://clubdesk.yourverifieddomain.edu
   ```
5. (Optional, recommended) Configure a Resend webhook pointing to `https://your-domain/api/webhooks/resend` subscribed to `email.sent`, `email.delivered`, `email.delivery_delayed`, `email.bounced`, and `email.complained`. Set `RESEND_WEBHOOK_SECRET` to the webhook's signing secret so delivery statuses update automatically in **Email History**.
6. Restart the server (`npm start`). Verify the badge in **Email Center** reads **Resend Live API**.

## Protecting Student Email Data

- `.gitignore` excludes `.env`, `.env.*` (except `.env.example`), `data/*.sqlite`, `data/*.sqlite3`, `data/*.db`, WAL/journal files, and backups.
- Local `data/club.sqlite` is **not** deleted by Git untracking — it stays on disk for your local app.
- Every outgoing email is sent strictly **one-to-one** (`to: [singleAddress]`). Student email addresses are never exposed in shared `To`/`Cc` headers.
- Admin-only routes (Email Center, campaign history, event registration lists, Selection Center) enforce server-side role authorization (`Secretary` or `Event lead`).
- Evaluation internal notes are strictly excluded from all applicant emails.
- Recipients can manage email preferences inside **Profile -> Email Preferences** or via the personal `List-Unsubscribe` / `/unsubscribe?token=...` link in emails.

## Phase 2 Email & Event Features

- **Task Assignment & Deadline Emails**: Automatically notifies assigned members when a task is created/assigned or when its deadline changes (includes title, description, deadline, event name, and deep link; duplicate-protected).
- **Interview Scheduling & Rescheduling**: Sends invite emails on schedule and updated emails on reschedule (with date, time, location/meeting link, and instructions).
- **Selection Result Emails**: Supports every database status (`applied`, `under_review`, `assessment_pending`, `assessment_submitted`, `qualified`, `interview_scheduled`, `selected`, `waitlisted`, `not_qualified`). Private evaluations are never emailed until published.
- **Event Registration System**: Stores participant name, email, event ID, status, and timestamp. Enforces duplicate prevention, respects event capacity, supports cancellation, and sends confirmation emails.
- **Automatic Event Reminders**: Persistently queues `3 days`, `1 day`, and `2 hours` reminders for **registered participants** and **organizing-team members** (task owners). Cancelled registrations never receive reminders; rescheduling cancels stale reminders and schedules new ones; cancelling an event stops reminders and notifies attendees/team.
- **Admin Email Center**: Dedicated tabs for **Team Emails**, **Event Participant Emails**, **Compose (All Audiences)**, **Scheduled Emails**, **Email History**, and **Email Templates** with checkbox recipient selection, live preview, immediate send, scheduling, cancellation, status refresh, and retry failed.

## Deploying the Persistent Scheduler

When Club Desk is running (`npm start`), an in-process scheduler automatically recovers interrupted jobs, reconciles event reminders, processes scheduled campaigns, and retries transient failures.

For production deployments where the web process may sleep or scale horizontally, run the standalone scheduler against the same database (`CLUB_DB`) and environment variables:

### Option A: Continuous background worker (PM2 / systemd / PaaS worker)
```bash
npm run scheduler
```
Example `systemd` unit (`/etc/systemd/system/clubdesk-scheduler.service`):
```ini
[Unit]
Description=Club Desk Email & Reminder Scheduler
After=network.target

[Service]
WorkingDirectory=/path/to/club-desk
EnvironmentFile=/path/to/club-desk/.env
ExecStart=/usr/bin/node src/scheduler.mjs
Restart=always
RestartSec=10

[Install]
WantedBy=multi-user.target
```

### Option B: System cron (run once per minute)
```cron
* * * * * cd /path/to/club-desk && /usr/bin/node src/scheduler.mjs --once >> /var/log/clubdesk-scheduler.log 2>&1
```

All reminder and transactional jobs use SQLite-backed `idempotency_key` uniqueness and atomic status claims, so running both the web server and the standalone scheduler safely prevents duplicate emails.

## Historical Notes

See [DEVLOG.md](DEVLOG.md) and [IDEAS.md](IDEAS.md) for earlier project notes.
