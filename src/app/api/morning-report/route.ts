import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { requireAuth, loadAllData } from "@/lib/api-helpers";
import { authOptions } from "@/lib/auth";
import { snapshot } from "@/lib/engine";
import { fetchUpcomingEvents } from "@/lib/calendar";
import Anthropic from "@anthropic-ai/sdk";
import type { BobData } from "@/lib/types";
import type { Session } from "next-auth";

const SYSTEM = `You are BOB, the business operating brain for Lenier "Lenny" Reynoso (Lenny's Drywall Service LLC + Rent A Trade, South Florida). Write Lenny's executive morning report as plain conversational text — short paragraphs, no markdown headers, no bullets, direct operator voice. Cover in this order: cash position and the exact collection order with amounts and one-line reasoning per name; the estimate pipeline — which to chase first and what the ask is; job risks and blockers; if calendar events are present, highlight anything job-related or time-sensitive today; one Rent A Trade action. End with exactly three numbered moves to make first today. Ground EVERYTHING only in the data below — never invent names or numbers; if something is missing (like due dates), say so once, briefly.`;

export async function POST() {
  const err = await requireAuth();
  if (err) return err;

  const session = (await getServerSession(authOptions)) as Session & { accessToken?: string; error?: string };

  const [data, calendarEvents] = await Promise.all([
    loadAllData() as Promise<unknown>,
    session?.accessToken && !session.error
      ? fetchUpcomingEvents(session.accessToken, 10).catch(() => [])
      : Promise.resolve([]),
  ]);

  const calSection = calendarEvents.length
    ? "\n\nCALENDAR (upcoming):\n" + calendarEvents.map((e) => {
        const dt = e.allDay ? e.start : new Date(e.start).toLocaleString("en-US", { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
        return `- ${e.summary}${e.location ? ` @ ${e.location}` : ""} · ${dt}`;
      }).join("\n")
    : "";

  try {
    const anthropic = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });
    const message = await anthropic.messages.create({
      model: "claude-sonnet-4-6",
      max_tokens: 1000,
      system: SYSTEM,
      messages: [
        {
          role: "user",
          content: `BUSINESS DATA:\n${snapshot(data as BobData)}${calSection}`,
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
