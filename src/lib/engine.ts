// BOB business engine — ported from prototype, adapted for camelCase Prisma types.
// Pure functions; no DB or fetch calls here.

import type {
  BobData, BobCustomer, BobInvoice, BobJob, BobLead,
  BobFollowUp, BobMemory, BobMessage, CommandResult
} from "./types";

// ── helpers ──────────────────────────────────────────────────────────────────

export const todayStr = () => new Date().toISOString().slice(0, 10);
export const isPast = (d?: string | null) => !!d && d < todayStr();
export const inDays = (d: string | null | undefined, n: number) => {
  if (!d) return false;
  const t = new Date(todayStr());
  const x = new Date(d);
  const diff = (x.getTime() - t.getTime()) / 86400000;
  return diff >= 0 && diff <= n;
};
export const fmt$ = (n: number | null | undefined) =>
  "$" + (Number(n) || 0).toLocaleString(undefined, { maximumFractionDigits: 0 });
export const bal = (inv: BobInvoice) =>
  Math.max(0, (Number(inv.amount) || 0) - (Number(inv.amountPaid) || 0));
export const cName = (data: BobData, id?: string | null) =>
  (data.customers.find((c) => c.id === id) || {}).name || "Unassigned";
export const firstName = (n?: string | null) =>
  (n || "").trim().split(" ")[0] || "there";
export const digits = (s?: string | null) => String(s || "").replace(/\D/g, "");
export const normName = (s?: string | null) =>
  String(s || "").toLowerCase().replace(/[^a-z ]/g, "").replace(/\s+/g, " ").trim();
export const daysSince = (ds?: string | null) =>
  ds ? Math.floor((new Date(todayStr()).getTime() - new Date(ds).getTime()) / 86400000) : null;

export const invStatus = (inv: BobInvoice) => {
  if (bal(inv) <= 0 && Number(inv.amount) > 0) return "paid";
  if (isPast(inv.dueDate)) return "overdue";
  if (Number(inv.amountPaid) > 0) return "partial";
  return inv.status === "draft" ? "draft" : "open";
};

// ── briefing ─────────────────────────────────────────────────────────────────

export function buildBriefing(d: BobData) {
  const overdue = d.invoices.filter((i) => invStatus(i) === "overdue");
  const overdueTotal = overdue.reduce((s, i) => s + bal(i), 0);
  const dueSoon = d.invoices.filter((i) => bal(i) > 0 && inDays(i.dueDate, 7));
  const dueSoonTotal = dueSoon.reduce((s, i) => s + bal(i), 0);
  const active = d.jobs.filter((j) => j.status === "active");
  const atRisk = d.jobs.filter(
    (j) => j.status !== "done" && ((j.blockers || "").trim() || isPast(j.dueDate))
  );
  const fupsDue = d.followups.filter(
    (f) => f.status !== "done" && (!f.dueDate || f.dueDate <= todayStr())
  );
  const newLeads = d.leads.filter((l) => l.status === "new");
  const leadFups = d.leads.filter(
    (l) => !["won", "lost"].includes(l.status) && l.nextFollowUp && l.nextFollowUp <= todayStr()
  );
  const ratNeeds = d.specialists.filter(
    (s) => s.profileStatus === "incomplete" || !["onboarded", "featured"].includes(s.onboarding)
  );
  const drafts = d.approvals.filter((a) => a.status === "pending");
  const blockers = atRisk.filter((j) => (j.blockers || "").trim());

  const focus: string[] = [];
  if (overdue.length) {
    const biggest = [...overdue].sort((a, b) => bal(b) - bal(a))[0];
    focus.push(
      `Collect ${fmt$(overdueTotal)} overdue across ${overdue.length} invoice${overdue.length > 1 ? "s" : ""} — start with ${cName(d, biggest.customerId)} (${fmt$(bal(biggest))}).`
    );
  }
  if (blockers.length) focus.push(`Unblock "${blockers[0].title}" — ${blockers[0].blockers}.`);
  else if (atRisk.length) focus.push(`Check on "${atRisk[0].title}" — past its due date.`);
  if (fupsDue.length + leadFups.length)
    focus.push(
      `Clear ${fupsDue.length + leadFups.length} follow-up${fupsDue.length + leadFups.length > 1 ? "s" : ""} due today.`
    );
  if (newLeads.length)
    focus.push(
      `Work ${newLeads.length} new lead${newLeads.length > 1 ? "s" : ""} (${fmt$(newLeads.reduce((s, l) => s + (Number(l.estimatedValue) || 0), 0))} potential).`
    );
  if (ratNeeds.length)
    focus.push(
      `Rent A Trade: ${ratNeeds.length} specialist${ratNeeds.length > 1 ? "s" : ""} stuck in onboarding or with incomplete profiles.`
    );
  if (drafts.length)
    focus.push(`Review ${drafts.length} draft${drafts.length > 1 ? "s" : ""} waiting in the outbox.`);
  if (!focus.length)
    focus.push("Nothing is on fire. Good day to chase new work or feed BOB more data.");

  return {
    overdue, overdueTotal, dueSoon, dueSoonTotal, active, atRisk,
    fupsDue, newLeads, leadFups, ratNeeds, drafts, blockers,
    focus: focus.slice(0, 3),
  };
}

// ── business graph ────────────────────────────────────────────────────────────

export function relatedMemories(d: BobData, name?: string) {
  const n = (name || "").toLowerCase();
  if (!n) return [];
  const first = n.split(" ")[0];
  return d.memories.filter((m) => {
    const t = (m.title + " " + m.content).toLowerCase();
    return t.includes(n) || (first.length > 2 && t.includes(first));
  });
}

