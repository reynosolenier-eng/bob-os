export interface CalendarEvent {
  id: string;
  summary: string;
  description: string | null;
  location: string | null;
  start: string;
  end: string;
  allDay: boolean;
}

interface GCalItem {
  id: string;
  summary?: string;
  description?: string;
  location?: string;
  start?: { dateTime?: string; date?: string };
  end?: { dateTime?: string; date?: string };
}

export async function fetchUpcomingEvents(accessToken: string, maxResults = 10): Promise<CalendarEvent[]> {
  const timeMin = new Date().toISOString();
  const url = new URL("https://www.googleapis.com/calendar/v3/calendars/primary/events");
  url.searchParams.set("timeMin", timeMin);
  url.searchParams.set("maxResults", String(maxResults));
  url.searchParams.set("orderBy", "startTime");
  url.searchParams.set("singleEvents", "true");

  const res = await fetch(url.toString(), {
    headers: { Authorization: `Bearer ${accessToken}` },
  });

  if (res.status === 401) throw new Error("calendar_unauthorized");
  if (res.status === 403) throw new Error("calendar_forbidden");
  if (!res.ok) throw new Error(`calendar_error_${res.status}`);

  const data = await res.json() as { items?: GCalItem[] };
  return (data.items || []).map((item) => ({
    id: item.id,
    summary: item.summary || "(No title)",
    description: item.description || null,
    location: item.location || null,
    start: item.start?.dateTime || item.start?.date || "",
    end: item.end?.dateTime || item.end?.date || "",
    allDay: !item.start?.dateTime,
  }));
}
