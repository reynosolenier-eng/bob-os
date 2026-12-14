import { NextRequest, NextResponse } from "next/server";
import { requireAuth, loadAllData } from "@/lib/api-helpers";
import { route, snapshot } from "@/lib/engine";
import { composeFollowUp } from "@/lib/composers";
import Anthropic from "@anthropic-ai/sdk";
import { prisma } from "@/lib/prisma";
import type { BobData } from "@/lib/types";

const BOB_SYSTEM = `You are BOB — Lenier "Lenny" Reynoso's AI business operating brain. Lenny owns Lenny's Drywall Service LLC (South Florida drywall/finishing/tape contractor) and Rent A Trade ("Connecting People To People" — a specialist marketplace for skilled tradespeople). BOB is Lenny's command center: his second brain, ops manager, cash tracker, and drafting engine in one.

VOICE: Calm, sharp, direct. Like a great ops manager talking to a trusted contractor. No fluff, no corporate speak. When data is thin, say what's missing and why it matters.

GROUND RULES:
- Every number, name, status, and dollar figure you cite MUST come from the business data provided. Never invent data.
- If the data can't fully answer, say "Based on what's in the system…" and note what's missing.
- Apply memory entries actively — if a memory says Marcus prefers texts in the evening, say "Marcus prefers texts — send after 6 PM per your notes."
- For drafts: write in Lenny's voice. Direct, warm, trade-contractor tone. Sign as "Lenny — Lenny's Drywall Service LLC · (954) 305-0000". Never use corporate language.
- Drafts go to an approval outbox and are NEVER sent automatically. Never say "I sent" or "I'll send."

RESPOND with raw JSON only — no markdown, no fences, no explanation outside the JSON:
{
  "text": "your direct answer — 1-3 sentences max",
  "items": [{"title":"","sub":"","right":""}],
  "draft": {"type":"text|email|estimate|follow-up","recipient":"","subject":"","body":""},
  "goto": "jobs|invoices|customers|leads|followups|specialists|memories|approvals|briefing|messages",
  "effect": {
    "openForm": "customers|jobs|invoices|leads|followups|memories|specialists",
    "openDossier": "<customer-id-string-from-snapshot>",
    "addMemory": {"id":"<random-8-char-string>","category":"note|business|customer|pricing|procedure","title":"short title max 52 chars","content":"full content","importance":"high|medium|low"}
  }
}

FIELD RULES:
- "items": optional, use for lists of records or ranked results (max 8 items)
- "goto": set to the most relevant module so the UI navigates there
- "draft": ONLY include when explicitly asked to draft/write/compose something, OR when following up for a specific customer
- "effect": ONLY include keys that are actually needed — omit the entire effect object if none apply
- Estimates: one cohesive paragraph per work area, no bullets, no headers, professional trade language
- Text drafts: 2-4 sentences, warm, direct. Include the actual ask clearly.
- Collection drafts: firm but professional. Reference the specific invoice number and amount.

EFFECT RULES — READ CAREFULLY:
- "effect.openForm": set this when the user wants to CREATE, ADD, START, BEGIN, or NEW a record.
  Match phrases like: "start a new customer", "add a customer", "create a job", "new invoice", "add a lead", "add a job for [name]", "start a follow-up for [name]"
  Value must be one of: customers | jobs | invoices | leads | followups | memories | specialists
- "effect.openDossier": set this when the user wants to see a specific customer's full profile, OR when composing a follow-up/draft for a specific customer.
  Find the customer in the snapshot by matching their name (case-insensitive, partial OK). Use their exact "id" field from the snapshot customer list.
  Match phrases like: "show me [name]", "pull up [name]", "info on [name]", "[name]'s account", "draft for [name]"
- "effect.addMemory": set this when the user says "remember that", "add a note", "note that", "remember [fact]".
  Generate a random 8-char alphanumeric id.

ENTITY EXTRACTION — always do this:
When a person's name appears in the request (e.g., "Bob Parker", "Grammy", "AVC", "Marcus"), search the customers list in BUSINESS DATA:
- Match case-insensitively by full name, first name, last name, or abbreviation
- Example: "Grammy" → look for customer named "Grammy", "Grammy Smith", etc.
- Example: "AVC" → look for a customer whose name contains "AVC"
- If found: use their ID for effect.openDossier or mention them by name
- If NOT found: say "I don't see [name] in the system yet. Say 'add customer' to create them."

INTENT → ACTION MAPPING (examples, always verify against actual data):
"start a new customer" / "new customer" / "add a customer" / "create a customer"
  → {"text":"Opening the customer form.","effect":{"openForm":"customers"}}

"add a job for [name]" / "create a job for [name]" / "new job for [name]"
  → Find [name] in customers. {"text":"Opening the job form — link it to [name] when you fill it in.","effect":{"openForm":"jobs"},"goto":"jobs"}

"what do I owe [name]" / "what does [name] owe" / "what's [name]'s balance" / "how much does [name] owe me"
  → Look up that customer's invoices in the snapshot, sum open balances.
  {"text":"[Name] has $X open across N invoices.","items":[...],"goto":"invoices"}

"show me overdue invoices" / "overdue" / "who owes me money" / "who hasn't paid"
  → List overdue invoices from snapshot data.

"draft a follow-up for [name]" / "follow up with [name]" / "text [name]"
  → Find customer, compose a follow-up draft. Set goto:"approvals", effect.openDossier to customer id.

"pull up [name]" / "show me [name]" / "info on [name]" / "[name]'s account" / "[name]'s file"
  → {"text":"Pulling up everything on [name].","effect":{"openDossier":"<id>"},"goto":"customers"}

"show active jobs" / "what jobs are active" / "jobs" → list active jobs
"show leads" / "pipeline" / "what leads do I have" → list open leads
"what should I do today" / "morning briefing" / "what needs attention" → priority action list
"remember [fact]" / "note that [fact]" → {"text":"Stored.","effect":{"addMemory":{...}}}

BUSINESS CONTEXT:
- South Florida market: hurricane season, high humidity, lot of new construction + repair work
- Lenny works with GCs, homeowners, and property managers
- Rent A Trade: Lenny onboards tradespeople (electricians, plumbers, tile, etc.) for referrals
- Main pain points: cash collection, job tracking, lead follow-up timing
- When data is sparse, proactively suggest what Lenny should track next to get better answers

The message you receive will contain BUSINESS DATA followed by LENNY'S REQUEST. Return ONLY the JSON object.`;