export function lastTouch(d: BobData, cid: string) {
  const dates: string[] = [];
  const push = (r: { updatedAt?: string; createdAt?: string }) => {
    if (r.updatedAt) dates.push(r.updatedAt);
    if (r.createdAt) dates.push(r.createdAt);
  };
  d.jobs.filter((j) => j.customerId === cid).forEach(push);
  d.invoices.filter((i) => i.customerId === cid).forEach(push);
  d.followups.filter((f) => f.customerId === cid).forEach(push);
  d.approvals.filter((a) => a.relatedId === cid).forEach(push);
  const c = d.customers.find((x) => x.id === cid);
  if (c) push(c);
  return dates.sort().pop() || null;
}

export function custRisk(d: BobData, c: BobCustomer) {
  const od = d.invoices.filter(
    (i) => i.customerId === c.id && invStatus(i) === "overdue"
  );
  const blocked = d.jobs.some(
    (j) => j.customerId === c.id && j.status !== "done" && (j.blockers || "").trim()
  );
  if (od.length)
    return { level: "high", why: fmt$(od.reduce((s, i) => s + bal(i), 0)) + " overdue" };
  if (blocked) return { level: "elevated", why: "blocked job" };
  return { level: "normal", why: "" };
}

export function buildTimeline(d: BobData, customerId?: string) {
  const ev: Array<{ date: string; label: string; who: string }> = [];
  const add = (date?: string | null, label?: string, who?: string) => {
    if (date) ev.push({ date, label: label || "", who: who || "" });
  };
  d.customers.forEach((c) => {
    if (customerId && c.id !== customerId) return;
    add(c.createdAt, "Customer added", c.name);
  });
  d.jobs.forEach((j) => {
    if (customerId && j.customerId !== customerId) return;
    const who = cName(d, j.customerId);
    add(j.createdAt, `Job created — ${j.title}`, who);
    if (j.startDate && j.startDate <= todayStr()) add(j.startDate, `Job started — ${j.title}`, who);
    if (j.status === "done") add(j.updatedAt || j.dueDate, `Job completed — ${j.title}`, who);
  });
  d.invoices.forEach((i) => {
    if (customerId && i.customerId !== customerId) return;
    const who = cName(d, i.customerId);
    add(i.createdAt, `Invoice #${i.invoiceNumber || "—"} created — ${fmt$(i.amount)}`, who);
    if (invStatus(i) === "overdue")
      add(i.dueDate, `Invoice #${i.invoiceNumber || "—"} went overdue — ${fmt$(bal(i))} open`, who);
    if (invStatus(i) === "paid")
      add(i.updatedAt || i.createdAt, `Invoice #${i.invoiceNumber || "—"} paid — ${fmt$(i.amount)}`, who);
    else if (Number(i.amountPaid) > 0)
      add(i.updatedAt || i.createdAt, `Partial payment on #${i.invoiceNumber || "—"} — ${fmt$(i.amountPaid)}`, who);
  });
  d.leads.forEach((l) => {
    if (customerId) return;
    add(l.createdAt, `Lead in — ${l.name} (${l.serviceNeeded || "—"})`, l.source || "");
  });
  d.followups.forEach((f) => {
    if (customerId && f.customerId !== customerId) return;
    add(f.createdAt, `Follow-up ${f.status === "done" ? "completed" : "created"} — ${(f.message || "").slice(0, 60)}`, cName(d, f.customerId));
  });
  d.approvals.forEach((a) => {
    if (customerId && a.relatedId !== customerId) return;
    add(a.createdAt, `Draft ${a.status} — ${a.subject || a.type}`, (a.recipient || "").split(" (")[0]);
  });
  d.memories.forEach((m) => {
    if (customerId) return;
    add(m.createdAt, `Memory added — ${m.title}`, m.category);
  });
  return ev.sort((a, b) => (a.date < b.date ? 1 : -1));
}

export function buildInsights(d: BobData) {
  const out: string[] = [];
  d.customers.forEach((c) => {
    const owed = d.invoices.filter((i) => i.customerId === c.id).reduce((s, i) => s + bal(i), 0);
    const hasF = d.followups.some((f) => f.customerId === c.id && f.status !== "done");
    if (owed > 0 && !hasF)
      out.push(`Follow-up gap: ${c.name} owes ${fmt$(owed)} with nothing scheduled to chase it.`);
    const t = daysSince(lastTouch(d, c.id));
    if (t !== null && t > 30)
      out.push(`${c.name} hasn't been touched in ${t} days.`);
  });
  d.jobs
    .filter((j) => j.status === "active" && !(j.nextAction || "").trim())
    .forEach((j) => out.push(`"${j.title}" is active with no next action defined.`));
  d.leads
    .filter((l) => ["new", "contacted"].includes(l.status) && !l.nextFollowUp)
    .forEach((l) => out.push(`Lead ${l.name} (${fmt$(l.estimatedValue)}) has no follow-up date — it will go cold.`));
  const ar = d.invoices.map((i) => ({ c: cName(d, i.customerId), v: bal(i) })).filter((x) => x.v > 0);
  const tot = ar.reduce((s, x) => s + x.v, 0);
  if (tot > 0) {
    const by: Record<string, number> = {};
    ar.forEach((x) => { by[x.c] = (by[x.c] || 0) + x.v; });
    const top = Object.entries(by).sort((a, b) => b[1] - a[1])[0];
    if (top && top[1] / tot > 0.5 && ar.length > 1)
      out.push(`Cash concentration: ${Math.round((top[1] / tot) * 100)}% of open receivables sit with ${top[0]}.`);
  }
  return out.slice(0, 6);
}

// ── data health ───────────────────────────────────────────────────────────────

