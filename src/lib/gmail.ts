// Gmail read-only API helpers for P1 inbox layer.
// BOB never writes, sends, labels, archives, or deletes. Read only.

const BASE = "https://gmail.googleapis.com/gmail/v1";

async function gGet(path: string, token: string) {
  const res = await fetch(`${BASE}${path}`, {
    headers: { Authorization: `Bearer ${token}` },
    next: { revalidate: 0 },
  });
  if (res.status === 401) throw new Error("gmail_unauthorized");
  if (res.status === 403) throw new Error("gmail_forbidden");
  if (!res.ok) throw new Error(`gmail_${res.status}`);
  return res.json();
}

export interface GmailMessage {
  id: string;
  threadId: string;
  from: string;
  subject: string;
  snippet: string;
  date: string;
  labelIds: string[];
  isUnread: boolean;
}

const IGNORE_LABELS = new Set(["CATEGORY_PROMOTIONS", "CATEGORY_SOCIAL", "CATEGORY_UPDATES", "SPAM"]);

export async function fetchRecentMessages(token: string, maxResults = 35): Promise<GmailMessage[]> {
  // Fetch message IDs from inbox, skip promotions/social
  const list = await gGet(
    `/users/me/messages?maxResults=${maxResults}&q=in:inbox -category:promotions -category:social`,
    token
  ) as { messages?: { id: string }[] };
  if (!list.messages?.length) return [];

  const msgs = await Promise.all(
    list.messages.map(async (m) => {
      try {
        const msg = await gGet(
          `/users/me/messages/${m.id}?format=metadata&metadataHeaders=From&metadataHeaders=Subject&metadataHeaders=Date`,
          token
        ) as {
          id: string; threadId: string; snippet: string;
          labelIds: string[];
          payload: { headers: Array<{ name: string; value: string }> };
        };
        const labels = msg.labelIds || [];
        if (labels.some((l) => IGNORE_LABELS.has(l))) return null;
        const h = (n: string) => msg.payload?.headers?.find((x) => x.name === n)?.value || "";
        return {
          id: msg.id,
          threadId: msg.threadId,
          from: h("From"),
          subject: h("Subject"),
          snippet: msg.snippet || "",
          date: h("Date"),
          labelIds: labels,
          isUnread: labels.includes("UNREAD"),
        } as GmailMessage;
      } catch {
        return null;
      }
    })
  );
  return msgs.filter((m): m is GmailMessage => m !== null);
}
