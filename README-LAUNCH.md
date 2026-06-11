# BOB — LAUNCH RUNBOOK
From this folder to a deployed operating system. Follow in order.

## What's in this kit
- `CLAUDE.md` — the master build spec. Claude Code reads this automatically every session.
- `reference/bob_command_center.jsx` — the working prototype. Behavior parity with this file is acceptance criterion #1.
- `prisma/schema.prisma` — the production database schema, ready to migrate.
- `scripts/migrate-backup.mjs` — pours your BOB JSON backup into the database.
- `.env.example` — every credential the system needs, with where to get each one.

## Step 0 — Export your data (do this in the prototype FIRST)
Open BOB → Data Intake → **Full backup (JSON)**. Save the file. This is the seed for production.

## Step 1 — Install Claude Code (one time)
Requires Node.js 18+. Then:

    npm install -g @anthropic-ai/claude-code

First run will ask you to log in with your Claude account (Pro/Max subscription or Console account). Full install options and troubleshooting: https://code.claude.com/docs/en/quickstart

## Step 2 — Create the project
    mkdir bob-os && cd bob-os
    # copy everything from this kit into the folder, plus your backup JSON
    git init

## Step 3 — Launch the build
    claude

Then give it this exact instruction:

> Read CLAUDE.md and execute Phase P0 completely. The prototype in reference/ is the behavior contract. Use the provided prisma/schema.prisma and scripts/migrate-backup.mjs. My data backup is bob-backup-<date>.json. Work autonomously; when blocked on credentials, tell me exactly what to paste into .env and continue with the next safe task. End the session with the standard report.

## Step 4 — Credentials (you'll be asked for these during P0)
1. **Supabase**: create a free project at supabase.com → copy the Postgres connection string → `DATABASE_URL`.
2. **Anthropic API key**: platform.claude.com → `ANTHROPIC_API_KEY`.
3. **Google OAuth** (login now, Gmail in P1): Google Cloud Console → OAuth client → ID + secret.
4. Run `openssl rand -base64 32` → `NEXTAUTH_SECRET`.

## Step 5 — Acceptance test for P0 (don't skip)
On the deployed URL, behind your login, ask BOB: **"who owes me money."**
Correct answer: $87,447.82 across Bob Parker, Bruce Baker, Valentine Residence, Lodginus LLC, and Village townhouse of Pompano Beach — same as the prototype. If it matches, P0 is done. Then and only then, say: "Execute P1."

## Standing rules (already in CLAUDE.md — hold the line)
- Nothing sends without approval. ALLOW_AUTO_SEND stays false.
- Don't cancel Housecall Pro until P2 (re-import + nightly backups) is stable.
- Every session ends with: completed / working / not working / test / blocked / next.