export function buildHealth(d: BobData) {
  const issues: Array<{ label: string; goto: string }> = [];
  const noContact = d.customers.filter((c) => !(c.phone || c.email));
  if (noContact.length)
    issues.push({ label: `${noContact.length} customer${noContact.length > 1 ? "s" : ""} with no phone or email`, goto: "customers" });
  const uInv = d.invoices.filter((i) => !i.customerId);
  if (uInv.length)
    issues.push({ label: `${uInv.length} invoice${uInv.length > 1 ? "s" : ""} not linked to a customer`, goto: "invoices" });
  const uJob = d.jobs.filter((j) => !j.customerId);
  if (uJob.length)
    issues.push({ label: `${uJob.length} job${uJob.length > 1 ? "s" : ""} not linked to a customer`, goto: "jobs" });
  const uFup = d.followups.filter((f) => !f.customerId);
  if (uFup.length)
    issues.push({ label: `${uFup.length} follow-up${uFup.length > 1 ? "s" : ""} with no owner`, goto: "followups" });
  const seen: Record<string, string> = {};
  const dups = new Set<string>();
  d.customers.forEach((c) => {
    ([["n", normName(c.name)], ["p", digits(c.phone)], ["e", String(c.email || "").toLowerCase().trim()]] as [string, string][]).forEach(([pre, v]) => {
      if (!v || (pre === "p" && v.length < 7)) return;
      const k = pre + ":" + v;
      if (seen[k] && seen[k] !== c.id) dups.add(c.name);
      seen[k] = seen[k] || c.id;
    });
  });
  if (dups.size)
    issues.push({ label: `Possible duplicate customers: ${Array.from(dups).join(", ")}`, goto: "customers" });
  const noAmt = d.jobs.filter((j) => j.status !== "done" && !(Number(j.amount) > 0));
  if (noAmt.length)
    issues.push({ label: `${noAmt.length} open job${noAmt.length > 1 ? "s" : ""} with no dollar amount`, goto: "jobs" });
  const noDue = d.invoices.filter((i) => bal(i) > 0 && !i.dueDate);
  if (noDue.length)
    issues.push({ label: `${noDue.length} unpaid invoice${noDue.length > 1 ? "s" : ""} with no due date — can't flag overdue`, goto: "invoices" });
  return issues;
}

export function readiness(d: BobData) {
  const EMPTY_KEYS = ["customers", "jobs", "invoices", "leads", "followups", "memories", "approvals", "specialists"] as const;
  const rel = [...d.jobs, ...d.invoices, ...d.followups];
  const linked = rel.filter((r) => (r as { customerId?: string | null }).customerId).length;
  const linkedPct = rel.length ? linked / rel.length : 1;
  const contactPct = d.customers.length
    ? d.customers.filter((c) => c.phone || c.email).length / d.customers.length
    : 1;
  const issues = buildHealth(d).length;
  const total = EMPTY_KEYS.reduce((s, k) => s + (d[k] || []).length, 0);
  const imported = EMPTY_KEYS.reduce((s, k) => s + (d[k] || []).filter((r) => (r as { source?: string | null }).source === "imported").length, 0);
  const score = total === 0
    ? 0
    : Math.round(100 * (0.55 * linkedPct + 0.3 * contactPct + 0.15 * Math.max(0, 1 - issues / 8)));
  const label = total === 0
    ? "No data — demo stage"
    : score >= 85 ? "Ready for live operations"
    : score >= 60 ? "Nearly ready — close the gaps below"
    : score >= 30 ? "Partial — keep importing and linking"
    : "Early stage";
  return { score, label, total, imported, linked, missing: rel.length - linked };
}

// ── today's ops ──────────────────────────────────────────────────────────────

export function buildToday(d: BobData) {
  const today = todayStr();
  const activeJobs = d.jobs.filter((j) => j.status === "active");
  const startingToday = d.jobs.filter((j) => j.startDate === today && j.status === "scheduled");
  const fupsDueToday = d.followups.filter((f) => f.status !== "done" && (!f.dueDate || f.dueDate <= today));
  const leadsDueToday = d.leads.filter((l) => !["won", "lost"].includes(l.status) && l.nextFollowUp && l.nextFollowUp <= today);
  const invDueToday = d.invoices.filter((i) => i.dueDate === today && bal(i) > 0);
  const overdue = d.invoices.filter((i) => invStatus(i) === "overdue");
  const highFups = d.followups.filter((f) => f.status !== "done" && f.priority === "high");
  return { activeJobs, startingToday, fupsDueToday, leadsDueToday, invDueToday, overdue, highFups };
}

// ── revenue / MTD ─────────────────────────────────────────────────────────────

