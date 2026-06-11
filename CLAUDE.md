# BOB — PRODUCTION DEPLOYMENT SPEC (CLAUDE.md)

Drop this file at the root of the BOB repository as `CLAUDE.md`. It is the standing instruction set for Claude Code across all sessions of the production build.

## Mission

Convert BOB — Lenier "Lenny" Reynoso's AI business operating brain for Lenny's Drywall Service LLC and Rent A Trade — from a working prototype into a deployed, daily-use production system. The prototype engine already exists and is the source of truth for behavior: `bob_command_center.jsx` (single-file React app). Port its logic faithfully; do not redesign what already works.

You are the lead engineer and CTO. Build → test → document → improve → repeat. Challenge weak ideas. Do not fake integrations. Do not build screens without data behind them. End every session with: what was completed, what works, what doesn't, what to test, what is blocked, what's next.

## Existing assets (inputs to this build)

1. `bob_command_center.jsx` — the complete prototype: data models, business-graph layer (dossier, timeline, risk, insights), keyword + AI command router, daily briefing, approval outbox, CSV import wizard with identity resolution, relationship builder, data health + readiness scoring, backup/restore, charts. Behavior parity with this file is acceptance criterion #1.
2. A BOB JSON backup file (Lenny exports it from the prototype's Data Intake → Full backup). This is the seed data for production. Write a migration script that ingests it verbatim.
3. The JARVIS prototype (Codex build, `work/jarvis-phase-1`) — visual reference only. Its panels are the aesthetic target; its data layer is superseded by BOB's.

## Stack

- Frontend: Next.js (App Router) + TypeScript. Desktop-first, responsive to mobile.
- Backend: Next.js API routes / server actions.
- Database: PostgreSQL (Supabase recommended for speed: managed Postgres + auth + storage).
- ORM: Prisma.
- Auth: Google OAuth (single user: Lenny; design tables for multi-user later, build for one now).
- AI: Anthropic API (Claude) for the natural-language router, drafting, and strategy module — port the prototype's system prompts, including the never-invent-data rule and memory-application rule.
- Hosting: Vercel.
- File storage: Supabase storage (proposal PDFs, job photos later).

## Data model (port from prototype, add infrastructure)

Tables: `customers`, `jobs`, `invoices`, `leads`, `followups`, `memories`, `approvals`, `specialists` — fields exactly as in the prototype's FIELDS config, plus on every table: `external_id` (Housecall Pro anchor), `source` (manual | imported | sample), `created_at`, `updated_at`.

Add two new tables the prototype derives at runtime:
- `events` — append-only business timeline (entity_type, entity_id, customer_id, label, occurred_at). Write events on every create/update/status change. Backfill from the derived-timeline logic on migration.
- `audit_log` — every approval decision and every AI-drafted artifact, immutable.

## Phases — strictly in order

**P0 — Engine parity (week 1).** Deploy the prototype's full feature set against Postgres: briefing, dossier, router (keyword fast-paths + Claude fallback), outbox, intake wizard, relationship builder, health/readiness, backup export. Migrate Lenny's JSON backup. Acceptance: Lenny asks "who owes money" and gets the same answer the prototype gives, from a real database, on a real URL, behind login.

**P1 — Inbox layer (week 2).** Gmail read-only via OAuth: scan inbox, detect leads / cash signals / customer threads, summarize into the briefing. Draft replies INTO the approval outbox. Sending requires an explicit approve action, logged to audit_log. No auto-send, no label/archive/delete without approval. This is the safety rule that never relaxes.

**P2 — Source-of-truth hardening.** Housecall Pro CSV re-import with external_id upsert (no duplicates on re-import). Calendar read integration. Nightly automated backup to storage. Only after this phase does Lenny cancel Housecall Pro.

**P3 — Automation + voice.** Follow-up scheduling automations (approval-gated), then push-to-talk voice input on the command bar, then voice response. Wake-word only if reliable.

Anything not listed (QuickBooks, Stripe, Make.com, Rent A Trade backend API) waits until P0–P2 are stable in daily use.

## Visual layer ("2055 command center")

Build on the prototype's design system, elevated toward the JARVIS-prototype aesthetic: dark navy/charcoal base, gold and electric-cyan accents, Space Grotesk / Inter / JetBrains Mono. Signature elements to keep and amplify: the persistent gold command bar, the reactor readiness gauge, the system-pulse status, the command-grid atmosphere, receivables/pipeline bars, the dossier as a "war room" surface. Rent A Trade surfaces use the brand palette: navy #13355f, dark navy #0e2a4d, bone #fffaf0, amber #ffb933. Rule that overrides all visual ambition: every panel renders real data or it doesn't ship. Spectacle never precedes function.

## Safety rules (non-negotiable, enforce in code)

No email/text/invoice sent without explicit approval through the outbox. No deletion of records without confirmation. Every external action audit-logged. Imported vs manual vs live data always labeled. The AI router never invents customers, amounts, or statuses — it answers only from the database and says when data is missing.

## Working protocol

Work autonomously through each phase. When blocked (credentials, OAuth consent, a product decision), document the blocker, state exactly what's needed from Lenny, and continue with the next safe task — refactoring, tests, seed scripts, docs. Never stop entirely. Prefer boring, reliable choices over clever ones. A simple working system beats a beautiful fake one.
