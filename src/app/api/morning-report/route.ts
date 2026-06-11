import { NextResponse } from "next/server";
import { requireAuth, loadAllData } from "@/lib/api-helpers";
import { snapshot } from "@/lib/engine";
import Anthropic from "@anthropic-ai/sdk";
import type { BobData } from "@/lib/types";

export async function POST() {
  const err = await requireAuth();
  if (err) return err;

  const data = await loadAllData() as unknown as BobData;

  try {
    const anthropic = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });
    const message = await anthropic.messages.create({
      model: "claude-sonnet-4-6",
      max_tokens: 1000,
      messages: [
        {
          role: "user",
          content: `You are BOB, the business operating brain for Lenier "Lenny" Reynoso (Lenny's Drywall Service LLC + Rent A Trade, South Florida). Write Lenny's executive morning report as plain conversational text — short paragraphs, no markdown headers, no bullets, direct operator voice. Cover in this order: cash position and the exact collection order with amounts and one-line reasoning per name; the estimate pipeline — which to chase first and what the ask is; job risks and blockers; one Rent A Trade action. End with exactly three numbered moves to make first today. Ground EVERYTHING only in the data below — never invent names or numbers; if something is missing (like due dates), say so once, briefly.\n\nBUSINESS DATA:\n${snapshot(data)}`,
        },
      ],
    });
    const text = (message.content || []).map((c) => (c.type === "text" ? c.text : "")).join("").trim();
    if (!text) throw new Error("empty");
    return NextResponse.json({ text });
  } catch (e) {
    console.error("Morning report error:", e);
    return NextResponse.json({ error: "Report engine hit an error — try again in a moment." }, { status: 500 });
  }
}