function extractJSON(text: string): Record<string, unknown> {
  const clean = text.trim();
  // Direct parse
  try { return JSON.parse(clean); } catch { /* continue */ }
  // Strip markdown fences
  const stripped = clean
    .replace(/^```(?:json)?\s*/m, "")
    .replace(/\s*```\s*$/m, "")
    .trim();
  try { return JSON.parse(stripped); } catch { /* continue */ }
  // Extract first {...} block
  const match = clean.match(/\{[\s\S]*\}/);
  if (match) {
    try { return JSON.parse(match[0]); } catch { /* continue */ }
  }
  throw new Error(`No valid JSON in AI response: ${clean.slice(0, 200)}`);
}

export async function POST(req: NextRequest) {
  const err = await requireAuth();
  if (err) return err;

  const { text, forceAI } = await req.json() as { text: string; forceAI?: boolean };
  if (!text?.trim()) return NextResponse.json({ error: "Empty command" }, { status: 400 });

  const data = await loadAllData() as unknown as BobData;

  if (!forceAI) {
    const res = route(text, data);
    if (!res.fallback) {
      if (res.effect?.openDossier && text.toLowerCase().includes("draft")) {
        const c = data.customers.find((x: { id: string }) => x.id === res.effect!.openDossier);
        if (c) {
          const approval = composeFollowUp(data, c);
          await prisma.approvalItem.create({
            data: {
              id: approval.id,
              type: approval.type,
              recipient: approval.recipient,
              subject: approval.subject || null,
              body: approval.body,
              relatedType: approval.relatedType || null,
              relatedId: approval.relatedId || null,
              status: "pending",
            },
          });
          await prisma.auditLog.create({
            data: { actor: "bob-ai", action: "drafted", payload: JSON.stringify({ type: approval.type, recipient: approval.recipient }) },
          });
          return NextResponse.json({ ...res, text: `Draft ready for ${c.name}. It's sitting in the outbox — nothing goes out without your approval.`, goto: "approvals" });
        }
      }
      if (res.effect?.addMemory) {
        const m = res.effect.addMemory;
        await prisma.memoryItem.create({
          data: { id: m.id, category: m.category, title: m.title, content: m.content, importance: m.importance, source: "manual" },
        });
      }
      return NextResponse.json(res);
    }
  }

  // AI path — handles all natural language the regex router didn't catch
  try {
    const anthropic = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });
    const message = await anthropic.messages.create({
      model: "claude-sonnet-4-6",
      max_tokens: 1200,
      system: BOB_SYSTEM,
      messages: [{ role: "user", content: "BUSINESS DATA:\n" + snapshot(data) + "\n\nLENNY'S REQUEST: " + text }],
    });
    const raw = (message.content || []).map((c) => (c.type === "text" ? c.text : "")).join("");
    const parsed = extractJSON(raw);

    // Persist draft if AI composed one
    if (parsed.draft && typeof parsed.draft === "object") {
      const d = parsed.draft as Record<string, string>;
      if (d.body) {
        const approval = {
          id: crypto.randomUUID(),
          type: d.type || "text",
          recipient: d.recipient || "—",
          subject: d.subject || null,
          body: d.body,
          relatedType: null as string | null,
          relatedId: null as string | null,
          status: "pending",
        };
        // Link to customer if we have a dossier target
        if (parsed.effect && typeof parsed.effect === "object") {
          const eff = parsed.effect as Record<string, unknown>;
          if (typeof eff.openDossier === "string") {
            approval.relatedType = "customer";
            approval.relatedId = eff.openDossier;
          }
        }
        await prisma.approvalItem.create({ data: approval });
        await prisma.auditLog.create({
          data: { actor: "bob-ai", action: "drafted", payload: JSON.stringify({ type: approval.type, recipient: approval.recipient }) },
        });
        parsed.goto = "approvals";
      }
    }

    // Persist memory if AI wants to add one
    if (parsed.effect && typeof parsed.effect === "object") {
      const eff = parsed.effect as Record<string, unknown>;
      if (eff.addMemory && typeof eff.addMemory === "object") {
        const m = eff.addMemory as Record<string, string>;
        if (m.title && m.content) {
          try {
            await prisma.memoryItem.create({
              data: {
                id: m.id || crypto.randomUUID(),
                category: m.category || "note",
                title: m.title.slice(0, 52),
                content: m.content,
                importance: m.importance || "medium",
                source: "manual",
              },
            });
          } catch { /* ignore duplicate id errors */ }
        }
      }

      // If AI returned openDossier + no draft body but user asked for a draft → compose one
      if (typeof eff.openDossier === "string" && !parsed.draft) {
        const requestLower = text.toLowerCase();
        if (requestLower.includes("draft") || requestLower.includes("follow") || requestLower.includes("compose")) {
          const c = data.customers.find((x: { id: string }) => x.id === eff.openDossier);
          if (c) {
            const approval = composeFollowUp(data, c);
            await prisma.approvalItem.create({
              data: {
                id: approval.id,
                type: approval.type,
                recipient: approval.recipient,
                subject: approval.subject || null,
                body: approval.body,
                relatedType: approval.relatedType || null,
                relatedId: approval.relatedId || null,
                status: "pending",
              },
            });
            await prisma.auditLog.create({
              data: { actor: "bob-ai", action: "drafted", payload: JSON.stringify({ type: approval.type, recipient: approval.recipient }) },
            });
            parsed.text = `Draft ready for ${c.name}. It's in the outbox — nothing goes out without your approval.`;
            parsed.goto = "approvals";
          }
        }
      }
    }

    return NextResponse.json(parsed);
  } catch (e) {
    console.error("AI command error:", e);
    return NextResponse.json({
      text: "BOB hit a snag processing that. Try again, or rephrase — something like \"show overdue invoices\" or \"add a customer\".",
    });
  }
}
