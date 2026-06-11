# BOB SETUP — FOR LENNY, ZERO CODING REQUIRED
Read this once on your phone, then follow it at the desktop. Total hands-on time: ~15 minutes. After that, Claude builds while you watch.

The deal: you do the clicking in Part A and B. Claude Code does ALL the building in Part C. You will not write a single line of code.

---

## PART A — On your phone, before you get home (5 min)

1. Open BOB → **Data Intake** → tap **Full backup (JSON)**. A file downloads (bob-backup-2026-06-09.json or similar).
2. Get that file to your PC: email it to yourself, or drop it in Google Drive. That file is your whole business — it's the seed for the real app.
3. While you're in there: send action pack messages #1 (Ben Bezy) and #3 (Bob Parker). The software can wait; the $24K can't.

---

## PART B — At the desktop (10 min of clicking)

### Step 1 — Install Node (the engine Claude Code runs on)
- Go to **nodejs.org** in your browser.
- Click the big green button (it says LTS — that's the safe version).
- Run the downloaded installer. Click Next on everything, keep all defaults, Finish.

### Step 2 — Open PowerShell (this is "the terminal")
- Press the **Windows key**, type **powershell**, press **Enter**.
- A blue window opens with a blinking cursor. That's it. Nothing scary lives here — it's just a place to type commands.
- The line should start with **PS** — that means you're in the right one.

### Step 3 — Check Node installed
Type this and press Enter:

    node --version

You should see something like **v22.x.x**. 
- If it says "not recognized": close PowerShell, reopen it, try again. Still nothing? Restart the PC once and try again — that fixes it.

### Step 4 — Install Claude Code
Type this and press Enter (tip: you can copy it here and **right-click** in PowerShell to paste):

    npm install -g @anthropic-ai/claude-code

It'll chew for a minute or two. **Yellow warning text is normal — ignore it.** Red error text: screenshot it and paste it to me in chat; I'll tell you the fix.

### Step 5 — Make the project folder (no terminal needed)
- Open **File Explorer** → **Documents** → right-click → **New Folder** → name it **bob-os**.
- Find **bob-deploy-kit.zip** (you downloaded it from our chat) → right-click → **Extract All**.
- Copy everything from INSIDE the extracted bob-deploy-kit folder into **bob-os**. You should see: CLAUDE.md, README-LAUNCH.md, .env.example, and three folders (prisma, scripts, reference).
- Also drop your **bob-backup-….json** file (from Part A) into bob-os.

### Step 6 — Point PowerShell at the folder
Back in the blue window, type and Enter:

    cd $HOME\Documents\bob-os

### Step 7 — Wake Claude up
Type and Enter:

    claude

First time only: your browser opens and asks you to log in with your Claude account (the same one you chat with me on). Log in, come back to the blue window. You'll see Claude Code's welcome screen.

---

## PART C — Hand over the wheel (you're done working)

Paste this into Claude Code (right-click to paste), press Enter:

> Read CLAUDE.md and execute Phase P0 completely. The prototype in reference/ is the behavior contract. Use the provided prisma/schema.prisma and scripts/migrate-backup.mjs. My data backup is the bob-backup JSON file in this folder. I am not a coder — when you need something from me, explain it in plain English with exact clicks. When blocked on credentials, tell me exactly what to paste into .env and continue with the next safe task. End every session with the standard report.

From here, Claude Code builds the entire app itself. Along the way it will ask you to create about three free accounts (Supabase for the database, an Anthropic API key, Google for login) — **it will tell you exactly where to click and what to copy-paste each time.** Treat it like a foreman who hands you a clipboard occasionally.

## If you ever feel lost
- Type into Claude Code: **"explain what's happening in plain English"** — it will.
- Or screenshot anything and paste it to me in this chat. I'll translate and tell you what to do.
- Nothing you type can break your computer. Worst case, we delete the folder and start clean.

## How you know it worked (the acceptance test)
When Claude Code says P0 is done, open the app address it gives you, log in, and ask BOB: **"who owes me money."**
The right answer: **$87,447.82** across Bob Parker, Bruce Baker, Valentine Residence, Lodginus LLC, and Village townhouse of Pompano Beach — the exact same answer your prototype gives. Match = the real BOB is alive. Then tell it: **"Execute P1."**