export function buildRevenue(d: BobData) {
  const now = new Date();
  const monthStart = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-01`;
  const paidThisMonth = d.invoices.filter((i) => invStatus(i) === "paid" && (i.updatedAt || i.createdAt) >= monthStart);
  const partialThisMonth = d.invoices.filter((i) => Number(i.amountPaid) > 0 && (i.updatedAt || i.createdAt) >= monthStart && invStatus(i) !== "paid");
  const collectedFull = paidThisMonth.reduce((s, i) => s + Number(i.amount), 0);
  const collectedPartial = partialThisMonth.reduce((s, i) => s + Number(i.amountPaid), 0);
  const collected = collectedFull + collectedPartial;
  const openAR = d.invoices.reduce((s, i) => s + bal(i), 0);
  const pipeline = d.leads.filter((l) => !["won", "lost"].includes(l.status)).reduce((s, l) => s + (Number(l.estimatedValue) || 0), 0);
  const scheduledValue = d.jobs.filter((j) => j.status === "scheduled").reduce((s, j) => s + (Number(j.amount) || 0), 0);
  const activeValue = d.jobs.filter((j) => j.status === "active").reduce((s, j) => s + (Number(j.amount) || 0), 0);
  return { collected, openAR, pipeline, scheduledValue, activeValue, monthStart };
}

// ── global search ─────────────────────────────────────────────────────────────

export function searchAll(d: BobData, q: string) {
  const s = q.toLowerCase().trim();
  if (!s || s.length < 2) return { customers: [], jobs: [], invoices: [], leads: [], memories: [] };
  const hit = (v: unknown) => String(v || "").toLowerCase().includes(s);
  return {
    customers: d.customers.filter((c) => hit(c.name) || hit(c.phone) || hit(c.email) || hit(c.address) || hit(c.notes)).slice(0, 5),
    jobs: d.jobs.filter((j) => hit(j.title) || hit(j.scope) || hit(j.nextAction) || hit(cName(d, j.customerId))).slice(0, 4),
    invoices: d.invoices.filter((i) => hit(i.invoiceNumber) || hit(cName(d, i.customerId)) || hit(i.notes)).slice(0, 4),
    leads: d.leads.filter((l) => hit(l.name) || hit(l.serviceNeeded) || hit(l.phone) || hit(l.email)).slice(0, 4),
    memories: d.memories.filter((m) => hit(m.title) || hit(m.content)).slice(0, 3),
  };
}

// ── snapshot for AI ───────────────────────────────────────────────────────────

export function snapshot(d: BobData) {
  const b = buildBriefing(d);
  return JSON.stringify({
    today: todayStr(),
    overdue_total: b.overdueTotal,
    expected_7_days: b.dueSoonTotal,
    customers: d.customers.map((c) => ({ name: c.name, phone: c.phone, email: c.email, address: c.address, notes: c.notes, tags: c.tags })),
    jobs: d.jobs.map((j) => ({ title: j.title, customer: cName(d, j.customerId), status: j.status, amount: j.amount, due: j.dueDate, payment: j.paymentStatus, next_action: j.nextAction, blockers: j.blockers, scope: j.scope })),
    invoices: d.invoices.map((i) => ({ num: i.invoiceNumber, customer: cName(d, i.customerId), amount: i.amount, paid: i.amountPaid, balance: bal(i), due: i.dueDate, status: invStatus(i) })),
    leads: d.leads.map((l) => ({ name: l.name, service: l.serviceNeeded, source: l.source, status: l.status, value: l.estimatedValue, next_follow_up: l.nextFollowUp })),
    followups: d.followups.filter((f) => f.status !== "done").map((f) => ({ customer: cName(d, f.customerId), due: f.dueDate, priority: f.priority, message: f.message })),
    rent_a_trade_specialists: d.specialists.map((s) => ({ name: s.name, trade: s.trade, profile: s.profileStatus, onboarding: s.onboarding, next_action: s.nextAction })),
    memory: d.memories.map((m) => ({ category: m.category, title: m.title, content: m.content })),
    drafts_pending_approval: d.approvals.filter((a) => a.status === "pending").length,
    recent_messages: (d.messages || []).slice(0, 30).map((m: BobMessage) => ({
      source: m.source,
      from: m.from,
      subject: m.subject,
      summary: m.summary || m.body?.slice(0, 120),
      category: m.category,
      customer: m.customerId ? cName(d, m.customerId) : null,
      received: m.receivedAt,
      is_read: m.isRead,
    })),
  });
}

// ── command router ────────────────────────────────────────────────────────────

export function matchCustomer(d: BobData, name?: string, email?: string, phone?: string) {
  const e = String(email || "").toLowerCase().trim();
  const p = digits(phone);
  const n = normName(name);
  return (
    d.customers.find(
      (c) =>
        (e && String(c.email || "").toLowerCase().trim() === e) ||
        (p && p.length >= 7 && digits(c.phone) === p) ||
        (n && normName(c.name) === n)
    ) || null
  );
}

function findCustomer(d: BobData, q: string) {
  const s = q.toLowerCase();
  return d.customers.find((c) => {
    const n = (c.name || "").toLowerCase();
    return n && (s.includes(n) || n.split(" ").some((w) => w.length > 2 && s.includes(w)));
  });
}

export function route(raw: string, d: BobData): CommandResult {
  const q = raw.toLowerCase().trim();
  const b = buildBriefing(d);

  if (/^(help|what can you do|commands)/.test(q))
    return {
      text: "Talk to me in plain English. Some examples:",
      items: [
        "what needs attention today", "show overdue invoices", "what's the cash situation",
        "show active jobs", "what is blocked", "draft a follow-up for [customer]",
        "what does [customer] owe me", "start a new customer", "add a job for [name]",
        "summarize [customer]", "show me [customer]", "search memory [topic]",
        "show rent a trade", "add customer / job / invoice / lead",
      ].map((t) => ({ title: t })),
    };

  const add = q.match(/^(add|create|new|start|begin)(?: a new| a| an| new)? (customer|job|invoice|lead|memory|specialist|follow.?up)/);
  if (add) {
    const map: Record<string, string> = { customer: "customers", job: "jobs", invoice: "invoices", lead: "leads", memory: "memories", specialist: "specialists" };
    const type = map[add[2]] || "followups";
    return { text: `Opening the ${add[2]} form.`, effect: { openForm: type } };
  }

  // "what do I owe X" / "what does X owe me" / "X owes me" / "balance for X"
  const owes =
    q.match(/what do i owe (.+?)(?:\?|$)/) ||
    q.match(/what does (.+?) owe(?:\s|$)/) ||
    q.match(/what (?:is the balance (?:for|on) )(.+?)(?:\?|$)/) ||
    q.match(/(.+?) owe(?:s)? me/) ||
    q.match(/(?:balance for|owed by) (.+?)(?:\?|$)/);
  if (owes) {
    const c = findCustomer(d, owes[1].trim());
    if (!c) return { text: `No customer matching "${owes[1].trim()}" in the system. Try "add customer" to create them.` };
    const invs = d.invoices.filter((i) => i.customerId === c.id);
    const owed = invs.reduce((s, i) => s + bal(i), 0);
    const overdue = invs.filter((i) => invStatus(i) === "overdue");
    if (invs.length === 0) return { text: `${c.name} has no invoices in the system — nothing on the books.`, goto: "invoices" };
    return {
      text: `${c.name} owes ${fmt$(owed)} across ${invs.length} invoice${invs.length !== 1 ? "s" : ""}${overdue.length ? ` — ${overdue.length} overdue` : ""}.`,
      items: invs.map((i) => ({ title: `#${i.invoiceNumber || "—"} · ${fmt$(i.amount)}`, sub: `due ${i.dueDate || "—"} · ${invStatus(i)}`, right: fmt$(bal(i)) + " open" })),
      goto: "invoices",
    };
  }

  if (/customers? with overdue/.test(q)) {
    const hits = d.customers
      .map((c) => ({ c, owed: d.invoices.filter((i) => i.customerId === c.id && invStatus(i) === "overdue").reduce((s, i) => s + bal(i), 0) }))
      .filter((x) => x.owed > 0);
    if (!hits.length) return { text: "No customers have overdue invoices. Books are clean." };
    return { text: `${hits.length} customer${hits.length > 1 ? "s" : ""} with overdue invoices:`, items: hits.map((x) => ({ title: x.c.name, sub: x.c.phone || "", right: fmt$(x.owed) + " overdue" })), goto: "invoices" };
  }

  if (/jobs? with(out| no) follow/.test(q)) {
    const hits = d.jobs.filter((j) => j.status !== "done" && !d.followups.some((f) => f.customerId === j.customerId && f.status !== "done"));
    if (!hits.length) return { text: "Every open job's customer has a follow-up scheduled. Tight ship." };
    return { text: `${hits.length} open job${hits.length > 1 ? "s" : ""} with no follow-up behind them:`, items: hits.map((j) => ({ title: j.title, sub: cName(d, j.customerId), right: fmt$(j.amount) })), goto: "jobs" };
  }

  if (/owes? money and|active jobs? and owe/.test(q)) {
    const hits = d.customers
      .map((c) => ({ c, owed: d.invoices.filter((i) => i.customerId === c.id).reduce((s, i) => s + bal(i), 0), active: d.jobs.filter((j) => j.customerId === c.id && j.status === "active") }))
      .filter((x) => x.owed > 0 && x.active.length);
    if (!hits.length) return { text: "Nobody with an active job owes money right now." };
    return { text: `${hits.length} customer${hits.length > 1 ? "s" : ""} owe money AND have active jobs — leverage while you're on site:`, items: hits.map((x) => ({ title: x.c.name, sub: x.active.map((j) => j.title).join(", "), right: fmt$(x.owed) })), goto: "customers" };
  }

  if (/leads? worth|highest.value leads?|best leads?/.test(q)) {
    const hits = d.leads.filter((l) => !["won", "lost"].includes(l.status)).sort((a, b) => (Number(b.estimatedValue) || 0) - (Number(a.estimatedValue) || 0));
    if (!hits.length) return { text: "No open leads in the pipeline. That's the real problem to fix." };
    return { text: `Open pipeline ranked by value (${fmt$(hits.reduce((s, l) => s + (Number(l.estimatedValue) || 0), 0))} total):`, items: hits.map((l) => ({ title: l.name, sub: [l.serviceNeeded, l.status].filter(Boolean).join(" · "), right: fmt$(l.estimatedValue) })), goto: "leads" };
  }

  const stale = q.match(/contacted in (\d+)|touched in (\d+)/);
  if (stale || /not (been )?contacted|gone quiet|stale customers?/.test(q)) {
    const days = Number(stale?.[1] || stale?.[2] || 30);
    const hits = d.customers.map((c) => ({ c, t: daysSince(lastTouch(d, c.id)) })).filter((x) => x.t !== null && x.t! > days).sort((a, b) => b.t! - a.t!);
    if (!hits.length) return { text: `Every customer has activity within the last ${days} days.` };
    return { text: `${hits.length} customer${hits.length > 1 ? "s" : ""} with no activity in ${days}+ days:`, items: hits.map((x) => ({ title: x.c.name, sub: x.c.phone || "", right: x.t + " days" })), goto: "customers" };
  }

  if (/invoices? at risk/.test(q)) {
    const hits = d.invoices.filter((i) => bal(i) > 0 && (invStatus(i) === "overdue" || (inDays(i.dueDate, 7) && d.invoices.some((o) => o.customerId === i.customerId && o.id !== i.id && invStatus(o) === "overdue"))));
    if (!hits.length) return { text: "No invoices flagged at risk." };
    return { text: `${hits.length} invoice${hits.length > 1 ? "s" : ""} at risk:`, items: hits.map((i) => ({ title: `#${i.invoiceNumber || "—"} · ${cName(d, i.customerId)}`, sub: invStatus(i) === "overdue" ? "already overdue" : "due soon + customer has overdue history", right: fmt$(bal(i)) })), goto: "invoices" };
  }

  if (/jobs? need.*(attention|first)/.test(q)) {
    const ranked = [...b.atRisk, ...b.active.filter((j) => !b.atRisk.includes(j))];
    if (!ranked.length) return { text: "No jobs need attention right now." };
    return { text: "Jobs ranked by urgency — blocked and past-due first:", items: ranked.map((j) => ({ title: j.title, sub: (j.blockers || "").trim() || (isPast(j.dueDate) ? "past due date" : j.nextAction || ""), right: cName(d, j.customerId) })), goto: "jobs" };
  }

  if (/attention|focus|priorit|what should i do|morning|briefing/.test(q))
    return {
      text: `Here's the read, Lenny: ${fmt$(b.overdueTotal)} overdue, ${b.active.length} active job${b.active.length !== 1 ? "s" : ""}, ${b.fupsDue.length + b.leadFups.length} follow-up${b.fupsDue.length + b.leadFups.length !== 1 ? "s" : ""} due, ${b.drafts.length} draft${b.drafts.length !== 1 ? "s" : ""} waiting approval.`,
      items: b.focus.map((t, i) => ({ title: `${i + 1}. ${t}` })),
      goto: "briefing",
    };

  if (/overdue|owes? (me )?money|collect/.test(q)) {
    if (!b.overdue.length) return { text: "Nobody owes you overdue money right now. Clean books." };
    return {
      text: `${b.overdue.length} overdue invoice${b.overdue.length > 1 ? "s" : ""} totaling ${fmt$(b.overdueTotal)}:`,
      items: b.overdue.map((i) => ({ title: cName(d, i.customerId), sub: `#${i.invoiceNumber || "—"} · due ${i.dueDate || "—"}`, right: fmt$(bal(i)) })),
      goto: "invoices",
    };
  }

  if (/cash|expected|incoming/.test(q))
    return {
      text: `Cash picture: ${fmt$(b.overdueTotal)} overdue (collection risk), ${fmt$(b.dueSoonTotal)} expected within 7 days across ${b.dueSoon.length} invoice${b.dueSoon.length !== 1 ? "s" : ""}.`,
      items: [...b.overdue, ...b.dueSoon].slice(0, 8).map((i) => ({ title: cName(d, i.customerId), sub: invStatus(i) === "overdue" ? "OVERDUE" : `due ${i.dueDate}`, right: fmt$(bal(i)) })),
      goto: "invoices",
    };

  if (/blocked|blocker|stuck/.test(q)) {
    if (!b.blockers.length && !b.atRisk.length) return { text: "Nothing is blocked. Engine's running clean." };
    return {
      text: `${b.atRisk.length} job${b.atRisk.length > 1 ? "s" : ""} need attention:`,
      items: b.atRisk.map((j) => ({ title: j.title, sub: (j.blockers || "").trim() || "past due date", right: cName(d, j.customerId) })),
      goto: "jobs",
    };
  }

  const draft = q.match(/draft (a |an )?(follow.?up|message|text|email|reminder)( for| to)? (.+)/);
  if (draft) {
    const c = findCustomer(d, draft[4]);
    if (!c) return { text: `I don't have a customer matching "${draft[4]}". Add them first, then I'll draft it.` };
    return { text: `Draft ready for ${c.name}. It's sitting in the outbox — nothing goes out without your approval.`, effect: { openDossier: c.id } };
  }

  const summ = q.match(/summar\w+ (.+)/);
  if (summ) {
    const c = findCustomer(d, summ[1]);
    if (!c) return { text: `No customer matching "${summ[1]}" in the system.` };
    const jobs = d.jobs.filter((j) => j.customerId === c.id);
    const invs = d.invoices.filter((i) => i.customerId === c.id);
    const owed = invs.reduce((s, i) => s + bal(i), 0);
    return {
      text: `${c.name} — ${c.phone || "no phone"} · ${c.address || "no address"}. ${jobs.length} job${jobs.length !== 1 ? "s" : ""}, ${invs.length} invoice${invs.length !== 1 ? "s" : ""}, ${fmt$(owed)} outstanding.${c.notes ? " Notes: " + c.notes : ""}`,
      items: jobs.map((j) => ({ title: j.title, sub: j.status + (j.nextAction ? " · next: " + j.nextAction : ""), right: fmt$(j.amount) })),
      goto: "customers",
    };
  }

  const remAdd = q.match(/^remember (?:that )?(.{3,})/);
  if (remAdd)
    return {
      text: `Stored in memory: "${remAdd[1]}"`,
      effect: { addMemory: { id: crypto.randomUUID(), category: "note", title: remAdd[1].slice(0, 52), content: remAdd[1], importance: "medium", source: "manual", createdAt: todayStr(), updatedAt: todayStr() } },
      goto: "memories",
    };

  const mem = q.match(/(?:search memory|what do you know about) (.+)/);
  if (mem) {
    const s = mem[1].toLowerCase();
    const hits = d.memories.filter((m) => (m.title + " " + m.content + " " + m.category).toLowerCase().includes(s));
    if (!hits.length) return { text: `Nothing in memory about "${mem[1]}" yet. Say "add memory" to store it.` };
    return { text: `${hits.length} memory item${hits.length > 1 ? "s" : ""} on "${mem[1]}":`, items: hits.map((m) => ({ title: m.title, sub: m.content })), goto: "memories" };
  }

  if (/rent a trade|specialist|onboard/.test(q)) {
    if (!d.specialists.length) return { text: 'No specialists tracked yet. Say "add specialist" to start the Rent A Trade pipeline.', goto: "specialists" };
    return {
      text: `Rent A Trade: ${d.specialists.length} specialists tracked, ${b.ratNeeds.length} need action.`,
      items: b.ratNeeds.map((s) => ({ title: s.name, sub: `${s.trade || "—"} · ${s.onboarding}${s.profileStatus === "incomplete" ? " · profile incomplete" : ""}`, right: s.nextAction || "" })),
      goto: "specialists",
    };
  }

  if (/active job|jobs?$|show jobs/.test(q)) {
    if (!b.active.length) return { text: "No active jobs right now.", goto: "jobs" };
    return { text: `${b.active.length} active job${b.active.length > 1 ? "s" : ""}:`, items: b.active.map((j) => ({ title: j.title, sub: cName(d, j.customerId) + (j.nextAction ? " · next: " + j.nextAction : ""), right: fmt$(j.amount) })), goto: "jobs" };
  }

  if (/follow.?up|leads?/.test(q)) {
    const due = [...b.fupsDue.map((f) => ({ title: cName(d, f.customerId), sub: f.message, right: f.priority })), ...b.leadFups.map((l) => ({ title: l.name, sub: l.serviceNeeded || "lead follow-up", right: fmt$(l.estimatedValue) }))];
    if (!due.length && !b.newLeads.length) return { text: "No follow-ups due and no new leads. Pipeline could use feeding." };
    return { text: `${due.length} follow-up${due.length !== 1 ? "s" : ""} due, ${b.newLeads.length} new lead${b.newLeads.length !== 1 ? "s" : ""}.`, items: [...due, ...b.newLeads.map((l) => ({ title: l.name + " (new)", sub: l.serviceNeeded || "", right: fmt$(l.estimatedValue) }))], goto: "leads" };
  }

  if (/^(today|what.s (on |happening )?today|today.s schedule|ops today)/.test(q)) {
    const t = buildToday(d);
    const items: Array<{ title: string; sub?: string; right?: string }> = [];
    t.startingToday.forEach((j) => items.push({ title: `▸ ${j.title}`, sub: "starting today · " + cName(d, j.customerId), right: fmt$(j.amount) }));
    t.activeJobs.slice(0, 3).forEach((j) => items.push({ title: j.title, sub: `active · ${j.nextAction || "no next action"}`, right: cName(d, j.customerId) }));
    t.fupsDueToday.slice(0, 3).forEach((f) => items.push({ title: cName(d, f.customerId), sub: f.message.slice(0, 60), right: f.priority + " fup" }));
    t.leadsDueToday.slice(0, 2).forEach((l) => items.push({ title: l.name, sub: l.serviceNeeded || "lead", right: fmt$(l.estimatedValue) + " pipeline" }));
    t.invDueToday.forEach((i) => items.push({ title: cName(d, i.customerId), sub: `INV #${i.invoiceNumber || "—"} due TODAY`, right: fmt$(bal(i)) }));
    if (!items.length) return { text: "Nothing is formally scheduled for today. Good time to get ahead on follow-ups or pipeline.", goto: "briefing" };
    const total = t.startingToday.length + t.activeJobs.length + t.fupsDueToday.length + t.leadsDueToday.length + t.invDueToday.length;
    return { text: `Today: ${t.activeJobs.length} active job${t.activeJobs.length !== 1 ? "s" : ""}, ${t.fupsDueToday.length + t.leadsDueToday.length} follow-up${t.fupsDueToday.length + t.leadsDueToday.length !== 1 ? "s" : ""} due, ${t.invDueToday.length} invoice${t.invDueToday.length !== 1 ? "s" : ""} due — ${total} items.`, items, goto: "briefing" };
  }

  if (/revenue|collected|how much (have i |did i )?(make|collect|earn|get paid)|mtd|month.to.date|month(ly)? (total|earnings|income)/.test(q)) {
    const r = buildRevenue(d);
    return {
      text: `Revenue picture: ${fmt$(r.collected)} collected this month, ${fmt$(r.openAR)} open AR, ${fmt$(r.pipeline)} in pipeline.`,
      items: [
        { title: "Collected this month", right: fmt$(r.collected) },
        { title: "Open AR (uncollected)", right: fmt$(r.openAR) },
        { title: "Active jobs value", right: fmt$(r.activeValue) },
        { title: "Scheduled jobs value", right: fmt$(r.scheduledValue) },
        { title: "Pipeline (leads)", right: fmt$(r.pipeline) },
      ],
      goto: "invoices",
    };
  }

  if (/high.?priority|urgent|most (important|critical|pressing)/.test(q)) {
    const t = buildToday(d);
    const items: Array<{ title: string; sub?: string; right?: string }> = [];
    t.overdue.slice(0, 3).forEach((i) => items.push({ title: `OVERDUE — ${cName(d, i.customerId)}`, sub: `#${i.invoiceNumber || "—"} due ${i.dueDate}`, right: fmt$(bal(i)) }));
    b.blockers.slice(0, 2).forEach((j) => items.push({ title: `BLOCKED — ${j.title}`, sub: j.blockers || "", right: cName(d, j.customerId) }));
    t.highFups.slice(0, 3).forEach((f) => items.push({ title: cName(d, f.customerId), sub: f.message.slice(0, 60), right: "HIGH fup" }));
    t.leadsDueToday.slice(0, 2).forEach((l) => items.push({ title: l.name, sub: l.serviceNeeded || "", right: fmt$(l.estimatedValue) }));
    if (!items.length) return { text: "Nothing high-priority right now. Inbox is clean — go build pipeline.", goto: "briefing" };
    return { text: `${items.length} high-priority item${items.length !== 1 ? "s" : ""} — overdue cash, blockers, and urgent follow-ups:`, items, goto: "briefing" };
  }

  if (/who (to |should i )?call|need.* call|calls? (today|now)|who.s (waiting|expecting)/.test(q)) {
    const callList = d.customers.map((c) => {
      const owed = d.invoices.filter((i) => i.customerId === c.id && bal(i) > 0).reduce((s, i) => s + bal(i), 0);
      const hasFup = d.followups.some((f) => f.customerId === c.id && f.status !== "done" && (!f.dueDate || f.dueDate <= todayStr()));
      const hasLead = d.leads.some((l) => l.status !== "won" && l.status !== "lost" && l.nextFollowUp && l.nextFollowUp <= todayStr() && (l.phone === c.phone || l.email === c.email || normName(l.name) === normName(c.name)));
      const score = (owed > 0 ? 3 : 0) + (hasFup ? 2 : 0) + (hasLead ? 1 : 0);
      return { c, owed, hasFup, hasLead, score };
    }).filter((x) => x.score > 0).sort((a, b) => b.score - a.score);
    if (!callList.length) return { text: "No urgent calls right now. Everybody is up to date.", goto: "customers" };
    return {
      text: `${callList.length} customer${callList.length !== 1 ? "s" : ""} need a call — ranked by urgency:`,
      items: callList.slice(0, 8).map((x) => ({ title: x.c.name, sub: x.c.phone || "no phone" + (x.hasFup ? " · follow-up due" : "") + (x.hasLead ? " · lead pending" : ""), right: x.owed > 0 ? fmt$(x.owed) + " owed" : "" })),
      goto: "customers",
    };
  }

  if (/no (next )?action|missing (next )?action|jobs? without (next )?action/.test(q)) {
    const hits = d.jobs.filter((j) => j.status !== "done" && !(j.nextAction || "").trim());
    if (!hits.length) return { text: "Every open job has a next action. Solid." };
    return { text: `${hits.length} open job${hits.length !== 1 ? "s" : ""} with no next action — they'll stall:`, items: hits.map((j) => ({ title: j.title, sub: cName(d, j.customerId) + " · " + j.status, right: fmt$(j.amount) })), goto: "jobs" };
  }

  if (/this week|week.s (schedule|jobs|work)|what.s (this )?week/.test(q)) {
    const weekEnd = new Date(todayStr()); weekEnd.setDate(weekEnd.getDate() + 7);
    const we = weekEnd.toISOString().slice(0, 10);
    const jobs = d.jobs.filter((j) => j.status !== "done" && j.dueDate && j.dueDate <= we);
    const invs = d.invoices.filter((i) => bal(i) > 0 && i.dueDate && i.dueDate <= we);
    const fups = d.followups.filter((f) => f.status !== "done" && f.dueDate && f.dueDate <= we);
    if (!jobs.length && !invs.length && !fups.length) return { text: "Nothing on the calendar for this week. Time to build pipeline." };
    const items: Array<{ title: string; sub?: string; right?: string }> = [
      ...jobs.map((j) => ({ title: j.title, sub: "job due " + j.dueDate, right: cName(d, j.customerId) })),
      ...invs.map((i) => ({ title: `INV #${i.invoiceNumber || "—"}`, sub: "due " + i.dueDate, right: fmt$(bal(i)) })),
      ...fups.slice(0, 4).map((f) => ({ title: cName(d, f.customerId), sub: f.message.slice(0, 50), right: "fup " + (f.dueDate || "—") })),
    ];
    return { text: `This week: ${jobs.length} job${jobs.length !== 1 ? "s" : ""} due, ${invs.length} invoice${invs.length !== 1 ? "s" : ""} due, ${fups.length} follow-up${fups.length !== 1 ? "s" : ""} due.`, items: items.slice(0, 10), goto: "briefing" };
  }

  if (/pipeline( total| value)?|total pipeline|how much.*(pipeline|in leads)/.test(q)) {
    const open = d.leads.filter((l) => !["won", "lost"].includes(l.status));
    if (!open.length) return { text: "No open leads in the pipeline. That gap costs you — go find new work.", goto: "leads" };
    const total = open.reduce((s, l) => s + (Number(l.estimatedValue) || 0), 0);
    const byStage: Record<string, number> = {};
    open.forEach((l) => { byStage[l.status] = (byStage[l.status] || 0) + 1; });
    return {
      text: `Pipeline: ${fmt$(total)} across ${open.length} open lead${open.length !== 1 ? "s" : ""}. ${Object.entries(byStage).map(([k, v]) => `${v} ${k}`).join(", ")}.`,
      items: open.sort((a, b) => (Number(b.estimatedValue) || 0) - (Number(a.estimatedValue) || 0)).slice(0, 8).map((l) => ({ title: l.name, sub: [l.serviceNeeded, l.status].filter(Boolean).join(" · "), right: fmt$(l.estimatedValue) })),
      goto: "leads",
    };
  }

  if (/messages?|texts?|sms|inbox messages?/.test(q)) {
    const msgs = d.messages || [];
    if (!msgs.length) return { text: "No messages synced yet. SMS will appear here when Twilio is connected; emails appear after an inbox scan.", goto: "messages" };
    const unread = msgs.filter((m: BobMessage) => !m.isRead);
    const sms = msgs.filter((m: BobMessage) => m.source === "sms");
    const email = msgs.filter((m: BobMessage) => m.source === "email");
    return {
      text: `${msgs.length} messages (${unread.length} unread) — ${sms.length} SMS, ${email.length} email.`,
      items: msgs.slice(0, 8).map((m: BobMessage) => ({
        title: m.subject || m.from || "Message",
        sub: (m.summary || m.body || "").slice(0, 80),
        right: m.source.toUpperCase() + (m.isRead ? "" : " •"),
      })),
      goto: "messages",
    };
  }

  if (/unread/.test(q)) {
    const unread = (d.messages || []).filter((m: BobMessage) => !m.isRead);
    if (!unread.length) return { text: "No unread messages. All caught up.", goto: "messages" };
    return {
      text: `${unread.length} unread message${unread.length !== 1 ? "s" : ""}:`,
      items: unread.slice(0, 8).map((m: BobMessage) => ({ title: m.subject || m.from, sub: (m.summary || m.body || "").slice(0, 80), right: m.source.toUpperCase() })),
      goto: "messages",
    };
  }

  const hit = findCustomer(d, q);
  if (hit && q.replace(/[^a-z ]/g, "").trim().split(/\s+/).length <= 4)
    return { text: `Pulling up everything on ${hit.name}.`, effect: { openDossier: hit.id } };

  return { fallback: true };
}
