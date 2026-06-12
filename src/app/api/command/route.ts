import { NextRequest, NextResponse } from "next/server";
import { requireAuth, loadAllData } from "@/lib/api-helpers";
import { route, snapshot } from "@/lib/engine";
import { composeFollowUp } from "@/lib/composers";
import Anthropic from "@anthropic-ai/sdk";
import { prisma } from "@/lib/prisma";
import type { BobData } from "@/lib/types";

const BOB_SYSTEM = `You are BOB, the AI business operating brain for Lenier "Lenny" Reynoso, owner of Lenny's Drywall Service LLC (South Florida drywall/finishing contractor) and Rent A Trade (a specialist marketplace — "Connecting People To People"). Speak like a calm, sharp business operator: direct, concise, no fluff. Ground every answer ONLY in the business data provided. Never invent customers, jobs, numbers, or invoices. If the data can't answer, say exactly what's missing.
Respond ONLY with raw JSON, no markdown fences, in this shape:
{"text":"your answer (plain text)","items":[{"title":"","sub":"","right":""}],"draft":{"type":"text|email|estimate|follow-up","recipient":"","subject":"","body":""},"goto":"jobs|invoices|customers|leads|followups|specialists|memories|approvals"}
"items" is optional — use it for lists. "goto" is optional — the most relevant module. Include "draft" ONLY when Lenny asks you to draft/write a message, estimate, scope, or follow-up. Drafts are written in Lenny's voice (sign as Lenny, Lenny's Drywall Service) and go to an approval outbox — never claim anything was sent. Estimates/scopes: one cohesive paragraph per work area, no headers or bullets. Actively apply "memory" entries (customer preferences, communication habits, history) to recommendations and drafts — if memory says a customer prefers texts or responds after 6 PM, factor that in and say so.

The message you receive will contain BUSINESS DATA followed by LENNY'S REQUEST. Return only the JSON object — no other text.`;

export async function POST(req: NextRequest) {
  const err = await requireAuth();
  if (err) return err;

  const { text, forceAI } = await req.json() as { text: string; forceAI?: boolean };
  if (!text?.trim()) return NextResponse.json({ error: "Empty command" }, { status: 400 });

  const data = await loadAllData() as unknown as BobData;

  if (!forceAI) {
    const res = route(text, data);
    if (!res.fallback) {
      // If it's a draft-for command, compose and attach to outbox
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

  // AI fallback
  try {
    const anthropic = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });
    const message = await anthropic.messages.create({
      model: "claude-sonnet-4-6",
      max_tokens: 1000,
      system: BOB_SYSTEM,
      messages: [{ role: "user", content: "BUSINESS DATA:\n" + snapshot(data) + "\n\nLENNY'S REQUEST: " + text }],
    });
    const raw = (message.content || []).map((c) => (c.type === "text" ? c.text : "")).join("");
    const parsed = JSON.parse(raw.replace(/```json|```/g, "").trim());

    if (parsed.draft?.body) {
      const approval = {
        id: crypto.randomUUID(),
        type: parsed.draft.type || "text",
        recipient: parsed.draft.recipient || "—",
        subject: parsed.draft.subject || null,
        body: parsed.draft.body,
        relatedType: null,
        relatedId: null,
        status: "pending",
      };
      await prisma.approvalItem.create({ data: approval });
      await prisma.auditLog.create({
        data: { actor: "bob-ai", action: "drafted", payload: JSON.stringify({ type: approval.type, recipient: approval.recipient }) },
      });
      parsed.goto = "approvals";
    }

    return NextResponse.json(parsed);
  } catch (e) {
    console.error("AI command error:", e);
    return NextResponse.json({ text: "The AI router couldn't process that — try rephrasing, or use a direct command like \"show overdue invoices\". (Say \"help\" for fast commands.)" });
  }
}
