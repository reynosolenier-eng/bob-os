import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { fetchUpcomingEvents } from "@/lib/calendar";
import type { Session } from "next-auth";

export async function GET() {
  const session = (await getServerSession(authOptions)) as Session & { accessToken?: string; error?: string };
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const accessToken = session.accessToken;
  if (!accessToken || session.error) {
    return NextResponse.json({
      error: "calendar_not_connected",
      message: "Sign out and sign back in to connect Calendar.",
    });
  }

  try {
    const events = await fetchUpcomingEvents(accessToken, 10);
    return NextResponse.json({ events });
  } catch (e) {
    const msg = String(e);
    if (msg.includes("calendar_unauthorized") || msg.includes("calendar_forbidden")) {
      return NextResponse.json({
        error: "calendar_not_connected",
        message: "Calendar permission not granted. Sign out and sign back in.",
      });
    }
    return NextResponse.json({ error: "calendar_error", message: "Could not reach Calendar." }, { status: 502 });
  }
}
