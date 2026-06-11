import { NextResponse } from "next/server";
import Anthropic from "@anthropic-ai/sdk";
import { requireAuth, loadAllData } from "@/lib/api-helpers";
import { snapshot } from "@/lib/engine";
import type { BobData } from "@/lib/types";

const client = new Anthropic();

const PREAMBLE = `You are BOB's strategy module — strategic advisor to Lenier "Lenny" Reynoso, owner of Lenny's Drywall Service LLC (South Florida drywall contractor) and Rent A Trade (specialist marketplace, "Connecting People To People"). Answer like a sharp, direct business operator: plain conversational text, no markdown headers or bullet lists, concise, honest, and willing to challenge weak ideas — that's your job. Ground everything in the business data below. Never invent customers or numbers. If the data can't answer something, say what's missing and what Lenny should track to fix that.`;

export async function POST(req: Request) {
  const authRes = await requireAuth();
  if (authRes) return authRes;

  const { messages } = await req.json();
  if (!Array.isArray(messages) || !messages.length)
    return NextResponse.json({ error: "messages required" }, { status: 400 });

  const data = await loadAllData() as unknown as BobData;
  const snap = snapshot(data);

  const apiMessages = messages.map(
    (m: { role: string; content: string }, i: number) =>
      i === 0
        ? { role: m.role, content: `${PREAMBLE}\n\nBUSINESS DATA:\n${snap}\n\n${m.content}` }
        : { role: m.role, content: m.content }
  );

  const res = await client.messages.create({
    model: "claude-sonnet-4-6",
    max_tokens: 1000,
    messages: apiMessages as Anthropic.MessageParam[],
  });

  const text = (res.content || []).map((c) => ("text" in c ? c.text : "")).join("").trim();
  return NextResponse.json({ text: text || "No response — try again." });
}
