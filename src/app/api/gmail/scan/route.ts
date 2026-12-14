import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { fetchRecentMessages } from "@/lib/gmail";
import { loadAllData } from "@/lib/api-helpers";
import { prisma } from "@/lib/prisma";
import Anthropic from "@anthropic-ai/sdk";
import type { BobData, InboxSignal } from "@/lib/types";
import type { Session } from "next-auth";

const SYSTEM = `You are BOB, business operating brain for Lenny Reynoso (Lenny's Drywall Service LLC + Rent A Trade, South Florida).

Classify inbox email threads for Lenny. Return ONLY a valid JSON array — no markdown, no explanation.

Each element:
{
  "messageId": "<id from input>",
  "category": "lead|cash_signal|customer_thread|ignore",
  "summary": "<one sentence: what this email is about and why it matters to the business>",
  "suggestedAction": "<one sentence: what Lenny should do — or null if ignore>",
  "matchedCustomer": "<exact customer name if you recognize them, else null>",
  "matchedCustomerId": "<customer id if matched, else null>",
  "draftSubject": "<reply subject if a reply is warranted, else null>",
  "draftBody": "<reply in Lenny's direct trade-contractor voice, ≤80 words, signed 'Lenny, Lenny's Drywall Service LLC — (954) 305-0000', else null>"
}

Category rules:
- lead: someone asking about services, pricing, requesting estimate, bid invite, referral
- cash_signal: payment received/confirmed, invoice question, payment dispute, financial matter
- customer_thread: known customer checking in, job scheduling, job update, question about active work
- ignore: automated, promotional, newsletters, spam, unrelated

Draft rules:
- Only write draftBody for lead, cash_signal, or customer_thread that clearly warrant a reply from Lenny
- Never invent numbers, prices, or job details not stated in the email
- Lenny's voice: direct, warm, professional contractor. "Hey [first name]" or "Hi [name]". No corporate speak.
- Rename the ignore category to null for draftSubject and draftBody`;

export async function POST() {
  const session = (await getServerSession(authOptions)) as Session & { accessToken?: string; error?: string };
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const accessToken = session.accessToken;
  if (!accessToken || session.error) {
    return NextResponse.json({
      error: "gmail_not_connected",
      message: "Sign out and sign back in to connect Gmail — BOB needs a fresh token with inbox read permission.",
    });
  }

  // Fetch inbox messages (read-only)
  let messages;
  try {
    messages = await fetchRecentMessages(accessToken, 35);
  } catch (e) {
    const msg = String(e);
    if (msg.includes("gmail_unauthorized") || msg.includes("gmail_forbidden")) {
      return NextResponse.json({
        error: "gmail_not_connected",
        message: "Gmail permission not granted. Sign out and sign back in, then approve the inbox read permission.",
      });
    }
    return NextResponse.json({ error: "gmail_error", message: "Could not reach Gmail. Try again." }, { status: 502 });
  }

  if (!messages.length) {
    return NextResponse.json({ signals: [], message: "Inbox is empty or all recent messages are filtered." });
  }

  const data = (await loadAllData()) as unknown as BobData;
  const customerList = data.customers.map((c) => `${c.name} (id:${c.id})`).join(", ");

  const threadsInput = messages.slice(0, 25).map((m) => ({
    messageId: m.id,
    from: m.from,
    subject: m.subject,
    snippet: m.snippet,
    date: m.date,
    isUnread: m.isUnread,
  }));

  let signals: InboxSignal[] = [];
  try {
    const anthropic = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });
    const result = await anthropic.messages.create({
      model: "claude-sonnet-4-6",
      max_tokens: 2500,
      system: SYSTEM,
      messages: [
        {
          role: "user",
          content: `KNOWN CUSTOMERS: ${customerList}\n\nTHREADS:\n${JSON.stringify(threadsInput, null, 2)}`,
        },
      ],
    });
    const raw = (result.content || []).map((c) => (c.type === "text" ? c.text : "")).join("").trim();
    const parsed = JSON.parse(raw.replace(/```json|```/g, "").trim()) as InboxSignal[];
    signals = parsed.filter((s) => s.category !== "ignore");
  } catch (e) {
    console.error("Gmail scan classify error:", e);
    signals = messages.slice(0, 25).map((m) => ({
      messageId: m.id,
      threadId: m.threadId,
      from: m.from,
      subject: m.subject,
      snippet: m.snippet,
      date: m.date,
      category: "customer_thread" as const,
      summary: m.snippet,
      suggestedAction: "Review this email.",
      matchedCustomer: null,
      matchedCustomerId: null,
      draftSubject: null,
      draftBody: null,
    }));
  }

  // Enrich signals with thread/date from the fetched messages
  const msgMap = new Map(messages.map((m) => [m.id, m]));
  signals = signals.map((s) => {
    const m = msgMap.get(s.messageId);
    return { ...s, threadId: m?.threadId || "", from: m?.from || s.from || "", subject: m?.subject || s.subject || "", snippet: m?.snippet || s.snippet || "", date: m?.date || s.date || "" };
  });

  // Persist signals to the messages table (upsert on externalId = messageId)
  for (const s of signals) {
    if (!s.messageId) continue;
    const m = msgMap.get(s.messageId);
    await prisma.message.upsert({
      where: { externalId: s.messageId },
      update: {
        category: s.category,
        summary: s.summary,
        customerId: s.matchedCustomerId || null,
      },
      create: {
        source: "email",
        direction: "inbound",
        from: s.from || "",
        body: s.snippet || "",
        subject: s.subject || null,
        category: s.category,
        summary: s.summary,
        customerId: s.matchedCustomerId || null,
        externalId: s.messageId,
        threadId: s.threadId || null,
        isRead: !(m?.isUnread ?? true),
        receivedAt: s.date ? new Date(s.date) : new Date(),
      },
    });
  }

  // Log the scan to audit_log
  await prisma.auditLog.create({
    data: {
      actor: "lenny",
      action: "inbox_scan",
      payload: JSON.stringify({ messages: messages.length, signals: signals.length, persisted: signals.length, categories: signals.reduce((a: Record<string, number>, s) => { a[s.category] = (a[s.category] || 0) + 1; return a; }, {}) }),
    },
  });

  return NextResponse.json({ signals, scanned: messages.length });
}
