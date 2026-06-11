import React, { useState, useEffect, useMemo, useRef } from "react";
import {
  LayoutDashboard, TerminalSquare, Users, Hammer, FileText, Target,
  BellRing, Brain, Send, Building2, Plus, Check, X, Trash2, Pencil,
  AlertTriangle, Copy, Sparkles, Database, ChevronRight, Compass, Upload, Link2, Mic
} from "lucide-react";
import Papa from "papaparse";

/* ============================================================
   BOB — Business Operating Brain
   Owner: Lenier "Lenny" Reynoso
   Companies: Lenny's Drywall Service LLC · Rent A Trade
   Engine-first MVP: real data models, command router,
   daily briefing, approval outbox, persistent storage.
   No fake integrations. Manual + sample data only (for now).
   ============================================================ */

const KEY = "bob:data:v1";
const EMPTY = {
  customers: [], jobs: [], invoices: [], leads: [],
  followups: [], memories: [], approvals: [], specialists: []
};

const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
const todayStr = () => new Date().toISOString().slice(0, 10);
const isPast = (d) => !!d && d < todayStr();
const inDays = (d, n) => {
  if (!d) return false;
  const t = new Date(todayStr());
  const x = new Date(d);
  const diff = (x - t) / 86400000;
  return diff >= 0 && diff <= n;
};
const fmt$ = (n) => "$" + (Number(n) || 0).toLocaleString(undefined, { maximumFractionDigits: 0 });
const bal = (inv) => Math.max(0, (Number(inv.amount) || 0) - (Number(inv.amount_paid) || 0));
const cName = (data, id) => (data.customers.find((c) => c.id === id) || {}).name || "Unassigned";
const firstName = (n) => (n || "").trim().split(" ")[0] || "there";

async function loadData() {
  try {
    const r = await window.storage.get(KEY);
    return r && r.value ? { ...EMPTY, ...JSON.parse(r.value) } : { ...EMPTY };
  } catch (e) {
    return { ...EMPTY };
  }
}
async function persist(d) {
  try { await window.storage.set(KEY, JSON.stringify(d)); } catch (e) { console.error("save failed", e); }
}

/* ---------------- field configs (the data models) ---------------- */
const FIELDS = {
  customers: [
    { n: "name", l: "Name", req: 1 }, { n: "phone", l: "Phone" },
    { n: "email", l: "Email" }, { n: "address", l: "Address" },
    { n: "tags", l: "Tags" }, { n: "notes", l: "Notes", t: "textarea" }
  ],
  jobs: [
    { n: "customer_id", l: "Customer", t: "ref", ref: "customers" },
    { n: "title", l: "Job title", req: 1 }, { n: "address", l: "Job address" },
    { n: "scope", l: "Scope", t: "textarea" },
    { n: "status", l: "Status", t: "select", o: ["scheduled", "active", "on hold", "done"] },
    { n: "start_date", l: "Start date", t: "date" }, { n: "due_date", l: "Due date", t: "date" },
    { n: "crew", l: "Crew" }, { n: "amount", l: "Amount ($)", t: "number" },
    { n: "payment_status", l: "Payment", t: "select", o: ["unpaid", "partial", "paid"] },
    { n: "next_action", l: "Next action" }, { n: "blockers", l: "Blockers" }
  ],
  invoices: [
    { n: "customer_id", l: "Customer", t: "ref", ref: "customers" },
    { n: "job_id", l: "Job", t: "ref", ref: "jobs" },
    { n: "invoice_number", l: "Invoice #" },
    { n: "amount", l: "Amount ($)", t: "number", req: 1 },
    { n: "amount_paid", l: "Paid so far ($)", t: "number" },
    { n: "due_date", l: "Due date", t: "date" },
    { n: "status", l: "Status", t: "select", o: ["draft", "sent", "partial", "paid"] },
    { n: "notes", l: "Notes", t: "textarea" }
  ],
  leads: [
    { n: "name", l: "Name", req: 1 }, { n: "source", l: "Source" },
    { n: "phone", l: "Phone" }, { n: "email", l: "Email" },
    { n: "service_needed", l: "Service needed" },
    { n: "status", l: "Status", t: "select", o: ["new", "contacted", "estimate sent", "won", "lost"] },
    { n: "estimated_value", l: "Estimated value ($)", t: "number" },
    { n: "next_follow_up", l: "Next follow-up", t: "date" },
    { n: "notes", l: "Notes", t: "textarea" }
  ],
  followups: [
    { n: "customer_id", l: "Customer", t: "ref", ref: "customers" },
    { n: "due_date", l: "Due date", t: "date", req: 1 },
    { n: "priority", l: "Priority", t: "select", o: ["high", "medium", "low"] },
    { n: "message", l: "What needs to happen", t: "textarea", req: 1 },
    { n: "status", l: "Status", t: "select", o: ["pending", "done"] }
  ],
  memories: [
    { n: "category", l: "Category", t: "select", o: ["business", "customer", "pricing", "procedure", "decision", "preference", "note"] },
    { n: "title", l: "Title", req: 1 },
    { n: "content", l: "Content", t: "textarea", req: 1 },
    { n: "importance", l: "Importance", t: "select", o: ["high", "medium", "low"] }
  ],
  specialists: [
    { n: "name", l: "Name", req: 1 }, { n: "trade", l: "Trade" },
    { n: "phone", l: "Phone" },
    { n: "profile_status", l: "Profile", t: "select", o: ["incomplete", "complete"] },
    { n: "onboarding", l: "Onboarding", t: "select", o: ["applied", "in progress", "onboarded", "featured"] },
    { n: "next_action", l: "Next action" }, { n: "notes", l: "Notes", t: "textarea" }
  ],
  approvals: [
    { n: "type", l: "Type", t: "select", o: ["text", "email", "estimate", "follow-up"] },
    { n: "recipient", l: "Recipient", req: 1 },
    { n: "subject", l: "Subject" },
    { n: "body", l: "Message", t: "textarea", req: 1 }
  ]
};

const LABELS = {
  customers: "Customers", jobs: "Jobs", invoices: "Invoices", leads: "Leads",
  followups: "Follow-ups", memories: "Memory", approvals: "Outbox", specialists: "Specialists"
};

/* ---------------- invoice derived status ---------------- */
const invStatus = (inv) => {
  if (bal(inv) <= 0 && Number(inv.amount) > 0) return "paid";
  if (isPast(inv.due_date)) return "overdue";
  if (Number(inv.amount_paid) > 0) return "partial";
  return inv.status === "draft" ? "draft" : "open";
};

/* ---------------- briefing engine ---------------- */
function buildBriefing(d) {
  const overdue = d.invoices.filter((i) => invStatus(i) === "overdue");
  const overdueTotal = overdue.reduce((s, i) => s + bal(i), 0);
  const dueSoon = d.invoices.filter((i) => bal(i) > 0 && inDays(i.due_date, 7));
  const dueSoonTotal = dueSoon.reduce((s, i) => s + bal(i), 0);
  const active = d.jobs.filter((j) => j.status === "active");
  const atRisk = d.jobs.filter((j) => j.status !== "done" && ((j.blockers || "").trim() || isPast(j.due_date)));
  const fupsDue = d.followups.filter((f) => f.status !== "done" && (!f.due_date || f.due_date <= todayStr()));
  const newLeads = d.leads.filter((l) => l.status === "new");
  const leadFups = d.leads.filter((l) => !["won", "lost"].includes(l.status) && l.next_follow_up && l.next_follow_up <= todayStr());
  const ratNeeds = d.specialists.filter((s) => s.profile_status === "incomplete" || !["onboarded", "featured"].includes(s.onboarding));
  const drafts = d.approvals.filter((a) => a.status === "pending");
  const blockers = atRisk.filter((j) => (j.blockers || "").trim());

  const focus = [];
  if (overdue.length) {
    const biggest = [...overdue].sort((a, b) => bal(b) - bal(a))[0];
    focus.push(`Collect ${fmt$(overdueTotal)} overdue across ${overdue.length} invoice${overdue.length > 1 ? "s" : ""} — start with ${cName(d, biggest.customer_id)} (${fmt$(bal(biggest))}).`);
  }
  if (blockers.length) focus.push(`Unblock "${blockers[0].title}" — ${blockers[0].blockers}.`);
  else if (atRisk.length) focus.push(`Check on "${atRisk[0].title}" — past its due date.`);
  if (fupsDue.length + leadFups.length) focus.push(`Clear ${fupsDue.length + leadFups.length} follow-up${fupsDue.length + leadFups.length > 1 ? "s" : ""} due today.`);
  if (newLeads.length) focus.push(`Work ${newLeads.length} new lead${newLeads.length > 1 ? "s" : ""} (${fmt$(newLeads.reduce((s, l) => s + (Number(l.estimated_value) || 0), 0))} potential).`);
  if (ratNeeds.length) focus.push(`Rent A Trade: ${ratNeeds.length} specialist${ratNeeds.length > 1 ? "s" : ""} stuck in onboarding or with incomplete profiles.`);
  if (drafts.length) focus.push(`Review ${drafts.length} draft${drafts.length > 1 ? "s" : ""} waiting in the outbox.`);
  if (!focus.length) focus.push("Nothing is on fire. Good day to chase new work or feed BOB more data.");

  return { overdue, overdueTotal, dueSoon, dueSoonTotal, active, atRisk, fupsDue, newLeads, leadFups, ratNeeds, drafts, blockers, focus: focus.slice(0, 3) };
}

/* ---------------- business graph layer ---------------- */
function relatedMemories(d, name) {
  const n = (name || "").toLowerCase(); if (!n) return [];
  const first = n.split(" ")[0];
  return d.memories.filter((m) => {
    const t = (m.title + " " + m.content).toLowerCase();
    return t.includes(n) || (first.length > 2 && t.includes(first));
  });
}
function lastTouch(d, cid) {
  const dates = [];
  const push = (r) => { if (r.updated_at) dates.push(r.updated_at); if (r.created_at) dates.push(r.created_at); };
  d.jobs.filter((j) => j.customer_id === cid).forEach(push);
  d.invoices.filter((i) => i.customer_id === cid).forEach(push);
  d.followups.filter((f) => f.customer_id === cid).forEach(push);
  d.approvals.filter((a) => a.related_id === cid).forEach(push);
  const c = d.customers.find((x) => x.id === cid); if (c) push(c);
  return dates.sort().pop() || null;
}
const daysSince = (ds) => ds ? Math.floor((new Date(todayStr()) - new Date(ds)) / 86400000) : null;
function custRisk(d, c) {
  const od = d.invoices.filter((i) => i.customer_id === c.id && invStatus(i) === "overdue");
  const blocked = d.jobs.some((j) => j.customer_id === c.id && j.status !== "done" && (j.blockers || "").trim());
  if (od.length) return { level: "high", why: fmt$(od.reduce((s, i) => s + bal(i), 0)) + " overdue" };
  if (blocked) return { level: "elevated", why: "blocked job" };
  return { level: "normal", why: "" };
}
function buildTimeline(d, customerId) {
  const ev = [];
  const add = (date, label, who) => { if (date) ev.push({ date, label, who }); };
  d.customers.forEach((c) => { if (customerId && c.id !== customerId) return; add(c.created_at, "Customer added", c.name); });
  d.jobs.forEach((j) => {
    if (customerId && j.customer_id !== customerId) return; const who = cName(d, j.customer_id);
    add(j.created_at, `Job created — ${j.title}`, who);
    if (j.start_date && j.start_date <= todayStr()) add(j.start_date, `Job started — ${j.title}`, who);
    if (j.status === "done") add(j.updated_at || j.due_date, `Job completed — ${j.title}`, who);
  });
  d.invoices.forEach((i) => {
    if (customerId && i.customer_id !== customerId) return; const who = cName(d, i.customer_id);
    add(i.created_at, `Invoice #${i.invoice_number || "—"} created — ${fmt$(i.amount)}`, who);
    if (invStatus(i) === "overdue") add(i.due_date, `Invoice #${i.invoice_number || "—"} went overdue — ${fmt$(bal(i))} open`, who);
    if (invStatus(i) === "paid") add(i.updated_at || i.created_at, `Invoice #${i.invoice_number || "—"} paid — ${fmt$(i.amount)}`, who);
    else if (Number(i.amount_paid) > 0) add(i.updated_at || i.created_at, `Partial payment on #${i.invoice_number || "—"} — ${fmt$(i.amount_paid)}`, who);
  });
  d.leads.forEach((l) => { if (customerId) return; add(l.created_at, `Lead in — ${l.name} (${l.service_needed || "—"})`, l.source || ""); });
  d.followups.forEach((f) => { if (customerId && f.customer_id !== customerId) return; add(f.created_at, `Follow-up ${f.status === "done" ? "completed" : "created"} — ${(f.message || "").slice(0, 60)}`, cName(d, f.customer_id)); });
  d.approvals.forEach((a) => { if (customerId && a.related_id !== customerId) return; add(a.created_at, `Draft ${a.status} — ${a.subject || a.type}`, (a.recipient || "").split(" (")[0]); });
  d.memories.forEach((m) => { if (customerId) return; add(m.created_at, `Memory added — ${m.title}`, m.category); });
  return ev.sort((a, b) => (a.date < b.date ? 1 : -1));
}
function buildInsights(d) {
  const out = [];
  d.customers.forEach((c) => {
    const owed = d.invoices.filter((i) => i.customer_id === c.id).reduce((s, i) => s + bal(i), 0);
    const hasF = d.followups.some((f) => f.customer_id === c.id && f.status !== "done");
    if (owed > 0 && !hasF) out.push(`Follow-up gap: ${c.name} owes ${fmt$(owed)} with nothing scheduled to chase it.`);
    const t = daysSince(lastTouch(d, c.id));
    if (t !== null && t > 30) out.push(`${c.name} hasn't been touched in ${t} days.`);
  });
  d.jobs.filter((j) => j.status === "active" && !(j.next_action || "").trim()).forEach((j) => out.push(`"${j.title}" is active with no next action defined.`));
  d.leads.filter((l) => ["new", "contacted"].includes(l.status) && !l.next_follow_up).forEach((l) => out.push(`Lead ${l.name} (${fmt$(l.estimated_value)}) has no follow-up date — it will go cold.`));
  const ar = d.invoices.map((i) => ({ c: cName(d, i.customer_id), v: bal(i) })).filter((x) => x.v > 0);
  const tot = ar.reduce((s, x) => s + x.v, 0);
  if (tot > 0) {
    const by = {}; ar.forEach((x) => { by[x.c] = (by[x.c] || 0) + x.v; });
    const top = Object.entries(by).sort((a, b) => b[1] - a[1])[0];
    if (top && top[1] / tot > 0.5 && ar.length > 1) out.push(`Cash concentration: ${Math.round((top[1] / tot) * 100)}% of open receivables sit with ${top[0]}.`);
  }
  return out.slice(0, 6);
}

/* ---------------- follow-up draft composer ---------------- */
function composeFollowUp(d, customer) {
  const od = d.invoices.filter((i) => i.customer_id === customer.id && invStatus(i) === "overdue");
  const job = d.jobs.find((j) => j.customer_id === customer.id && j.status !== "done");
  const prefersText = relatedMemories(d, customer.name).some((m) => /prefers? text|text message|texting/i.test(m.title + " " + m.content));
  let subject, body;
  if (od.length) {
    const total = od.reduce((s, i) => s + bal(i), 0);
    const nums = od.map((i) => "#" + (i.invoice_number || "—")).join(", ");
    subject = `Open balance — ${fmt$(total)}`;
    body = `Hi ${firstName(customer.name)}, it's Lenny from Lenny's Drywall Service. Friendly reminder — invoice ${nums} has an open balance of ${fmt$(total)} that was due ${od[0].due_date || "recently"}. Want to make sure it didn't slip through the cracks. Reply here or give me a call and we'll square it away. Thanks!`;
  } else {
    subject = job ? `Checking in — ${job.title}` : "Checking in";
    body = `Hi ${firstName(customer.name)}, it's Lenny from Lenny's Drywall Service. Wanted to check in on ${job ? `the ${job.title.toLowerCase()}` : "your project"} and see if you have any questions or need anything from my end. Happy to help whenever you're ready.`;
  }
  return {
    id: uid(), type: od.length || prefersText ? "text" : "follow-up",
    recipient: customer.name + (customer.phone ? ` (${customer.phone})` : ""),
    subject, body, related_type: "customer", related_id: customer.id,
    status: "pending", created_at: todayStr()
  };
}

/* ---------------- live AI layer ---------------- */
function snapshot(d) {
  const b = buildBriefing(d);
  return JSON.stringify({
    today: todayStr(),
    overdue_total: b.overdueTotal,
    expected_7_days: b.dueSoonTotal,
    customers: d.customers.map((c) => ({ name: c.name, phone: c.phone, address: c.address, notes: c.notes, tags: c.tags })),
    jobs: d.jobs.map((j) => ({ title: j.title, customer: cName(d, j.customer_id), status: j.status, amount: j.amount, due: j.due_date, payment: j.payment_status, next_action: j.next_action, blockers: j.blockers, scope: j.scope })),
    invoices: d.invoices.map((i) => ({ num: i.invoice_number, customer: cName(d, i.customer_id), amount: i.amount, paid: i.amount_paid, balance: bal(i), due: i.due_date, status: invStatus(i) })),
    leads: d.leads.map((l) => ({ name: l.name, service: l.service_needed, source: l.source, status: l.status, value: l.estimated_value, next_follow_up: l.next_follow_up })),
    followups: d.followups.filter((f) => f.status !== "done").map((f) => ({ customer: cName(d, f.customer_id), due: f.due_date, priority: f.priority, message: f.message })),
    rent_a_trade_specialists: d.specialists.map((s) => ({ name: s.name, trade: s.trade, profile: s.profile_status, onboarding: s.onboarding, next_action: s.next_action })),
    memory: d.memories.map((m) => ({ category: m.category, title: m.title, content: m.content })),
    drafts_pending_approval: d.approvals.filter((a) => a.status === "pending").length
  });
}

async function askAI(question, d) {
  const sys = `You are BOB, the AI business operating brain for Lenier "Lenny" Reynoso, owner of Lenny's Drywall Service LLC (South Florida drywall/finishing contractor) and Rent A Trade (a specialist marketplace — "Connecting People To People"). Speak like a calm, sharp business operator: direct, concise, no fluff. Ground every answer ONLY in the business data provided. Never invent customers, jobs, numbers, or invoices. If the data can't answer, say exactly what's missing.
Respond ONLY with raw JSON, no markdown fences, in this shape:
{"text":"your answer (plain text)","items":[{"title":"","sub":"","right":""}],"draft":{"type":"text|email|estimate|follow-up","recipient":"","subject":"","body":""},"goto":"jobs|invoices|customers|leads|followups|specialists|memories|approvals"}
"items" is optional — use it for lists. "goto" is optional — the most relevant module. Include "draft" ONLY when Lenny asks you to draft/write a message, estimate, scope, or follow-up. Drafts are written in Lenny's voice (sign as Lenny, Lenny's Drywall Service) and go to an approval outbox — never claim anything was sent. Estimates/scopes: one cohesive paragraph per work area, no headers or bullets. Actively apply "memory" entries (customer preferences, communication habits, history) to recommendations and drafts — if memory says a customer prefers texts or responds after 6 PM, factor that in and say so.`;
  const res = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      model: "claude-sonnet-4-20250514",
      max_tokens: 1000,
      messages: [{ role: "user", content: sys + "\n\nBUSINESS DATA:\n" + snapshot(d) + "\n\nLENNY'S REQUEST: " + question }]
    })
  });
  const data = await res.json();
  const text = (data.content || []).map((c) => c.text || "").join("");
  return JSON.parse(text.replace(/```json|```/g, "").trim());
}

function composeCollection(d, inv) {
  const c = d.customers.find((x) => x.id === inv.customer_id) || { id: "", name: inv.unlinked_name || "Customer", phone: "", email: "" };
  return {
    id: uid(), type: c.email && !c.phone ? "email" : "text",
    recipient: c.name + (c.phone ? ` (${c.phone})` : ""),
    subject: `Invoice #${inv.invoice_number || "—"} — ${fmt$(bal(inv))} open`,
    body: `Hi ${firstName(c.name)}, it's Lenny from Lenny's Drywall Service. Following up on invoice #${inv.invoice_number || "—"} — there's an open balance of ${fmt$(bal(inv))} on my end. Want to get this squared away for both of us. Let me know the best way to handle payment, or call/text me and we'll sort it out today. Thanks!`,
    related_type: "customer", related_id: c.id, status: "pending", created_at: todayStr()
  };
}

function composeEstimateChase(d, lead) {
  const est = lead.external_id ? `estimate ${lead.external_id}` : "the estimate I sent over";
  return {
    id: uid(), type: lead.phone ? "text" : "email",
    recipient: lead.name + (lead.phone ? ` (${lead.phone})` : ""),
    subject: `Checking in on ${lead.external_id ? "estimate " + lead.external_id : "your estimate"}`,
    body: `Hi ${firstName(lead.name)}, it's Lenny from Lenny's Drywall Service. Wanted to check in on ${est}${Number(lead.estimated_value) ? ` (${fmt$(lead.estimated_value)})` : ""} — any questions I can answer, or anything you'd like adjusted? If it looks good, give me a start window that works for you and I'll lock the schedule in. Appreciate you!`,
    related_type: "lead", related_id: lead.id, status: "pending", created_at: todayStr()
  };
}

/* ---------------- command router ---------------- */
function findCustomer(d, q) {
  const s = q.toLowerCase();
  return d.customers.find((c) => {
    const n = (c.name || "").toLowerCase();
    return n && (s.includes(n) || n.split(" ").some((w) => w.length > 2 && s.includes(w)));
  });
}

function route(raw, d) {
  const q = raw.toLowerCase().trim();
  const b = buildBriefing(d);

  if (/^(help|what can you do|commands)/.test(q))
    return { text: "I route commands to the engine. Try:", items: [
      "what needs attention today", "show overdue invoices", "what's the cash situation",
      "show active jobs", "what is blocked", "draft follow-up for [customer]",
      "summarize [customer]", "search memory [topic]", "show rent a trade", "add customer / job / invoice / lead / memory"
    ].map((t) => ({ title: t })) };

  const add = q.match(/^add (a )?(customer|job|invoice|lead|memory|specialist|follow.?up)/);
  if (add) {
    const map = { customer: "customers", job: "jobs", invoice: "invoices", lead: "leads", memory: "memories", specialist: "specialists" };
    const type = map[add[2]] || "followups";
    return { text: `Opening the ${add[2]} form.`, effect: { openForm: type } };
  }

  /* ----- cross-module graph queries (checked first) ----- */
  if (/customers? with overdue/.test(q)) {
    const hits = d.customers.map((c) => ({ c, owed: d.invoices.filter((i) => i.customer_id === c.id && invStatus(i) === "overdue").reduce((s, i) => s + bal(i), 0) })).filter((x) => x.owed > 0);
    if (!hits.length) return { text: "No customers have overdue invoices. Books are clean." };
    return { text: `${hits.length} customer${hits.length > 1 ? "s" : ""} with overdue invoices:`, items: hits.map((x) => ({ title: x.c.name, sub: x.c.phone || "", right: fmt$(x.owed) + " overdue" })), goto: "invoices" };
  }
  if (/jobs? with(out| no) follow/.test(q)) {
    const hits = d.jobs.filter((j) => j.status !== "done" && !d.followups.some((f) => f.customer_id === j.customer_id && f.status !== "done"));
    if (!hits.length) return { text: "Every open job's customer has a follow-up scheduled. Tight ship." };
    return { text: `${hits.length} open job${hits.length > 1 ? "s" : ""} with no follow-up behind them:`, items: hits.map((j) => ({ title: j.title, sub: cName(d, j.customer_id), right: fmt$(j.amount) })), goto: "jobs" };
  }
  if (/owes? money and|active jobs? and owe/.test(q)) {
    const hits = d.customers.map((c) => ({ c, owed: d.invoices.filter((i) => i.customer_id === c.id).reduce((s, i) => s + bal(i), 0), active: d.jobs.filter((j) => j.customer_id === c.id && j.status === "active") })).filter((x) => x.owed > 0 && x.active.length);
    if (!hits.length) return { text: "Nobody with an active job owes money right now." };
    return { text: `${hits.length} customer${hits.length > 1 ? "s" : ""} owe money AND have active jobs — leverage while you're on site:`, items: hits.map((x) => ({ title: x.c.name, sub: x.active.map((j) => j.title).join(", "), right: fmt$(x.owed) })), goto: "customers" };
  }
  if (/leads? worth|highest.value leads?|best leads?/.test(q)) {
    const hits = d.leads.filter((l) => !["won", "lost"].includes(l.status)).sort((a, b) => (Number(b.estimated_value) || 0) - (Number(a.estimated_value) || 0));
    if (!hits.length) return { text: "No open leads in the pipeline. That's the real problem to fix." };
    return { text: `Open pipeline ranked by value (${fmt$(hits.reduce((s, l) => s + (Number(l.estimated_value) || 0), 0))} total):`, items: hits.map((l) => ({ title: l.name, sub: [l.service_needed, l.status].filter(Boolean).join(" · "), right: fmt$(l.estimated_value) })), goto: "leads" };
  }
  const stale = q.match(/contacted in (\d+)|touched in (\d+)/);
  if (stale || /not (been )?contacted|gone quiet|stale customers?/.test(q)) {
    const days = Number(stale?.[1] || stale?.[2] || 30);
    const hits = d.customers.map((c) => ({ c, t: daysSince(lastTouch(d, c.id)) })).filter((x) => x.t !== null && x.t > days).sort((a, b) => b.t - a.t);
    if (!hits.length) return { text: `Every customer has activity within the last ${days} days.` };
    return { text: `${hits.length} customer${hits.length > 1 ? "s" : ""} with no activity in ${days}+ days:`, items: hits.map((x) => ({ title: x.c.name, sub: x.c.phone || "", right: x.t + " days" })), goto: "customers" };
  }
  if (/invoices? at risk/.test(q)) {
    const hits = d.invoices.filter((i) => bal(i) > 0 && (invStatus(i) === "overdue" || (inDays(i.due_date, 7) && d.invoices.some((o) => o.customer_id === i.customer_id && o.id !== i.id && invStatus(o) === "overdue"))));
    if (!hits.length) return { text: "No invoices flagged at risk — nothing overdue, no repeat-late customers with money coming due." };
    return { text: `${hits.length} invoice${hits.length > 1 ? "s" : ""} at risk:`, items: hits.map((i) => ({ title: `#${i.invoice_number || "—"} · ${cName(d, i.customer_id)}`, sub: invStatus(i) === "overdue" ? "already overdue" : "due soon + customer has overdue history", right: fmt$(bal(i)) })), goto: "invoices" };
  }
  if (/jobs? need.*(attention|first)/.test(q)) {
    const ranked = [...b.atRisk, ...b.active.filter((j) => !b.atRisk.includes(j))];
    if (!ranked.length) return { text: "No jobs need attention right now." };
    return { text: "Jobs ranked by urgency — blocked and past-due first:", items: ranked.map((j) => ({ title: j.title, sub: (j.blockers || "").trim() || (isPast(j.due_date) ? "past due date" : j.next_action || ""), right: cName(d, j.customer_id) })), goto: "jobs" };
  }

  if (/attention|focus|priorit|what should i do|morning|briefing/.test(q))
    return {
      text: `Here's the read, Lenny: ${fmt$(b.overdueTotal)} overdue, ${b.active.length} active job${b.active.length !== 1 ? "s" : ""}, ${b.fupsDue.length + b.leadFups.length} follow-up${b.fupsDue.length + b.leadFups.length !== 1 ? "s" : ""} due, ${b.drafts.length} draft${b.drafts.length !== 1 ? "s" : ""} waiting approval.`,
      items: b.focus.map((t, i) => ({ title: `${i + 1}. ${t}` })),
      goto: "briefing"
    };

  if (/overdue|owes? (me )?money|collect/.test(q)) {
    if (!b.overdue.length) return { text: "Nobody owes you overdue money right now. Clean books." };
    return {
      text: `${b.overdue.length} overdue invoice${b.overdue.length > 1 ? "s" : ""} totaling ${fmt$(b.overdueTotal)}:`,
      items: b.overdue.map((i) => ({ title: cName(d, i.customer_id), sub: `#${i.invoice_number || "—"} · due ${i.due_date || "—"}`, right: fmt$(bal(i)) })),
      goto: "invoices"
    };
  }

  if (/cash|expected|incoming/.test(q))
    return {
      text: `Cash picture: ${fmt$(b.overdueTotal)} overdue (collection risk), ${fmt$(b.dueSoonTotal)} expected within 7 days across ${b.dueSoon.length} invoice${b.dueSoon.length !== 1 ? "s" : ""}.`,
      items: [...b.overdue, ...b.dueSoon].slice(0, 8).map((i) => ({ title: cName(d, i.customer_id), sub: invStatus(i) === "overdue" ? "OVERDUE" : `due ${i.due_date}`, right: fmt$(bal(i)) })),
      goto: "invoices"
    };

  if (/blocked|blocker|stuck/.test(q)) {
    if (!b.blockers.length && !b.atRisk.length) return { text: "Nothing is blocked. Engine's running clean." };
    return {
      text: `${b.atRisk.length} job${b.atRisk.length > 1 ? "s" : ""} need attention:`,
      items: b.atRisk.map((j) => ({ title: j.title, sub: (j.blockers || "").trim() || "past due date", right: cName(d, j.customer_id) })),
      goto: "jobs"
    };
  }

  const draft = q.match(/draft (a |an )?(follow.?up|message|text|email|reminder)( for| to)? (.+)/);
  if (draft) {
    const c = findCustomer(d, draft[4]);
    if (!c) return { text: `I don't have a customer matching "${draft[4]}". Add them first, then I'll draft it.` };
    const a = composeFollowUp(d, c);
    return { text: `Draft ready for ${c.name}. It's sitting in the outbox — nothing goes out without your approval.`, items: [{ title: a.subject, sub: a.body }], effect: { addApproval: a }, goto: "approvals" };
  }

  const summ = q.match(/summar\w+ (.+)/);
  if (summ) {
    const c = findCustomer(d, summ[1]);
    if (!c) return { text: `No customer matching "${summ[1]}" in the system.` };
    const jobs = d.jobs.filter((j) => j.customer_id === c.id);
    const invs = d.invoices.filter((i) => i.customer_id === c.id);
    const owed = invs.reduce((s, i) => s + bal(i), 0);
    return {
      text: `${c.name} — ${c.phone || "no phone"} · ${c.address || "no address"}. ${jobs.length} job${jobs.length !== 1 ? "s" : ""}, ${invs.length} invoice${invs.length !== 1 ? "s" : ""}, ${fmt$(owed)} outstanding.${c.notes ? " Notes: " + c.notes : ""}`,
      items: jobs.map((j) => ({ title: j.title, sub: j.status + (j.next_action ? " · next: " + j.next_action : ""), right: fmt$(j.amount) })),
      goto: "customers"
    };
  }

  const remAdd = q.match(/^remember (?:that )?(.{3,})/);
  if (remAdd) return {
    text: `Stored in memory: "${remAdd[1]}"`,
    effect: { addMemory: { id: uid(), category: "note", title: remAdd[1].slice(0, 52), content: remAdd[1], importance: "medium", created_at: todayStr() } },
    goto: "memories"
  };

  const mem = q.match(/(?:search memory|what do you know about) (.+)/);
  if (mem) {
    const s = mem[1].toLowerCase();
    const hits = d.memories.filter((m) => (m.title + " " + m.content + " " + m.category).toLowerCase().includes(s));
    if (!hits.length) return { text: `Nothing in memory about "${mem[1]}" yet. Say "add memory" to store it.` };
    return { text: `${hits.length} memory item${hits.length > 1 ? "s" : ""} on "${mem[1]}":`, items: hits.map((m) => ({ title: m.title, sub: m.content })), goto: "memories" };
  }

  if (/rent a trade|specialist|onboard/.test(q)) {
    if (!d.specialists.length) return { text: "No specialists tracked yet. Say \"add specialist\" to start the Rent A Trade pipeline.", goto: "specialists" };
    return {
      text: `Rent A Trade: ${d.specialists.length} specialists tracked, ${b.ratNeeds.length} need action.`,
      items: b.ratNeeds.map((s) => ({ title: s.name, sub: `${s.trade || "—"} · ${s.onboarding}${s.profile_status === "incomplete" ? " · profile incomplete" : ""}`, right: s.next_action || "" })),
      goto: "specialists"
    };
  }

  if (/active job|jobs?$|show jobs/.test(q)) {
    if (!b.active.length) return { text: "No active jobs right now.", goto: "jobs" };
    return { text: `${b.active.length} active job${b.active.length > 1 ? "s" : ""}:`, items: b.active.map((j) => ({ title: j.title, sub: cName(d, j.customer_id) + (j.next_action ? " · next: " + j.next_action : ""), right: fmt$(j.amount) })), goto: "jobs" };
  }

  if (/follow.?up|leads?/.test(q)) {
    const due = [...b.fupsDue.map((f) => ({ title: cName(d, f.customer_id), sub: f.message, right: f.priority })), ...b.leadFups.map((l) => ({ title: l.name, sub: l.service_needed || "lead follow-up", right: fmt$(l.estimated_value) }))];
    if (!due.length && !b.newLeads.length) return { text: "No follow-ups due and no new leads. Pipeline could use feeding." };
    return { text: `${due.length} follow-up${due.length !== 1 ? "s" : ""} due, ${b.newLeads.length} new lead${b.newLeads.length !== 1 ? "s" : ""}.`, items: [...due, ...b.newLeads.map((l) => ({ title: l.name + " (new)", sub: l.service_needed || "", right: fmt$(l.estimated_value) }))], goto: "leads" };
  }

  const hit = findCustomer(d, q);
  if (hit && q.replace(/[^a-z ]/g, "").trim().split(/\s+/).length <= 4)
    return { text: `Pulling up everything on ${hit.name}.`, effect: { openDossier: hit.id } };

  return { fallback: true };
}

/* ---------------- real data (from JARVIS brief + customer export) ---------------- */
function realData() {
  const t = todayStr();
  const C = (name, phone, email, address, tags, notes) => ({ id: uid(), name, phone, email, address, tags, notes, source: "imported", created_at: t });
  const bob = C("Bob Parker", "", "Sculptorgp@aol.com", "3300 North Federal Highway, Light House Point, FL 33064", "Collections", "Email collection follow-up for invoice 123 and verify phone before calling. Largest lifetime account (~$56.9K) — no phone on file.");
  const bruce = C("Bruce Baker", "5616099971", "", "5720 Northwest 63rd Way, Parkland, FL 33067", "Collections; Scheduling; Cash Risk", "Call or text to confirm payment status, schedule, and next production milestone.");
  const valentine = C("Valentine Residence", "6015742086", "", "", "Collections", "Call for payment follow-up on invoice 127.");
  const lodginus = C("Lodginus LLC", "9547089587", "Hello@lodginus.com", "", "Collections", "Use email plus phone for invoice 42 collection follow-up.");
  const village = C("Village townhouse of Pompano Beach", "9542639666", "Waltfab@gmail.com", "", "Collections", "Follow up on invoice 28 and confirm whether Walter Fabiszewski is the active contact.");
  const kyle = C("Kyle", "3053007953", "", "1910 Preston Trail, Coral Springs, FL 33071", "Scheduling; Cash Risk", "Call or text before scheduling; 100% of job amount is still due.");
  const evan = C("Evan Contractor", "9542588865", "Evanhelfman@yahoo.com", "", "Scheduling; Cash Risk", "Confirm deposit/payment checkpoint before crew scheduling.");
  const avc = C("AVC Consultants", "", "Vinny42684@gmail.com", "5359 North Nob Hill Road, Sunrise, FL 33351", "Collections; Scheduling; Estimate Follow-Up; Cash Risk", "Connect collection, Club Work scheduling, and estimate 95 follow-up under one contact thread. Secondary email: tonianned15@yahoo.com.");
  const pots = C("Pots Residence", "9542137922", "pottsjamy954@gmail.com", "5472 Northwest 1st Avenue, Fort Lauderdale, FL 33309", "Estimate Follow-Up", "Follow up on estimate 62, the largest open estimate opportunity.");
  const genesis = C("Genesis alliance group", "5617039250", "accounting@genesisalliancegroup.com", "1777 Blount Road, 510, Pompano Beach, FL 33069", "Estimate Follow-Up", "Confirm whether estimate 75 is still active and who approves it.");
  const iris = C("Iris Construction", "", "Ecarmona@iris-construction.com", "3550 Salt Creek Lane, suite 104, Arlington Heights, IL 60005", "Estimate Follow-Up", "Email follow-up on estimate 107 and request a decision timeline.");
  const firstInt = C("First Integrity, Property Solutions", "9549951028", "Slbtcpm@gmail.com", "", "Estimate Follow-Up", "Call or email to learn what is blocking estimate 92 approval.");
  const paul = C("Paul C", "", "", "", "Scheduling", "Texture spray job 135 — confirm schedule date and payment terms.");

  const J = (external_id, customer, title, address, amount, payment_status, status, next_action, blockers, scope) =>
    ({ id: uid(), external_id, customer_id: customer.id, title, address: address || customer.address || "", amount, payment_status, status, next_action, blockers: blockers || "", scope: scope || "", source: "imported", created_at: t });
  const jobs = [
    J("137", bruce, "Drywall install — level 5 finish, frame out windows, new framing", bruce.address, 31359, "partial", "active", "Confirm balance after $7,500 check and set next payment milestone", "", "Drywall install, level 5 finish, framing out windows, new framing."),
    J("136", kyle, "Hidden door bookshelf", kyle.address, 9000, "unpaid", "scheduled", "Collect deposit before scheduling", "100% of job amount still due — deposit rule applies"),
    J("133", evan, "New electrical work — Waters Edge", "", 9050, "unpaid", "scheduled", "Confirm deposit/payment checkpoint before crew scheduling", "100% of job amount still due"),
    J("135", paul, "Texture spray", "", 1200, "unpaid", "scheduled", "Confirm schedule date and payment terms", ""),
    J("132", avc, "Club Work", avc.address, 1600, "unpaid", "scheduled", "Tie scheduling to collections and estimate 95 — one thread", "100% of job amount still due")
  ];

  const I = (num, customer, amount, amount_paid, notes) => ({ id: uid(), external_id: num, invoice_number: num, customer_id: customer.id, amount, amount_paid, due_date: "", status: "sent", notes, source: "imported", created_at: t });
  const invoices = [
    I("123", bob, 24230.14, 0, "Job 103. Verify invoice status, then send direct payment follow-up."),
    I("159", bruce, 31359, 7500, "Job 137. $7,500 check received; $23,859 balance. Request next payment date."),
    I("127", valentine, 15200, 0, "Job 106. Review project status; send payment reminder if work is complete."),
    I("42", lodginus, 13360.32, 0, "Job 40. Check aging and contact customer with payment options."),
    I("28", village, 10798.36, 0, "Job 29. Confirm active contact, then send collection follow-up.")
  ];

  const leads = [
    { id: uid(), external_id: "62", name: "Pots Residence", service_needed: "Estimate 62 — open proposal", estimated_value: 203170.58, source: "Estimate pipeline", status: "estimate sent", next_follow_up: t, notes: "Largest open estimate. Push for a decision.", created_at: t },
    { id: uid(), external_id: "75", name: "Genesis alliance group", service_needed: "Estimate 75 — open proposal", estimated_value: 99970.36, source: "Estimate pipeline", status: "estimate sent", next_follow_up: t, notes: "Confirm still active and who approves it.", created_at: t },
    { id: uid(), external_id: "107", name: "Iris Construction", service_needed: "Estimate 107 — open proposal", estimated_value: 86950, source: "Estimate pipeline", status: "estimate sent", next_follow_up: t, notes: "Request a decision timeline.", created_at: t },
    { id: uid(), external_id: "92", name: "First Integrity, Property Solutions", service_needed: "Estimate 92 — open proposal", estimated_value: 37000, source: "Estimate pipeline", status: "estimate sent", next_follow_up: t, notes: "Find out what is blocking approval.", created_at: t },
    { id: uid(), external_id: "95", name: "AVC Consultants", service_needed: "Estimate 95 — open proposal", estimated_value: 21250, source: "Estimate pipeline", status: "estimate sent", next_follow_up: t, notes: "Same contact as collections + job 132 — one thread.", created_at: t },
    { id: uid(), name: "Cristina Varas", service_needed: "Inquiry from Wix site chat", estimated_value: "", source: "Wix site chat", status: "new", next_follow_up: t, notes: "Needs response — open Wix Inbox, read exact request, reply quickly.", created_at: t },
    { id: uid(), name: "Sola Salon Studios (via Banyan Construction)", service_needed: "Bid invite — 501 NW 7th Avenue, Fort Lauderdale", estimated_value: "", source: "Bid invitation — Ben Bezy", status: "contacted", next_follow_up: t, notes: "Bid was due 2026-06-05 — decide today whether to pursue and follow up immediately if yes.", created_at: t }
  ];

  const F = (customer, message) => ({ id: uid(), customer_id: customer ? customer.id : "", due_date: t, priority: "high", message, status: "pending", source: "imported", created_at: t });
  const followups = [
    F(bob, "Collections: verify invoice 123 status, then send direct payment follow-up ($24,230.14)"),
    F(bruce, "Collections: confirm $23,859 balance after $7,500 check and request next payment date"),
    F(valentine, "Collections: review project status; send payment reminder on invoice 127 if work is complete"),
    F(lodginus, "Collections: check aging on invoice 42 and contact with payment options"),
    F(village, "Collections: confirm active contact, then send follow-up on invoice 28"),
    F(null, "Security: verify the Gmail forwarding request (rentatradefl@gmail.com → lennysdrywallservices@gmail.com) was set up by Lenny before approving")
  ];

  const M = (category, title, content, importance) => ({ id: uid(), category, title, content, importance, source: "imported", created_at: t });
  const memories = [
    M("business", "Deposit rule", "No job gets scheduled on the calendar until the deposit clears.", "high"),
    M("customer", "AVC Consultants — one thread", "AVC has open collections, job 132 scheduling, and estimate 95 all on one contact (Vinny42684@gmail.com). Handle as a single conversation, not three.", "high"),
    M("customer", "Bob Parker contact gap", "Largest lifetime account (~$56.9K) but no phone number on file — verify a number before calling; email is Sculptorgp@aol.com.", "high"),
    M("business", "Rent A Trade brand system", "Palette: navy #13355f, dark navy #0e2a4d, bone #fffaf0, amber #ffb933. Founder-led personal voice — built by a tradesman for tradespeople. Never corporate blasts.", "medium"),
    M("decision", "Sola Salon bid status", "Bid via Ben Bezy / Banyan Construction for Sola Salon Studios, 501 NW 7th Ave Fort Lauderdale, was due 2026-06-05. Decision needed: pursue late or release.", "high")
  ];

  const specialists = [
    { id: uid(), name: "Nick Stults", trade: "", phone: "", profile_status: "incomplete", onboarding: "applied", next_action: "Follower — activate as Rent A Trade specialist; get trade, license, photos", notes: "From Rent A Trade outreach activity.", source: "imported", created_at: t }
  ];

  return { customers: [bob, bruce, valentine, lodginus, village, kyle, evan, avc, pots, genesis, iris, firstInt, paul], jobs, invoices, leads, followups, memories, approvals: [], specialists };
}

/* ---------------- sample data ---------------- */
function sampleData() {
  const t = todayStr();
  const past = (n) => { const x = new Date(); x.setDate(x.getDate() - n); return x.toISOString().slice(0, 10); };
  const fut = (n) => { const x = new Date(); x.setDate(x.getDate() + n); return x.toISOString().slice(0, 10); };
  const c1 = { id: uid(), name: "Laure Jean-Baptiste", phone: "954-555-0142", email: "laure.jb@example.com", address: "1280 NW 44th Ave, Lauderhill, FL", tags: "renovation", notes: "20x20 room reno, high ceilings. Prefers texting.", source: "sample", created_at: t };
  const c2 = { id: uid(), name: "Marcus Webb", phone: "754-555-0188", email: "", address: "Sunrise, FL", tags: "commercial", notes: "Property manager, 3 units.", source: "sample", created_at: t };
  const c3 = { id: uid(), name: "Ana Sosa", phone: "305-555-0117", email: "ana.s@example.com", address: "Plantation, FL", tags: "", notes: "", source: "sample", created_at: t };
  const j1 = { id: uid(), customer_id: c1.id, title: "Room renovation — drywall, paint, flooring", address: c1.address, scope: "Furring strips, hang/finish drywall, paint, flooring, baseboard, door install, window waterproofing.", status: "active", start_date: past(6), due_date: fut(9), crew: "Lenny + 1", amount: 8400, payment_status: "partial", next_action: "Finish level-4 skim on north wall", blockers: "", source: "sample", created_at: t };
  const j2 = { id: uid(), customer_id: c2.id, title: "Unit 2B popcorn removal + texture", address: "Sunrise, FL", scope: "Popcorn removal, knockdown texture, prime + paint ceilings.", status: "active", start_date: past(2), due_date: fut(4), crew: "Sub crew", amount: 2900, payment_status: "unpaid", next_action: "Confirm material drop Thursday", blockers: "Waiting on HOA elevator pass", source: "sample", created_at: t };
  const j3 = { id: uid(), customer_id: c3.id, title: "Bathroom mold treatment + re-rock", address: "Plantation, FL", scope: "Demo to studs, mold treatment, re-hang, tape, finish.", status: "scheduled", start_date: fut(7), due_date: fut(14), crew: "Lenny", amount: 4150, payment_status: "unpaid", next_action: "Collect deposit", blockers: "", source: "sample", created_at: t };
  const i1 = { id: uid(), customer_id: c2.id, job_id: "", invoice_number: "1041", amount: 1850, amount_paid: 0, due_date: past(12), status: "sent", notes: "Hallway repair from March", source: "sample", created_at: t };
  const i2 = { id: uid(), customer_id: c1.id, job_id: j1.id, invoice_number: "1047", amount: 4200, amount_paid: 2000, due_date: fut(5), status: "partial", notes: "50% progress draw", source: "sample", created_at: t };
  const i3 = { id: uid(), customer_id: c3.id, job_id: j3.id, invoice_number: "1048", amount: 1500, amount_paid: 0, due_date: fut(3), status: "sent", notes: "Deposit", source: "sample", created_at: t };
  return {
    customers: [c1, c2, c3],
    jobs: [j1, j2, j3],
    invoices: [i1, i2, i3],
    leads: [
      { id: uid(), name: "Devon Carter", source: "Referral — Marcus", phone: "954-555-0163", email: "", service_needed: "Garage drywall + paint", status: "new", estimated_value: 3200, next_follow_up: t, notes: "", source: "sample", created_at: t },
      { id: uid(), name: "Patricia Lozano", source: "Rent A Trade", phone: "", email: "p.lozano@example.com", service_needed: "Kitchen ceiling repair", status: "contacted", estimated_value: 1100, next_follow_up: fut(2), notes: "Send estimate by Friday", source: "sample", created_at: t }
    ],
    followups: [
      { id: uid(), customer_id: c2.id, due_date: t, priority: "high", message: "Call about invoice #1041 — 12 days overdue", status: "pending", source: "sample", created_at: t },
      { id: uid(), customer_id: c3.id, due_date: fut(1), priority: "medium", message: "Confirm start date and collect deposit", status: "pending", source: "sample", created_at: t }
    ],
    memories: [
      { id: uid(), category: "pricing", title: "Drywall finish baseline", content: "Hang+tape+finish residential baseline ~$2.10/sqft, level 5 add ~$0.60. Popcorn removal $1.75–2.25/sqft depending on height.", importance: "high", source: "sample", created_at: t },
      { id: uid(), category: "procedure", title: "Scope format preference", content: "Scopes of work: one concise paragraph per area. No multi-section headers or bullet stacks.", importance: "high", source: "sample", created_at: t },
      { id: uid(), category: "customer", title: "Marcus Webb communication preference", content: "Marcus Webb prefers text messages — rarely answers calls during the day. Has been slow to pay before; needs firm but friendly reminders.", importance: "high", source: "sample", created_at: t },
      { id: uid(), category: "business", title: "Deposit rule", content: "No job gets scheduled on the calendar until the deposit clears.", importance: "medium", source: "sample", created_at: t }
    ],
    approvals: [],
    specialists: [
      { id: uid(), name: "Brian Dorsey", trade: "Electrical", phone: "954-555-0190", profile_status: "incomplete", onboarding: "in progress", next_action: "Get license # and 2 photos for profile", notes: "Came from outreach campaign", source: "sample", created_at: t },
      { id: uid(), name: "Yusniel Pardo", trade: "Tile & flooring", phone: "", profile_status: "complete", onboarding: "applied", next_action: "Verify insurance, schedule intro call", notes: "", source: "sample", created_at: t },
      { id: uid(), name: "Keisha Moore", trade: "Painting", phone: "754-555-0124", profile_status: "complete", onboarding: "featured", next_action: "", notes: "Featured Specialist — March spotlight", source: "sample", created_at: t }
    ]
  };
}

/* ================= UI primitives ================= */
const Pill = ({ tone = "dim", children }) => <span className={`pill pill-${tone}`}>{children}</span>;
const toneFor = (s) => ({
  paid: "green", done: "green", featured: "gold", onboarded: "green", complete: "green", won: "green",
  overdue: "red", "on hold": "red", high: "red", lost: "red", incomplete: "red",
  partial: "gold", pending: "gold", active: "cyan", new: "cyan", sent: "dim", scheduled: "dim",
  medium: "dim", low: "dim", draft: "dim", open: "dim", unpaid: "gold", contacted: "dim",
  "estimate sent": "cyan", applied: "gold", "in progress": "cyan", text: "cyan", email: "cyan",
  estimate: "gold", "follow-up": "dim", approved: "green", rejected: "red", elevated: "gold", normal: "green"
}[s] || "dim");

function Empty({ title, sub, action, onAction }) {
  return (
    <div className="empty">
      <Database size={22} strokeWidth={1.5} />
      <div className="empty-t">{title}</div>
      <div className="empty-s">{sub}</div>
      {action && <button className="btn btn-gold" onClick={onAction}><Plus size={14} /> {action}</button>}
    </div>
  );
}

/* ================= entity form modal ================= */
function EntityForm({ type, record, data, onSave, onClose }) {
  const fields = FIELDS[type];
  const init = {};
  fields.forEach((f) => {
    init[f.n] = record?.[f.n] ?? (f.t === "select" ? f.o[0] : "");
  });
  const [form, setForm] = useState(init);
  const boxRef = useRef(null);
  useEffect(() => { const el = boxRef.current && boxRef.current.querySelector("input,select,textarea"); el && el.focus(); }, []);
  const set = (n, v) => setForm((p) => ({ ...p, [n]: v }));
  const missing = fields.filter((f) => f.req && !String(form[f.n] || "").trim());

  return (
    <div className="overlay" onClick={onClose}>
      <div className="modal" ref={boxRef} role="dialog" aria-modal="true" aria-label={`${record ? "Edit" : "Add"} ${LABELS[type]}`} onClick={(e) => e.stopPropagation()}>
        <div className="modal-head">
          <span className="display">{record ? "Edit" : "Add"} {LABELS[type].replace(/s$/, "").toLowerCase()}</span>
          <button className="icon-btn" aria-label="Close" onClick={onClose}><X size={16} /></button>
        </div>
        <div className="modal-grid">
          {fields.map((f) => (
            <label key={f.n} className={f.t === "textarea" ? "span2" : ""}>
              <span className="flabel">{f.l}{f.req ? " *" : ""}</span>
              {f.t === "select" ? (
                <select value={form[f.n]} onChange={(e) => set(f.n, e.target.value)}>
                  {f.o.map((o) => <option key={o} value={o}>{o}</option>)}
                </select>
              ) : f.t === "ref" ? (
                <select value={form[f.n]} onChange={(e) => set(f.n, e.target.value)}>
                  <option value="">— none —</option>
                  {(data[f.ref] || []).map((r) => <option key={r.id} value={r.id}>{r.name || r.title}</option>)}
                </select>
              ) : f.t === "textarea" ? (
                <textarea rows={3} value={form[f.n]} onChange={(e) => set(f.n, e.target.value)} />
              ) : (
                <input type={f.t === "number" ? "number" : f.t === "date" ? "date" : "text"} value={form[f.n]} onChange={(e) => set(f.n, e.target.value)} />
              )}
            </label>
          ))}
        </div>
        <div className="modal-foot">
          {missing.length > 0 && <span className="hint">Required: {missing.map((f) => f.l).join(", ")}</span>}
          <button className="btn btn-gold" disabled={missing.length > 0} onClick={() => onSave(form)}>
            <Check size={14} /> {record ? "Save changes" : "Add to BOB"}
          </button>
        </div>
      </div>
    </div>
  );
}

/* ================= row config ================= */
function rowFor(type, r, data) {
  switch (type) {
    case "customers": return { title: r.name, sub: [r.phone, r.address].filter(Boolean).join(" · ") || r.notes, right: "", pill: r.tags ? { t: "dim", v: r.tags } : null };
    case "jobs": return { title: r.title, sub: cName(data, r.customer_id) + (r.next_action ? " · next: " + r.next_action : ""), right: fmt$(r.amount), pill: { t: toneFor(r.status), v: r.status }, warn: (r.blockers || "").trim() };
    case "invoices": { const st = invStatus(r); return { title: `#${r.invoice_number || "—"} · ${cName(data, r.customer_id)}`, sub: `due ${r.due_date || "—"}` + (r.notes ? " · " + r.notes : ""), right: fmt$(bal(r)) + " due", pill: { t: toneFor(st), v: st } }; }
    case "leads": return { title: r.name, sub: [r.service_needed, r.source].filter(Boolean).join(" · "), right: fmt$(r.estimated_value), pill: { t: toneFor(r.status), v: r.status } };
    case "followups": return { title: cName(data, r.customer_id), sub: r.message, right: r.due_date, pill: { t: toneFor(r.status === "done" ? "done" : r.priority), v: r.status === "done" ? "done" : r.priority } };
    case "memories": return { title: r.title, sub: r.content, right: "", pill: { t: r.importance === "high" ? "gold" : "dim", v: r.category } };
    case "specialists": return { title: r.name, sub: [r.trade, r.next_action].filter(Boolean).join(" · "), right: r.phone || "", pill: { t: toneFor(r.onboarding), v: r.onboarding }, warn: r.profile_status === "incomplete" ? "profile incomplete" : "" };
    default: return { title: r.subject || r.recipient, sub: r.body, right: "", pill: { t: toneFor(r.status), v: r.status } };
  }
}

/* ================= generic list view ================= */
function ListView({ type, data, onAdd, onEdit, onDelete, extraHead, emptyCopy, rowAction }) {
  const rows = data[type];
  return (
    <div>
      <div className="view-head">
        <h2 className="display">{LABELS[type]}</h2>
        <button className="btn btn-gold" onClick={onAdd}><Plus size={14} /> Add</button>
      </div>
      {extraHead}
      {rows.length === 0 ? (
        <Empty title={emptyCopy?.[0] || `No ${LABELS[type].toLowerCase()} yet`} sub={emptyCopy?.[1] || "Add the first one — every record here feeds the briefing and the command router."} action={`Add ${LABELS[type].replace(/s$/, "").toLowerCase()}`} onAction={onAdd} />
      ) : (
        <div className="rows">
          {rows.map((r) => {
            const row = rowFor(type, r, data);
            const actions = rowAction ? [].concat(rowAction(r) || []).filter(Boolean) : [];
            return (
              <div key={r.id} className="row" onClick={() => onEdit(r)}>
                <div className="row-main">
                  <div className="row-title">{row.title} {r.source === "sample" && <span className="sample-tag">sample</span>}</div>
                  {row.sub && <div className="row-sub">{row.sub}</div>}
                  {row.warn && <div className="row-warn"><AlertTriangle size={12} /> {row.warn}</div>}
                </div>
                <div className="row-side">
                  {row.right && <span className="mono row-right">{row.right}</span>}
                  {row.pill && <Pill tone={row.pill.t}>{row.pill.v}</Pill>}
                  {actions.map((a, i) => <button key={i} className={`btn btn-sm ${a.gold ? "btn-gold" : "btn-green"}`} onClick={(e) => { e.stopPropagation(); a.onClick(); }}>{a.label}</button>)}
                  <button className="icon-btn" aria-label={`Delete ${row.title}`} onClick={(e) => { e.stopPropagation(); onDelete(r); }}><Trash2 size={14} /></button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

/* ================= animated numbers ================= */
function useCountUp(target, dur = 950) {
  const [v, setV] = useState(0);
  const prev = useRef(0);
  useEffect(() => {
    const from = prev.current, to = Number(target) || 0;
    prev.current = to;
    if (from === to) { setV(to); return; }
    if (window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches) { setV(to); return; }
    const t0 = performance.now();
    let raf;
    const step = (t) => {
      const p = Math.min(1, (t - t0) / dur);
      const e = 1 - Math.pow(1 - p, 3);
      setV(from + (to - from) * e);
      if (p < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [target]);
  return v;
}
const Count = ({ v, money }) => {
  const n = useCountUp(Number(v) || 0);
  return <>{money ? fmt$(n) : Math.round(n)}</>;
};

/* ================= reactor gauge ================= */
function Gauge({ value, label }) {
  const av = useCountUp(value);
  const r = 44, c = 2 * Math.PI * r, off = c * (1 - Math.min(100, Math.max(0, av)) / 100);
  return (
    <svg viewBox="0 0 110 110" className="gauge" aria-label={label + " " + value}>
      <circle cx="55" cy="55" r={r + 6} className="gauge-ring" />
      <circle cx="55" cy="55" r={r} className="gauge-bg" />
      <circle cx="55" cy="55" r={r} className="gauge-fg" strokeDasharray={c} strokeDashoffset={off} />
      <text x="55" y="54" className="gauge-num">{Math.round(av)}</text>
      <text x="55" y="72" className="gauge-lbl">{label}</text>
    </svg>
  );
}

/* ================= operations globe (hologram) ================= */
const GLOBE_NODES = [
  { x: 122, y: 132 }, { x: 198, y: 150 }, { x: 152, y: 192 }, { x: 186, y: 114 },
  { x: 112, y: 172 }, { x: 208, y: 196 }, { x: 160, y: 96 }, { x: 136, y: 214 }
];
const GLOBE_ARCS = [[0, 3], [1, 5], [2, 6], [4, 7], [0, 6]];
const GLOBE_STARS = Array.from({ length: 40 }, (_, i) => ({ x: ((i * 67) % 314) + 3, y: ((i * 101) % 328) + 3, r: 0.5 + (i % 3) * 0.4, d: (i % 6) * 0.5 }));

function OpsGlobe({ data }) {
  const ar = data.invoices.reduce((s, i) => s + bal(i), 0);
  const pipe = data.leads.filter((l) => !["won", "lost"].includes(l.status)).reduce((s, l) => s + (Number(l.estimated_value) || 0), 0);
  const active = data.jobs.filter((j) => j.status !== "done").length;
  const topAR = data.customers.map((c) => ({ c, owed: data.invoices.filter((i) => i.customer_id === c.id).reduce((s, i) => s + bal(i), 0) })).filter((x) => x.owed > 0).sort((a, b) => b.owed - a.owed).slice(0, 3);
  const nodes = data.customers.slice(0, GLOBE_NODES.length);
  let tIdx = topAR[0] ? nodes.findIndex((n) => n.id === topAR[0].c.id) : -1;
  if (tIdx < 0 && nodes.length) tIdx = 0;
  const tp = tIdx >= 0 ? GLOBE_NODES[tIdx] : null;
  const tLeft = tp && tp.x > 160;
  return (
    <div className="bsec globe-panel">
      <div className="bsec-head"><Compass size={14} /><span>Operations globe — South Florida grid</span></div>
      <div className="globe-wrap">
        <svg viewBox="0 0 320 336" className="globe" aria-label="Operations globe">
          <defs>
            <radialGradient id="gcore" cx="50%" cy="42%" r="62%">
              <stop offset="0%" stopColor="rgba(62,197,240,.20)" />
              <stop offset="70%" stopColor="rgba(62,197,240,.05)" />
              <stop offset="100%" stopColor="rgba(62,197,240,0)" />
            </radialGradient>
            <linearGradient id="gcone" x1="0" y1="1" x2="0" y2="0">
              <stop offset="0" stopColor="rgba(62,197,240,.26)" />
              <stop offset="1" stopColor="rgba(62,197,240,0)" />
            </linearGradient>
          </defs>
          {GLOBE_STARS.map((s, i) => <circle key={i} cx={s.x} cy={s.y} r={s.r} className="star" style={{ animationDelay: s.d + "s" }} />)}
          <path d="M146,316 L174,316 L250,172 L70,172 Z" fill="url(#gcone)" />
          <ellipse cx="160" cy="318" rx="46" ry="8" className="ped" />
          <ellipse cx="160" cy="318" rx="27" ry="4.6" className="ped dim" />
          <ellipse cx="160" cy="318" rx="46" ry="8" className="ped-pulse" />
          <g className="orbit-a"><ellipse cx="160" cy="160" rx="150" ry="54" className="orbit" /></g>
          <ellipse cx="160" cy="160" rx="143" ry="143" className="orbit orbit2" />
          <circle cx="160" cy="160" r="124" className="dring" />
          <circle cx="160" cy="160" r="110" fill="url(#gcore)" />
          <ellipse cx="160" cy="160" rx="110" ry="110" className="wire edge" />
          <ellipse cx="160" cy="104" rx="62" ry="16" className="wire dim" />
          <ellipse cx="160" cy="122" rx="92" ry="26" className="wire dim" />
          <ellipse cx="160" cy="160" rx="110" ry="34" className="wire" />
          <ellipse cx="160" cy="198" rx="92" ry="26" className="wire dim" />
          <ellipse cx="160" cy="216" rx="62" ry="16" className="wire dim" />
          <ellipse cx="160" cy="160" rx="2" ry="110" className="wire dim" />
          <ellipse cx="160" cy="160" rx="110" ry="110" className="wire mer">
            <animate attributeName="rx" values="110;3;110" dur="7s" repeatCount="indefinite" />
          </ellipse>
          <ellipse cx="160" cy="160" rx="78" ry="110" className="wire mer">
            <animate attributeName="rx" values="78;110;3;78" dur="7s" repeatCount="indefinite" />
          </ellipse>
          <ellipse cx="160" cy="160" rx="40" ry="110" className="wire mer dim">
            <animate attributeName="rx" values="40;110;55;3;40" dur="7s" repeatCount="indefinite" />
          </ellipse>
          <line x1="160" y1="54" x2="160" y2="266" className="gsweep" />
          {GLOBE_ARCS.map(([a, b], i) => (nodes[a] && nodes[b]) ? (
            <path key={i} className="arc" style={{ animationDelay: (i * 0.3) + "s" }}
              d={`M${GLOBE_NODES[a].x},${GLOBE_NODES[a].y} Q${(GLOBE_NODES[a].x + GLOBE_NODES[b].x) / 2},${Math.min(GLOBE_NODES[a].y, GLOBE_NODES[b].y) - 44} ${GLOBE_NODES[b].x},${GLOBE_NODES[b].y}`} />
          ) : null)}
          {GLOBE_NODES.map((p, i) => nodes[i] ? (
            <g key={i}>
              <circle cx={p.x} cy={p.y} r="3.2" className="gnode" />
              <circle cx={p.x} cy={p.y} r="3.2" className="gnode-ping" style={{ animationDelay: (i * 0.45) + "s" }} />
            </g>
          ) : null)}
          {tp && (
            <g>
              <g className="target" transform={`translate(${tp.x},${tp.y})`}>
                <path d="M-9,-5 L-9,-9 L-5,-9 M5,-9 L9,-9 L9,-5 M9,5 L9,9 L5,9 M-5,9 L-9,9 L-9,5" />
              </g>
              <line x1={tp.x + (tLeft ? -10 : 10)} y1={tp.y - 10} x2={tp.x + (tLeft ? -34 : 34)} y2={tp.y - 26} className="tlead" />
              <text x={tp.x + (tLeft ? -37 : 37)} y={tp.y - 28} textAnchor={tLeft ? "end" : "start"} className="tlabel">
                {topAR[0] ? `${topAR[0].c.name.slice(0, 14).toUpperCase()} · ${fmt$(topAR[0].owed)}` : "PRIMARY NODE"}
              </text>
            </g>
          )}
          <circle r="3.2" className="gsat">
            <animateMotion dur="10s" repeatCount="indefinite" path="M 10 160 a 150 54 0 1 0 300 0 a 150 54 0 1 0 -300 0" />
          </circle>
          <circle r="2.6" className="gsat2">
            <animateMotion dur="15s" repeatCount="indefinite" path="M 17 160 a 143 143 0 1 1 286 0 a 143 143 0 1 1 -286 0" />
          </circle>
        </svg>
        <div className="globe-stats mono">
          <div className="gs-line"><span>NODES</span><span><Count v={data.customers.length} /></span></div>
          <div className="gs-line"><span>OPEN OPS</span><span><Count v={active} /></span></div>
          <div className="gs-line"><span>OPEN AR</span><span><Count money v={ar} /></span></div>
          <div className="gs-line"><span>PIPELINE</span><span><Count money v={pipe} /></span></div>
          <div className="gs-div" />
          <div className="gs-sub">TOP AR SIGNALS — TARGET LOCKED</div>
          {topAR.length === 0 ? <div className="gs-line"><span>ALL CLEAR</span><span>✓</span></div> : topAR.map((x) => (
            <div key={x.c.id} className="gs-line gold"><span>{x.c.name.slice(0, 18).toUpperCase()}</span><span>{fmt$(x.owed)}</span></div>
          ))}
        </div>
      </div>
    </div>
  );
}

/* ================= ops ticker ================= */
function Ticker({ data }) {
  const items = [];
  data.invoices.filter((i) => bal(i) > 0).forEach((i) => items.push(`INV ${i.invoice_number || "—"} · ${cName(data, i.customer_id).toUpperCase()} · ${fmt$(bal(i))} OPEN`));
  data.leads.filter((l) => !["won", "lost"].includes(l.status) && Number(l.estimated_value) > 0).forEach((l) => items.push(`EST · ${l.name.toUpperCase()} · ${fmt$(l.estimated_value)} PIPELINE`));
  data.jobs.filter((j) => j.status === "active").forEach((j) => items.push(`OP ACTIVE · ${j.title.slice(0, 34).toUpperCase()}`));
  buildHealth(data).slice(0, 3).forEach((h) => items.push(`⚠ ${h.label.toUpperCase()}`));
  if (!items.length) return null;
  const line = items.join("   ▸   ");
  return (
    <div className="ticker">
      <div className="ticker-inner" style={{ animationDuration: Math.max(24, Math.round(line.length / 5)) + "s" }}>
        {line}   ▸   {line}   ▸&nbsp;
      </div>
    </div>
  );
}

/* ================= AI morning report ================= */
function MorningReport({ data, update }) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [copied, setCopied] = useState(false);
  const rep = data.meta && data.meta.report;
  const fresh = rep && rep.date === todayStr();
  const copyRep = async () => { try { await navigator.clipboard.writeText(rep.text); setCopied(true); setTimeout(() => setCopied(false), 1500); } catch (e) { } };
  const gen = async () => {
    setBusy(true); setErr("");
    try {
      const res = await fetch("https://api.anthropic.com/v1/messages", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          model: "claude-sonnet-4-20250514", max_tokens: 1000,
          messages: [{ role: "user", content: `You are BOB, the business operating brain for Lenier "Lenny" Reynoso (Lenny's Drywall Service LLC + Rent A Trade, South Florida). Write Lenny's executive morning report as plain conversational text — short paragraphs, no markdown headers, no bullets, direct operator voice. Cover in this order: cash position and the exact collection order with amounts and one-line reasoning per name; the estimate pipeline — which to chase first and what the ask is; job risks and blockers; one Rent A Trade action. End with exactly three numbered moves to make first today. Ground EVERYTHING only in the data below — never invent names or numbers; if something is missing (like due dates), say so once, briefly.\n\nBUSINESS DATA:\n${snapshot(data)}` }]
        })
      });
      const d2 = await res.json();
      const text = (d2.content || []).map((c) => c.text || "").join("").trim();
      if (!text) throw new Error("empty");
      update((d) => ({ ...d, meta: { ...(d.meta || {}), report: { date: todayStr(), text } } }));
    } catch (e) { setErr("Report engine hit an error — try again in a moment."); }
    setBusy(false);
  };
  return (
    <div className="bsec report-panel">
      <div className="bsec-head"><Sparkles size={14} /><span>AI morning report</span>
        {fresh && <button className="chip report-copy" onClick={copyRep}>{copied ? "Copied!" : "Copy"}</button>}
        <button className="chip chip-gold report-btn" onClick={gen} disabled={busy}>{busy ? "Analyzing…" : fresh ? "Regenerate" : "Generate today's report"}</button>
      </div>
      {fresh ? <div className="report-body">{rep.text}</div> : <div className="row-sub">{busy ? "BOB is reading every record in the business…" : "One tap — BOB reads the entire business graph and writes today's CEO report."}{err ? " " + err : ""}</div>}
    </div>
  );
}

/* ================= briefing view ================= */
function Briefing({ data, go, run, update, loadSample, loadReal, hasSample, clearSample }) {
  const b = buildBriefing(data);
  const totalRecords = Object.values(data).reduce((s, a) => s + a.length, 0);
  const hour = new Date().getHours();
  const greet = hour < 12 ? "Good morning" : hour < 18 ? "Good afternoon" : "Good evening";

  if (totalRecords === 0)
    return (
      <div>
        <h1 className="display brief-greet">{greet}, Lenny.</h1>
        <p className="brief-sub">BOB's engine is live but the tank is empty. Feed it real records — or load sample data to test-drive the briefing, command router, and outbox first.</p>
        <div className="btn-row">
          <button className="btn btn-gold" onClick={loadReal}><Database size={14} /> Load Lenny's real data (JARVIS brief)</button>
          <button className="btn" onClick={loadSample}><Sparkles size={14} /> Load sample data</button>
          <button className="btn" onClick={() => go("customers")}><Plus size={14} /> Start manually</button>
        </div>
      </div>
    );

  const Section = ({ icon, title, tone, children, onClick }) => (
    <div className={`bsec bsec-${tone || "dim"}`} onClick={onClick} style={onClick ? { cursor: "pointer" } : {}}>
      <div className="bsec-head">{icon}<span>{title}</span>{onClick && <ChevronRight size={14} className="bsec-go" />}</div>
      {children}
    </div>
  );
  const Line = ({ l, r }) => <div className="bline"><span>{l}</span><span className="mono">{r}</span></div>;

  return (
    <div>
      <div className="hud mono">
        <span className="hud-tag">◤ BOB OS</span>
        <span>{todayStr()}</span>
        <span>AR {fmt$(data.invoices.reduce((s, i) => s + bal(i), 0))}</span>
        <span>PIPE {fmt$(data.leads.filter((l) => !["won", "lost"].includes(l.status)).reduce((s, l) => s + (Number(l.estimated_value) || 0), 0))}</span>
        <span>JOBS {b.active.length}</span>
        <span className="hud-cursor">▮</span>
      </div>
      <h1 className="display brief-greet">{greet}, Lenny. Here's what needs attention.</h1>
      <div className="chips">
        {["Who owes me money", "What is blocked", "Which leads are worth the most", "Customers with overdue invoices"].map((c) => (
          <button key={c} className="chip" onClick={() => run(c)}>{c}</button>
        ))}
      </div>
      <MorningReport data={data} update={update} />
      <Ticker data={data} />
      <OpsGlobe data={data} />
      {hasSample && <div className="sample-banner">Sample data is loaded so you can test the engine. <button onClick={clearSample}>Clear it</button> when you're ready for real records.</div>}

      <div className="focus-card">
        <div className="focus-label">Recommended focus</div>
        {b.focus.map((f, i) => <div key={i} className="focus-line"><span className="focus-num mono">{i + 1}</span>{f}</div>)}
      </div>

      {buildInsights(data).length > 0 && (
        <div className="bsec bsec-cyan" style={{ marginBottom: 20 }}>
          <div className="bsec-head"><Sparkles size={14} /><span>Operator insights — gaps BOB sees across the graph</span></div>
          {buildInsights(data).map((t, i) => <div key={i} className="bline"><span>{t}</span></div>)}
        </div>
      )}

      <div className="bgrid">
        <div className="bsec core-panel">
          <div className="bsec-head"><Compass size={14} /><span>System core</span></div>
          <div className="core-row">
            <div className="core-gauge-wrap"><Gauge value={readiness(data).score} label="READINESS" /></div>
            <div className="core-stats">
              <div className="bline"><span>Open AR</span><span className="mono"><Count money v={data.invoices.reduce((s, i) => s + bal(i), 0)} /></span></div>
              <div className="bline"><span>Pipeline</span><span className="mono"><Count money v={data.leads.filter((l) => !["won", "lost"].includes(l.status)).reduce((s, l) => s + (Number(l.estimated_value) || 0), 0)} /></span></div>
              <div className="bline"><span>Active jobs</span><span className="mono"><Count v={b.active.length} /></span></div>
              <div className="bline"><span>Data flags</span><span className="mono"><Count v={buildHealth(data).length} /></span></div>
            </div>
          </div>
        </div>
        <Section icon={<FileText size={14} />} title="Cash" tone={b.overdueTotal ? "red" : "green"} onClick={() => go("invoices")}>
          <Line l="Overdue" r={`${fmt$(b.overdueTotal)} · ${b.overdue.length} inv`} />
          <Line l="Expected (7 days)" r={fmt$(b.dueSoonTotal)} />
          {b.overdue.slice(0, 2).map((i) => <Line key={i.id} l={cName(data, i.customer_id)} r={fmt$(bal(i)) + " overdue"} />)}
        </Section>
        <Section icon={<Hammer size={14} />} title="Jobs" tone={b.blockers.length ? "red" : "cyan"} onClick={() => go("jobs")}>
          <Line l="Active" r={b.active.length} />
          <Line l="At risk / blocked" r={b.atRisk.length} />
          {b.blockers.slice(0, 2).map((j) => <Line key={j.id} l={j.title.slice(0, 28)} r="blocked" />)}
        </Section>
        <Section icon={<Target size={14} />} title="Leads & follow-ups" tone={b.fupsDue.length ? "gold" : "dim"} onClick={() => go("leads")}>
          <Line l="New leads" r={b.newLeads.length} />
          <Line l="Follow-ups due" r={b.fupsDue.length + b.leadFups.length} />
          <Line l="Pipeline value" r={fmt$(data.leads.filter((l) => !["won", "lost"].includes(l.status)).reduce((s, l) => s + (Number(l.estimated_value) || 0), 0))} />
        </Section>
        <Section icon={<Building2 size={14} />} title="Rent A Trade" tone={b.ratNeeds.length ? "gold" : "dim"} onClick={() => go("specialists")}>
          <Line l="Specialists tracked" r={data.specialists.length} />
          <Line l="Need action" r={b.ratNeeds.length} />
          {b.ratNeeds.slice(0, 2).map((s) => <Line key={s.id} l={s.name} r={s.onboarding} />)}
        </Section>
        <Section icon={<Send size={14} />} title="Drafts awaiting approval" tone={b.drafts.length ? "gold" : "dim"} onClick={() => go("approvals")}>
          <Line l="Pending" r={b.drafts.length} />
          {b.drafts.slice(0, 2).map((a) => <Line key={a.id} l={a.recipient.split(" (")[0]} r={a.type} />)}
        </Section>
        <Section icon={<AlertTriangle size={14} />} title="Blockers" tone={b.blockers.length ? "red" : "green"} onClick={() => go("jobs")}>
          {b.blockers.length === 0 ? <Line l="None" r="✓" /> : b.blockers.slice(0, 3).map((j) => <Line key={j.id} l={j.blockers.slice(0, 30)} r={j.title.slice(0, 16)} />)}
        </Section>
      </div>

      {(() => {
        const aging = { "Current": 0, "1–30 late": 0, "31–60 late": 0, "60+ late": 0 };
        data.invoices.forEach((i) => {
          const v = bal(i); if (v <= 0) return;
          const t = i.due_date ? daysSince(i.due_date) : 0;
          if (!t || t <= 0) aging["Current"] += v;
          else if (t <= 30) aging["1–30 late"] += v;
          else if (t <= 60) aging["31–60 late"] += v;
          else aging["60+ late"] += v;
        });
        const pipe = {};
        data.leads.filter((l) => !["won", "lost"].includes(l.status)).forEach((l) => { pipe[l.status] = (pipe[l.status] || 0) + (Number(l.estimated_value) || 0); });
        const hasAR = Object.values(aging).some((v) => v > 0);
        if (!hasAR && !Object.keys(pipe).length) return null;
        const maxA = Math.max(1, ...Object.values(aging));
        const maxP = Math.max(1, ...Object.values(pipe));
        const tones = ["green", "gold", "red", "red"];
        return (
          <div className="bgrid" style={{ marginTop: 12 }}>
            <div className="bsec">
              <div className="bsec-head"><FileText size={14} /><span>Receivables aging</span></div>
              {Object.entries(aging).map(([k, v], i) => (
                <div key={k} className="bar-row">
                  <span className="bar-label">{k}</span>
                  <div className="bar-track"><div className={`bar-fill bar-${tones[i]}`} style={{ width: (v / maxA * 100) + "%" }} /></div>
                  <span className="mono bar-val">{fmt$(v)}</span>
                </div>
              ))}
            </div>
            <div className="bsec">
              <div className="bsec-head"><Target size={14} /><span>Pipeline value by stage</span></div>
              {Object.keys(pipe).length === 0 ? <div className="row-sub">No open leads in the pipeline.</div> : Object.entries(pipe).map(([k, v]) => (
                <div key={k} className="bar-row">
                  <span className="bar-label">{k}</span>
                  <div className="bar-track"><div className="bar-fill bar-cyan" style={{ width: (v / maxP * 100) + "%" }} /></div>
                  <span className="mono bar-val">{fmt$(v)}</span>
                </div>
              ))}
            </div>
          </div>
        );
      })()}

      <div className="dos-block" style={{ marginTop: 20 }}>
        <div className="ob-label">Business history — recent</div>
        <div className="tl">
          {buildTimeline(data).slice(0, 10).map((e, i) => <div key={i} className="tl-item"><span className="mono tl-date">{e.date}</span><span>{e.label}{e.who ? " · " + e.who : ""}</span></div>)}
        </div>
      </div>
    </div>
  );
}

/* ================= command view ================= */
function CommandView({ feed, go }) {
  return (
    <div>
      <div className="view-head"><h2 className="display">Command</h2></div>
      {feed.length === 0 ? (
        <Empty title="The router is listening" sub={'Type a command in the gold bar above. Try "what needs attention today" or "show overdue invoices" or "draft follow-up for Marcus".'} />
      ) : (
        <div className="feed">
          {[...feed].reverse().map((e, i) => (
            <div key={i} className="feed-item">
              <div className="feed-q mono">&gt; {e.q}</div>
              <div className="feed-a">
                <p>{e.res.text}</p>
                {e.res.items && (
                  <div className="feed-items">
                    {e.res.items.map((it, j) => (
                      <div key={j} className="feed-row">
                        <div><div className="row-title">{it.title}</div>{it.sub && <div className="row-sub">{it.sub}</div>}</div>
                        {it.right && <span className="mono row-right">{it.right}</span>}
                      </div>
                    ))}
                  </div>
                )}
                {e.res.goto && <button className="btn btn-sm" onClick={() => go(e.res.goto)}>Open {LABELS[e.res.goto] || e.res.goto} <ChevronRight size={12} /></button>}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

/* ================= outbox view ================= */
function Outbox({ data, update, onAdd }) {
  const [copied, setCopied] = useState("");
  const setStatus = (id, status) => update((d) => ({ ...d, approvals: d.approvals.map((a) => a.id === id ? { ...a, status } : a) }));
  const copy = async (a) => {
    try { await navigator.clipboard.writeText(a.body); setCopied(a.id); setTimeout(() => setCopied(""), 1500); } catch (e) {}
  };
  const groups = [["pending", "Waiting for your approval"], ["approved", "Approved — ready to send manually"], ["rejected", "Rejected"]];
  return (
    <div>
      <div className="view-head">
        <h2 className="display">Approval Outbox</h2>
        <button className="btn btn-gold" onClick={onAdd}><Plus size={14} /> New draft</button>
      </div>
      <div className="honesty">BOB never sends anything itself. Approve a draft, then copy it into your own text or email app.</div>
      {data.approvals.length === 0 && <Empty title="Outbox is empty" sub={'Ask BOB to "draft follow-up for [customer]" and the draft lands here for your sign-off.'} />}
      {groups.map(([st, label]) => {
        const items = data.approvals.filter((a) => a.status === st);
        if (!items.length) return null;
        return (
          <div key={st} className="ob-group">
            <div className="ob-label">{label}</div>
            {items.map((a) => (
              <div key={a.id} className="ob-card">
                <div className="ob-top">
                  <div>
                    <div className="row-title">{a.subject || "(no subject)"} <Pill tone={toneFor(a.type)}>{a.type}</Pill></div>
                    <div className="row-sub">To: {a.recipient}</div>
                  </div>
                  <Pill tone={toneFor(a.status)}>{a.status}</Pill>
                </div>
                <div className="ob-body">{a.body}</div>
                <div className="btn-row">
                  {st === "pending" && <>
                    <button className="btn btn-green btn-sm" onClick={() => setStatus(a.id, "approved")}><Check size={13} /> Approve</button>
                    <button className="btn btn-sm" onClick={() => setStatus(a.id, "rejected")}><X size={13} /> Reject</button>
                  </>}
                  {st === "approved" && <>
                    <button className="btn btn-sm" onClick={() => copy(a)}><Copy size={13} /> {copied === a.id ? "Copied!" : "Copy message"}</button>
                    {(() => {
                      const phone = digits((String(a.recipient || "").match(/\(([^)]+)\)/) || [])[1] || "");
                      const cust = data.customers.find((x) => x.id === a.related_id) || data.customers.find((x) => normName(x.name) && String(a.recipient || "").toLowerCase().includes(normName(x.name)));
                      if (a.type === "email" && (cust?.email)) return <a className="btn btn-gold btn-sm" href={`mailto:${cust.email}?subject=${encodeURIComponent(a.subject || "")}&body=${encodeURIComponent(a.body || "")}`}><Send size={13} /> Open in email</a>;
                      const ph = phone || digits(cust?.phone || "");
                      if (ph.length >= 7) return <a className="btn btn-gold btn-sm" href={`sms:${ph}?&body=${encodeURIComponent(a.body || "")}`}><Send size={13} /> Open in Messages</a>;
                      return null;
                    })()}
                  </>}
                  <button className="icon-btn" onClick={() => update((d) => ({ ...d, approvals: d.approvals.filter((x) => x.id !== a.id) }))}><Trash2 size={13} /></button>
                </div>
              </div>
            ))}
          </div>
        );
      })}
    </div>
  );
}

/* ================= strategy view (live AI) ================= */
function StrategyView({ data }) {
  const [msgs, setMsgs] = useState([]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const endRef = useRef(null);
  useEffect(() => { endRef.current?.scrollIntoView({ behavior: "smooth" }); }, [msgs, busy]);

  const send = async () => {
    const q = input.trim();
    if (!q || busy) return;
    const next = [...msgs, { role: "user", content: q }];
    setMsgs(next); setInput(""); setBusy(true);
    try {
      const preamble = `You are BOB's strategy module — strategic advisor to Lenier "Lenny" Reynoso, owner of Lenny's Drywall Service LLC (South Florida drywall contractor) and Rent A Trade (specialist marketplace, "Connecting People To People"). Answer like a sharp, direct business operator: plain conversational text, no markdown headers or bullet lists, concise, honest, and willing to challenge weak ideas — that's your job. Ground everything in the business data below. Never invent customers or numbers. If the data can't answer something, say what's missing and what Lenny should track to fix that.\n\nBUSINESS DATA:\n${snapshot(data)}\n\n`;
      const messages = next.map((m, i) => i === 0 ? { role: "user", content: preamble + m.content } : m);
      const res = await fetch("https://api.anthropic.com/v1/messages", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ model: "claude-sonnet-4-20250514", max_tokens: 1000, messages })
      });
      const d = await res.json();
      const text = (d.content || []).map((c) => c.text || "").join("").trim();
      setMsgs((m) => [...m, { role: "assistant", content: text || "No answer came back — try again." }]);
    } catch (e) {
      setMsgs((m) => [...m, { role: "assistant", content: "Strategy engine hit an error. Try again in a moment." }]);
    }
    setBusy(false);
  };

  return (
    <div>
      <div className="view-head"><h2 className="display">Strategy</h2></div>
      <div className="honesty">Live AI module. Answers are grounded only in the data you've fed BOB — thin data means thin strategy, so keep the engine fed.</div>
      {msgs.length === 0 && <Empty title="Think out loud" sub={'Ask things like "what has the highest ROI right now", "what should I delegate this week", or "based on everything in the system, where am I bleeding time or money".'} />}
      <div className="chat">
        {msgs.map((m, i) => <div key={i} className={`msg ${m.role === "user" ? "msg-u" : "msg-b"}`}>{m.content}</div>)}
        {busy && <div className="msg msg-b dim-italic">BOB is thinking…</div>}
        <div ref={endRef} />
      </div>
      <div className="chat-bar">
        <input value={input} onChange={(e) => setInput(e.target.value)} onKeyDown={(e) => e.key === "Enter" && send()} placeholder="Ask BOB to think with you…" />
        <button className="btn btn-gold btn-sm" onClick={send} disabled={busy}>{busy ? "…" : "Send"}</button>
      </div>
    </div>
  );
}

/* ================= customer dossier (business graph view) ================= */
function MiniRow({ title, sub, right, pill, onClick }) {
  return (
    <div className="row" onClick={onClick} style={onClick ? {} : { cursor: "default" }}>
      <div className="row-main">
        <div className="row-title">{title}</div>
        {sub && <div className="row-sub">{sub}</div>}
      </div>
      <div className="row-side">
        {right && <span className="mono row-right">{right}</span>}
        {pill && <Pill tone={pill.t}>{pill.v}</Pill>}
      </div>
    </div>
  );
}

function Dossier({ id, data, go, onEdit, onDraft }) {
  const c = data.customers.find((x) => x.id === id);
  if (!c) return <Empty title="Customer not found" sub="They may have been deleted." />;
  const jobs = data.jobs.filter((j) => j.customer_id === id);
  const invs = data.invoices.filter((i) => i.customer_id === id);
  const fups = data.followups.filter((f) => f.customer_id === id);
  const drafts = data.approvals.filter((a) => a.related_id === id);
  const mems = relatedMemories(data, c.name);
  const owed = invs.reduce((s, i) => s + bal(i), 0);
  const risk = custRisk(data, c);
  const tl = buildTimeline(data, id);
  const touch = daysSince(lastTouch(data, id));

  const Block = ({ title, children, count }) => (
    <div className="dos-block">
      <div className="ob-label">{title}{typeof count === "number" ? ` · ${count}` : ""}</div>
      {children}
    </div>
  );

  return (
    <div>
      <button className="btn btn-sm" onClick={() => go("customers")}>← Customers</button>
      <div className="dos-head">
        <div>
          <h1 className="display dos-name">{c.name} <Pill tone={toneFor(risk.level)}>{risk.level}{risk.why ? " — " + risk.why : ""}</Pill></h1>
          <div className="row-sub">
            {c.phone && <a className="clink" href={`tel:${digits(c.phone)}`}>{c.phone}</a>}
            {c.phone && (c.email || c.address) ? " · " : ""}
            {c.email && <a className="clink" href={`mailto:${c.email}`}>{c.email}</a>}
            {c.email && c.address ? " · " : ""}
            {c.address || ""}
            {!c.phone && !c.email && !c.address ? "No contact info on file" : ""}
          </div>
          <div className="row-sub">{jobs.length} job{jobs.length !== 1 ? "s" : ""} · {fmt$(owed)} outstanding · last activity {touch === null ? "—" : touch === 0 ? "today" : touch + " days ago"}{c.tags ? " · " + c.tags : ""}</div>
        </div>
        <div className="btn-row">
          <button className="btn btn-gold btn-sm" onClick={() => onDraft(c)}><Send size={13} /> Draft follow-up</button>
          <button className="btn btn-sm" onClick={() => onEdit(c)}><Pencil size={13} /> Edit</button>
        </div>
      </div>

      {mems.length > 0 && (
        <div className="focus-card">
          <div className="focus-label">What BOB remembers</div>
          {mems.map((m) => <div key={m.id} className="focus-line"><span className="focus-num mono">●</span>{m.content}</div>)}
        </div>
      )}
      {c.notes && <div className="honesty">Notes: {c.notes}</div>}

      <Block title="Jobs" count={jobs.length}>
        {jobs.length === 0 ? <div className="row-sub">No jobs yet.</div> : <div className="rows">{jobs.map((j) => <MiniRow key={j.id} title={j.title} sub={(j.blockers || "").trim() ? "⚠ " + j.blockers : j.next_action || j.scope} right={fmt$(j.amount)} pill={{ t: toneFor(j.status), v: j.status }} onClick={() => go("jobs")} />)}</div>}
      </Block>
      <Block title="Invoices" count={invs.length}>
        {invs.length === 0 ? <div className="row-sub">No invoices yet.</div> : <div className="rows">{invs.map((i) => { const st = invStatus(i); return <MiniRow key={i.id} title={`#${i.invoice_number || "—"} · ${fmt$(i.amount)}`} sub={`due ${i.due_date || "—"}`} right={fmt$(bal(i)) + " open"} pill={{ t: toneFor(st), v: st }} onClick={() => go("invoices")} />; })}</div>}
      </Block>
      <Block title="Follow-ups" count={fups.length}>
        {fups.length === 0 ? <div className="row-sub">{owed > 0 ? "⚠ Money is owed and nothing is scheduled to chase it." : "None scheduled."}</div> : <div className="rows">{fups.map((f) => <MiniRow key={f.id} title={f.message} sub={"due " + (f.due_date || "—")} pill={{ t: toneFor(f.status === "done" ? "done" : f.priority), v: f.status === "done" ? "done" : f.priority }} onClick={() => go("followups")} />)}</div>}
      </Block>
      <Block title="Drafts" count={drafts.length}>
        {drafts.length === 0 ? <div className="row-sub">No drafts for this customer.</div> : <div className="rows">{drafts.map((a) => <MiniRow key={a.id} title={a.subject || a.type} sub={a.body} pill={{ t: toneFor(a.status), v: a.status }} onClick={() => go("approvals")} />)}</div>}
      </Block>
      <Block title="Timeline" count={tl.length}>
        <div className="tl">
          {tl.map((e, i) => <div key={i} className="tl-item"><span className="mono tl-date">{e.date}</span><span>{e.label}</span></div>)}
        </div>
      </Block>
    </div>
  );
}

/* ================= data intake layer ================= */
const IMPORT_TARGETS = {
  customers: { fields: ["external_id", "name", "phone", "email", "address", "tags", "notes"], req: ["name"] },
  leads: { fields: ["external_id", "name", "source", "phone", "email", "service_needed", "estimated_value", "next_follow_up", "notes"], req: ["name"] },
  jobs: { fields: ["external_id", "title", "address", "scope", "status", "start_date", "due_date", "crew", "amount", "payment_status", "next_action"], req: ["title"], link: true },
  invoices: { fields: ["external_id", "invoice_number", "amount", "amount_paid", "due_date", "notes"], req: ["amount"], link: true }
};
const LINK_FIELDS = ["customer_name", "customer_email", "customer_phone"];
const SYN = {
  external_id: ["id", "customer id", "job id", "invoice id", "hcp id", "external id", "uuid"],
  name: ["name", "customer name", "full name", "display name", "client name", "customer", "client"],
  phone: ["phone", "mobile phone", "mobile", "phone number", "home phone", "cell"],
  email: ["email", "email address", "e-mail"],
  address: ["full address", "address", "service address", "billing address", "street"],
  notes: ["notes", "note", "memo", "comments"],
  tags: ["tags", "tag", "labels"],
  title: ["job name", "job description", "title", "description", "job", "work"],
  scope: ["scope", "line items", "details"],
  status: ["job status", "status", "stage"],
  start_date: ["start date", "scheduled date", "scheduled", "start", "created date"],
  due_date: ["due date", "end date", "due", "finish date"],
  crew: ["crew", "assigned to", "employee", "technician", "tech"],
  amount: ["amount", "total", "job total", "invoice total", "amount due", "subtotal", "price"],
  amount_paid: ["amount paid", "paid amount", "payments", "paid"],
  payment_status: ["payment status", "paid status"],
  invoice_number: ["invoice number", "invoice #", "invoice", "inv #"],
  estimated_value: ["estimated value", "estimate", "value", "amount"],
  source: ["lead source", "source", "referral"],
  service_needed: ["service needed", "job type", "service", "work type"],
  next_follow_up: ["next follow up", "follow up date", "follow-up date", "follow up"],
  next_action: ["next action", "next step"],
  customer_name: ["customer name", "customer", "client name", "client", "full name", "name"],
  customer_email: ["customer email", "client email", "email"],
  customer_phone: ["customer phone", "client phone", "mobile phone", "phone"]
};
const digits = (s) => String(s || "").replace(/\D/g, "");
const download = (name, content, type) => {
  const b = new Blob([content], { type });
  const u = URL.createObjectURL(b);
  const a = document.createElement("a");
  a.href = u; a.download = name; a.click();
  URL.revokeObjectURL(u);
};
const normName = (s) => String(s || "").toLowerCase().replace(/[^a-z ]/g, "").replace(/\s+/g, " ").trim();
function matchCustomer(d, name, email, phone) {
  const e = String(email || "").toLowerCase().trim(), p = digits(phone), n = normName(name);
  return d.customers.find((c) =>
    (e && String(c.email || "").toLowerCase().trim() === e) ||
    (p && p.length >= 7 && digits(c.phone) === p) ||
    (n && normName(c.name) === n)
  ) || null;
}
function parseDateAny(v) {
  v = String(v || "").trim(); if (!v) return "";
  if (/^\d{4}-\d{2}-\d{2}/.test(v)) return v.slice(0, 10);
  const m = v.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{2,4})/);
  if (m) { const y = m[3].length === 2 ? "20" + m[3] : m[3]; return `${y}-${String(m[1]).padStart(2, "0")}-${String(m[2]).padStart(2, "0")}`; }
  const dd = new Date(v); return isNaN(dd) ? "" : dd.toISOString().slice(0, 10);
}
const normJobStatus = (v) => { const s = String(v || "").toLowerCase(); if (/complete|done|finish|closed/.test(s)) return "done"; if (/progress|active|started/.test(s)) return "active"; if (/hold|cancel|pause/.test(s)) return "on hold"; if (/schedul|pending|upcoming/.test(s)) return "scheduled"; return ""; };
const normPay = (v) => { const s = String(v || "").toLowerCase(); if (/paid in full|^paid/.test(s)) return "paid"; if (/partial/.test(s)) return "partial"; if (s) return "unpaid"; return ""; };

function guessMapping(target, headers) {
  const T = IMPORT_TARGETS[target];
  const fields = [...T.fields, ...(T.link ? LINK_FIELDS : [])];
  const lc = headers.map((h) => String(h).toLowerCase().trim());
  const map = {};
  fields.forEach((f) => {
    const syns = SYN[f] || [f.replace(/_/g, " ")];
    let idx = -1;
    for (const s of syns) { idx = lc.findIndex((h) => h === s); if (idx > -1) break; }
    if (idx < 0) for (const s of syns) { if (s.length > 3) { idx = lc.findIndex((h) => h.includes(s)); if (idx > -1) break; } }
    map[f] = idx > -1 ? headers[idx] : "";
  });
  return map;
}

function mapRows(target, csv, mapping, d) {
  const T = IMPORT_TARGETS[target];
  const moneyF = ["amount", "amount_paid", "estimated_value"], dateF = ["start_date", "due_date", "next_follow_up"];
  return csv.rows.map((raw) => {
    const r = {};
    Object.entries(mapping).forEach(([f, h]) => { if (h) r[f] = String(raw[h] ?? "").trim(); });
    moneyF.forEach((f) => { if (r[f] !== undefined && r[f] !== "") { const n = Number(String(r[f]).replace(/[$,\s]/g, "")); r[f] = isNaN(n) ? "" : n; } });
    dateF.forEach((f) => { if (r[f]) r[f] = parseDateAny(r[f]); });
    if (target === "jobs") { if (r.status) r.status = normJobStatus(r.status) || "scheduled"; if (r.payment_status) r.payment_status = normPay(r.payment_status); }
    const errors = [], warns = [];
    T.req.forEach((f) => { if (r[f] !== 0 && !String(r[f] ?? "").trim()) errors.push("missing " + f.replace(/_/g, " ")); });
    if (T.link && !r.customer_name && !r.customer_email && !r.customer_phone) warns.push("no customer column mapped — will import unlinked");
    let dup = false;
    if (target === "customers" || target === "leads") {
      dup = !!matchCustomer(d, r.name, r.email, r.phone) || (!!r.external_id && d[target].some((x) => x.external_id && x.external_id === r.external_id));
    } else if (r.external_id) dup = d[target].some((x) => x.external_id && x.external_id === r.external_id);
    if (dup) warns.push("looks like a record BOB already has");
    return { ...r, __errors: errors, __warns: warns, __dup: dup };
  });
}

function commitImport(d, target, rows, opts) {
  const res = { created: 0, linked: 0, autoCustomers: 0, skippedDup: 0, unlinked: 0, skippedErr: 0 };
  const next = { ...d, [target]: [...d[target]], customers: target === "customers" ? [...d.customers] : [...d.customers] };
  rows.forEach((r) => {
    if (r.__errors.length) { res.skippedErr++; return; }
    if (r.__dup && !opts.allowDup) { res.skippedDup++; return; }
    const rec = { id: uid(), source: "imported", created_at: todayStr() };
    IMPORT_TARGETS[target].fields.forEach((f) => { if (r[f] !== undefined && r[f] !== "") rec[f] = r[f]; });
    if (IMPORT_TARGETS[target].link) {
      const m = matchCustomer(next, r.customer_name, r.customer_email, r.customer_phone);
      if (m) { rec.customer_id = m.id; res.linked++; }
      else if (r.customer_name && opts.autoCreate) {
        const c = { id: uid(), name: r.customer_name, phone: r.customer_phone || "", email: r.customer_email || "", source: "imported", created_at: todayStr() };
        next.customers.unshift(c); rec.customer_id = c.id; res.autoCustomers++; res.linked++;
      } else { rec.unlinked_name = r.customer_name || ""; rec.unlinked_email = r.customer_email || ""; rec.unlinked_phone = r.customer_phone || ""; res.unlinked++; }
    }
    if (target === "jobs" && !rec.status) rec.status = "scheduled";
    if (target === "jobs" && !rec.payment_status) rec.payment_status = "unpaid";
    if (target === "invoices" && !rec.status) rec.status = "sent";
    if (target === "leads" && !rec.status) rec.status = "new";
    next[target].unshift(rec); res.created++;
  });
  return { next, res };
}

function runRelationshipBuilder(d) {
  let linked = 0;
  const next = { ...d };
  ["jobs", "invoices", "followups"].forEach((k) => {
    next[k] = d[k].map((r) => {
      if (r.customer_id) return r;
      const m = matchCustomer(d, r.unlinked_name, r.unlinked_email, r.unlinked_phone) ||
        (r.address && d.customers.find((c) => c.address && normName(c.address) && normName(c.address) === normName(r.address))) || null;
      if (m) { linked++; return { ...r, customer_id: m.id, updated_at: todayStr() }; }
      return r;
    });
  });
  return { next, linked };
}

function buildHealth(d) {
  const issues = [];
  const noContact = d.customers.filter((c) => !(c.phone || c.email));
  if (noContact.length) issues.push({ label: `${noContact.length} customer${noContact.length > 1 ? "s" : ""} with no phone or email`, goto: "customers" });
  const uInv = d.invoices.filter((i) => !i.customer_id);
  if (uInv.length) issues.push({ label: `${uInv.length} invoice${uInv.length > 1 ? "s" : ""} not linked to a customer`, goto: "invoices" });
  const uJob = d.jobs.filter((j) => !j.customer_id);
  if (uJob.length) issues.push({ label: `${uJob.length} job${uJob.length > 1 ? "s" : ""} not linked to a customer`, goto: "jobs" });
  const uFup = d.followups.filter((f) => !f.customer_id);
  if (uFup.length) issues.push({ label: `${uFup.length} follow-up${uFup.length > 1 ? "s" : ""} with no owner`, goto: "followups" });
  const seen = {}, dups = new Set();
  d.customers.forEach((c) => {
    [["n", normName(c.name)], ["p", digits(c.phone)], ["e", String(c.email || "").toLowerCase().trim()]].forEach(([pre, v]) => {
      if (!v || (pre === "p" && v.length < 7)) return;
      const k = pre + ":" + v;
      if (seen[k] && seen[k] !== c.id) dups.add(c.name);
      seen[k] = seen[k] || c.id;
    });
  });
  if (dups.size) issues.push({ label: `Possible duplicate customers: ${[...dups].join(", ")}`, goto: "customers" });
  const noAmt = d.jobs.filter((j) => j.status !== "done" && !(Number(j.amount) > 0));
  if (noAmt.length) issues.push({ label: `${noAmt.length} open job${noAmt.length > 1 ? "s" : ""} with no dollar amount`, goto: "jobs" });
  const noDue = d.invoices.filter((i) => bal(i) > 0 && !i.due_date);
  if (noDue.length) issues.push({ label: `${noDue.length} unpaid invoice${noDue.length > 1 ? "s" : ""} with no due date — can't flag overdue`, goto: "invoices" });
  return issues;
}

function readiness(d) {
  const rel = [...d.jobs, ...d.invoices, ...d.followups];
  const linked = rel.filter((r) => r.customer_id).length;
  const linkedPct = rel.length ? linked / rel.length : 1;
  const contactPct = d.customers.length ? d.customers.filter((c) => c.phone || c.email).length / d.customers.length : 1;
  const issues = buildHealth(d).length;
  const total = Object.keys(EMPTY).reduce((s, k) => s + ((d[k] || []).length), 0);
  const imported = Object.keys(EMPTY).reduce((s, k) => s + (d[k] || []).filter((r) => r.source === "imported").length, 0);
  const score = total === 0 ? 0 : Math.round(100 * (0.55 * linkedPct + 0.3 * contactPct + 0.15 * Math.max(0, 1 - issues / 8)));
  const label = total === 0 ? "No data — demo stage" : score >= 85 ? "Ready for live operations" : score >= 60 ? "Nearly ready — close the gaps below" : score >= 30 ? "Partial — keep importing and linking" : "Early stage";
  return { score, label, total, imported, linked, missing: rel.length - linked };
}

/* ================= data intake view (wizard + health + readiness) ================= */
function DataView({ data, update, go }) {
  const [step, setStep] = useState(0);
  const [target, setTarget] = useState("customers");
  const [csv, setCsv] = useState(null);
  const [mapping, setMapping] = useState({});
  const [opts, setOpts] = useState({ allowDup: false, autoCreate: true });
  const [report, setReport] = useState(null);
  const [pasted, setPasted] = useState("");
  const [builderMsg, setBuilderMsg] = useState("");
  const fileRef = useRef(null);
  const restoreRef = useRef(null);

  const health = buildHealth(data);
  const ready = readiness(data);
  const T = IMPORT_TARGETS[target];
  const mapFields = csv ? [...T.fields, ...(T.link ? LINK_FIELDS : [])] : [];

  const handleParse = (text) => {
    const p = Papa.parse(String(text).trim(), { header: true, skipEmptyLines: true });
    if (!p.data || !p.data.length) { setBuilderMsg("No rows found in that CSV — check the file and try again."); return; }
    const orig = p.meta.fields || [];
    const lc = orig.map((x) => String(x).toLowerCase());
    let headers = [...orig], rows = p.data;
    const fI = lc.findIndex((x) => x.includes("first name")), lI = lc.findIndex((x) => x.includes("last name"));
    if (fI > -1 && lI > -1) {
      const fk = orig[fI], lk = orig[lI];
      headers = [...headers, "Full Name (combined)"];
      rows = rows.map((r) => ({ ...r, "Full Name (combined)": ((r[fk] || "") + " " + (r[lk] || "")).trim() }));
    }
    const sI = lc.findIndex((x) => x.includes("street") || x === "address 1" || x.includes("address line"));
    if (sI > -1) {
      const parts = [orig[sI], orig[lc.indexOf("city")], orig[lc.indexOf("state")], orig[lc.indexOf("zip")]].filter(Boolean);
      headers = [...headers, "Full Address (combined)"];
      rows = rows.map((r) => ({ ...r, "Full Address (combined)": parts.map((k) => r[k]).filter(Boolean).join(", ") }));
    }
    const c = { headers, rows };
    setCsv(c); setMapping(guessMapping(target, headers)); setBuilderMsg(""); setStep(2);
  };

  const mapped = csv && step >= 3 ? mapRows(target, csv, mapping, data) : [];
  const stats = mapped.length ? {
    ok: mapped.filter((r) => !r.__errors.length && (!r.__dup || opts.allowDup)).length,
    err: mapped.filter((r) => r.__errors.length).length,
    dup: mapped.filter((r) => r.__dup).length,
    warn: mapped.filter((r) => r.__warns.length && !r.__errors.length).length
  } : null;

  const doImport = () => {
    const rows = mapRows(target, csv, mapping, data);
    const { next, res } = commitImport(data, target, rows, opts);
    update(() => next);
    setReport({ ...res, total: rows.length, target });
    setStep(6);
  };

  const runBuilder = () => {
    const { next, linked } = runRelationshipBuilder(data);
    if (linked) update(() => next);
    setBuilderMsg(linked ? `Relationship builder connected ${linked} record${linked > 1 ? "s" : ""} to customers.` : "No new connections found — unlinked records have no name/email/phone/address match yet.");
  };

  const Steps = () => (
    <div className="wiz-steps">
      {["Upload", "Map fields", "Preview", "Validate", "Import", "Report"].map((s, i) => (
        <span key={s} className={`wstep ${step === i + 1 || (step === 6 && i === 5) ? "on" : ""}`}>{i + 1} · {s}</span>
      ))}
    </div>
  );

  if (step === 0) return (
    <div>
      <div className="view-head"><h2 className="display">Data Intake</h2>
        <button className="btn btn-gold" onClick={() => { setCsv(null); setPasted(""); setReport(null); setStep(1); }}><Upload size={14} /> Import CSV</button>
      </div>
      <div className="bgrid">
        <div className="bsec bsec-gold">
          <div className="bsec-head"><Database size={14} /><span>Data readiness</span></div>
          <div className="score-num mono">{ready.score}</div>
          <div className="row-sub" style={{ marginBottom: 8 }}>{ready.label}</div>
          <div className="bline"><span>Total records</span><span className="mono">{ready.total}</span></div>
          <div className="bline"><span>Imported</span><span className="mono">{ready.imported}</span></div>
          <div className="bline"><span>Connected to customers</span><span className="mono">{ready.linked}</span></div>
          <div className="bline"><span>Missing relationships</span><span className="mono">{ready.missing}</span></div>
        </div>
        <div className="bsec bsec-cyan">
          <div className="bsec-head"><Link2 size={14} /><span>Relationship builder</span></div>
          <p className="row-sub" style={{ lineHeight: 1.6 }}>Scans unlinked jobs, invoices, and follow-ups and connects them to customers by email, phone, name, then address.</p>
          <button className="btn btn-sm" onClick={runBuilder}><Link2 size={13} /> Run builder</button>
          {builderMsg && <div className="row-sub" style={{ marginTop: 8 }}>{builderMsg}</div>}
        </div>
        <div className="bsec bsec-gold">
          <div className="bsec-head"><Database size={14} /><span>Backups & exports</span></div>
          <p className="row-sub" style={{ lineHeight: 1.6 }}>BOB holds your real business data now — protect it. Download a full backup after every work session. Your data is never trapped here.</p>
          <div className="btn-row">
            <button className="btn btn-gold btn-sm" onClick={() => download(`bob-backup-${todayStr()}.json`, JSON.stringify(data, null, 2), "application/json")}>Full backup (JSON)</button>
            <button className="btn btn-sm" onClick={() => restoreRef.current?.click()}>Restore backup</button>
          </div>
          <div className="btn-row" style={{ marginTop: 6 }}>
            {["customers", "jobs", "invoices"].map((k) => (
              <button key={k} className="btn btn-sm" onClick={() => download(`bob-${k}-${todayStr()}.csv`, Papa.unparse(data[k] || []), "text/csv")}>{LABELS[k]} CSV</button>
            ))}
          </div>
          <input ref={restoreRef} type="file" accept=".json,application/json" style={{ display: "none" }} onChange={(e) => {
            const f = e.target.files?.[0]; if (!f) return;
            const rd = new FileReader();
            rd.onload = () => {
              try {
                const parsed = JSON.parse(rd.result);
                if (!parsed || !Array.isArray(parsed.customers)) { setBuilderMsg("That file doesn't look like a BOB backup."); return; }
                if (window.confirm("Restore this backup? It replaces everything currently in BOB.")) update(() => ({ ...EMPTY, ...parsed }));
              } catch (err) { setBuilderMsg("Couldn't read that backup file — make sure it's a BOB JSON backup."); }
            };
            rd.readAsText(f);
            e.target.value = "";
          }} />
        </div>
      </div>
      <div className="dos-block" style={{ marginTop: 18 }}>
        <div className="ob-label">Data health{health.length ? ` · ${health.length} issue${health.length > 1 ? "s" : ""}` : " · clean"}</div>
        {health.length === 0 ? <div className="row-sub">No data quality issues found.</div> : (
          <div className="rows">{health.map((h, i) => (
            <div key={i} className="row" onClick={() => go(h.goto)}>
              <div className="row-main"><div className="row-title"><AlertTriangle size={13} style={{ verticalAlign: "-2px", marginRight: 6 }} />{h.label}</div></div>
              <div className="row-side"><ChevronRight size={14} /></div>
            </div>
          ))}</div>
        )}
      </div>
      <div className="honesty">Housecall Pro: export Customers, Jobs, or Invoices as CSV from HCP, then import them here. BOB maps HCP's column names automatically and keeps HCP IDs as external IDs for future sync. Imported records are tagged "imported" — nothing is faked as live.</div>
    </div>
  );

  return (
    <div>
      <div className="view-head"><h2 className="display">Import wizard</h2><button className="btn btn-sm" onClick={() => setStep(0)}><X size={13} /> Cancel</button></div>
      <Steps />

      {step === 1 && (
        <div className="dos-block">
          <label className="flabel" style={{ display: "block", marginBottom: 6 }}>What is this CSV?</label>
          <select value={target} onChange={(e) => setTarget(e.target.value)} style={{ marginBottom: 14 }} className="wiz-select">
            <option value="customers">Customers</option><option value="jobs">Jobs</option>
            <option value="invoices">Invoices</option><option value="leads">Leads</option>
          </select>
          <div className="btn-row">
            <button className="btn btn-gold" onClick={() => fileRef.current?.click()}><Upload size={14} /> Choose CSV file</button>
            <input ref={fileRef} type="file" accept=".csv,text/csv" style={{ display: "none" }} onChange={(e) => {
              const f = e.target.files?.[0]; if (!f) return;
              const rd = new FileReader(); rd.onload = () => handleParse(rd.result); rd.readAsText(f);
            }} />
          </div>
          <div className="ob-label" style={{ margin: "16px 0 6px" }}>Or paste CSV text</div>
          <textarea className="wiz-paste" rows={6} value={pasted} onChange={(e) => setPasted(e.target.value)} placeholder={"Name,Mobile Phone,Email,Street,City\nMarcus Webb,754-555-0188,m.webb@example.com,123 Sunrise Blvd,Sunrise"} />
          <div className="btn-row"><button className="btn btn-gold btn-sm" disabled={!pasted.trim()} onClick={() => handleParse(pasted)}>Parse pasted CSV</button></div>
          {builderMsg && <div className="honesty" style={{ marginTop: 10 }}>{builderMsg}</div>}
        </div>
      )}

      {step === 2 && csv && (
        <div className="dos-block">
          <div className="row-sub" style={{ marginBottom: 12 }}>{csv.rows.length} rows found. Match BOB's fields to your CSV columns — BOB guessed where it could.</div>
          <div className="modal-grid" style={{ padding: 0 }}>
            {mapFields.map((f) => (
              <label key={f}>
                <span className="flabel">{f.replace(/_/g, " ")}{T.req.includes(f) ? " *" : ""}{LINK_FIELDS.includes(f) ? " (link)" : ""}</span>
                <select value={mapping[f] || ""} onChange={(e) => setMapping((m) => ({ ...m, [f]: e.target.value }))}>
                  <option value="">— not in this file —</option>
                  {csv.headers.map((h) => <option key={h} value={h}>{h}</option>)}
                </select>
              </label>
            ))}
          </div>
          <div className="btn-row" style={{ marginTop: 14 }}>
            <button className="btn btn-sm" onClick={() => setStep(1)}>← Back</button>
            <button className="btn btn-gold btn-sm" disabled={T.req.some((f) => !mapping[f])} onClick={() => setStep(3)}>Preview →</button>
          </div>
          {T.req.some((f) => !mapping[f]) && <div className="hint" style={{ marginTop: 8 }}>Required field{T.req.filter((f) => !mapping[f]).length > 1 ? "s" : ""} not mapped yet: {T.req.filter((f) => !mapping[f]).join(", ")}</div>}
        </div>
      )}

      {step === 3 && csv && (
        <div className="dos-block">
          <div className="row-sub" style={{ marginBottom: 10 }}>First {Math.min(8, mapped.length)} of {mapped.length} rows, as BOB will store them:</div>
          <div className="imp-wrap">
            <table className="imp-table"><thead><tr>{mapFields.filter((f) => mapping[f]).map((f) => <th key={f}>{f.replace(/_/g, " ")}</th>)}<th>flags</th></tr></thead>
              <tbody>{mapped.slice(0, 8).map((r, i) => (
                <tr key={i}>{mapFields.filter((f) => mapping[f]).map((f) => <td key={f}>{String(r[f] ?? "")}</td>)}
                  <td>{r.__errors.length ? "✗ " + r.__errors.join("; ") : r.__dup ? "≈ duplicate" : r.__warns.length ? "⚠" : "✓"}</td></tr>
              ))}</tbody></table>
          </div>
          <div className="btn-row" style={{ marginTop: 14 }}>
            <button className="btn btn-sm" onClick={() => setStep(2)}>← Remap</button>
            <button className="btn btn-gold btn-sm" onClick={() => setStep(4)}>Validate →</button>
          </div>
        </div>
      )}

      {step === 4 && stats && (
        <div className="dos-block">
          <div className="bgrid" style={{ marginBottom: 14 }}>
            <div className="bsec bsec-green"><div className="bsec-head"><Check size={14} /><span>Ready to import</span></div><div className="score-num mono">{stats.ok}</div></div>
            <div className="bsec bsec-gold"><div className="bsec-head"><AlertTriangle size={14} /><span>Warnings</span></div><div className="score-num mono">{stats.warn}</div></div>
            <div className="bsec bsec-red"><div className="bsec-head"><X size={14} /><span>Skipped — errors / dups</span></div><div className="score-num mono">{stats.err + (opts.allowDup ? 0 : stats.dup)}</div></div>
          </div>
          {mapped.filter((r) => r.__errors.length || r.__warns.length).slice(0, 5).map((r, i) => (
            <div key={i} className="row-sub" style={{ marginBottom: 4 }}>Row: {String(r.name || r.title || r.invoice_number || "—")} — {[...r.__errors, ...r.__warns].join("; ")}</div>
          ))}
          <div className="btn-row" style={{ margin: "12px 0" }}>
            <label className="chk"><input type="checkbox" checked={opts.autoCreate} onChange={(e) => setOpts((o) => ({ ...o, autoCreate: e.target.checked }))} /> Auto-create customers that don't exist yet (recommended)</label>
          </div>
          <div className="btn-row" style={{ marginBottom: 14 }}>
            <label className="chk"><input type="checkbox" checked={opts.allowDup} onChange={(e) => setOpts((o) => ({ ...o, allowDup: e.target.checked }))} /> Import likely duplicates anyway</label>
          </div>
          <div className="btn-row">
            <button className="btn btn-sm" onClick={() => setStep(3)}>← Back</button>
            <button className="btn btn-gold" disabled={!stats.ok} onClick={doImport}><Check size={14} /> Import {stats.ok} record{stats.ok !== 1 ? "s" : ""}</button>
          </div>
        </div>
      )}

      {step === 6 && report && (
        <div className="dos-block">
          <h2 className="display" style={{ margin: "0 0 12px" }}>Import report — {LABELS[report.target]}</h2>
          <div className="bsec bsec-green" style={{ maxWidth: 420 }}>
            <div className="bline"><span>Rows in file</span><span className="mono">{report.total}</span></div>
            <div className="bline"><span>Records created</span><span className="mono">{report.created}</span></div>
            <div className="bline"><span>Linked to customers</span><span className="mono">{report.linked}</span></div>
            <div className="bline"><span>Customers auto-created</span><span className="mono">{report.autoCustomers}</span></div>
            <div className="bline"><span>Imported unlinked</span><span className="mono">{report.unlinked}</span></div>
            <div className="bline"><span>Skipped — duplicates</span><span className="mono">{report.skippedDup}</span></div>
            <div className="bline"><span>Skipped — errors</span><span className="mono">{report.skippedErr}</span></div>
            <div className="bline"><span>New readiness score</span><span className="mono">{readiness(data).score}</span></div>
          </div>
          <div className="btn-row" style={{ marginTop: 14 }}>
            {report.unlinked > 0 && <button className="btn btn-gold btn-sm" onClick={() => { runBuilder(); setStep(0); }}><Link2 size={13} /> Run relationship builder</button>}
            <button className="btn btn-sm" onClick={() => { setCsv(null); setPasted(""); setStep(1); }}><Upload size={13} /> Import another file</button>
            <button className="btn btn-sm" onClick={() => setStep(0)}>Done</button>
          </div>
        </div>
      )}
    </div>
  );
}

/* ================= boot sequence ================= */
function Boot({ data }) {
  const [done, setDone] = useState(false);
  const [line, setLine] = useState(0);
  useEffect(() => {
    if (window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches) { setDone(true); return; }
    const iv = setInterval(() => setLine((l) => l + 1), 280);
    const to = setTimeout(() => setDone(true), 2300);
    return () => { clearInterval(iv); clearTimeout(to); };
  }, []);
  if (done) return null;
  const ar = data.invoices.reduce((s, i) => s + bal(i), 0);
  const pipe = data.leads.filter((l) => !["won", "lost"].includes(l.status)).reduce((s, l) => s + (Number(l.estimated_value) || 0), 0);
  const lines = [
    "INITIALIZING BUSINESS OPERATING BRAIN…",
    "LOADING BUSINESS GRAPH…",
    `CUSTOMERS: ${data.customers.length} · JOBS: ${data.jobs.length} · INVOICES: ${data.invoices.length}`,
    `OPEN AR: ${fmt$(ar)} · PIPELINE: ${fmt$(pipe)}`,
    "COMMAND ROUTER: ONLINE · AI CORE: LIVE",
    "ALL SYSTEMS NOMINAL — WELCOME BACK, LENNY"
  ];
  return (
    <div className="boot">
      <div className="boot-inner">
        <div className="boot-logo">B·O·B</div>
        {lines.slice(0, line).map((l, i) => <div key={i} className="boot-line">▸ {l}</div>)}
        <div className="boot-bar"><div className="boot-fill" /></div>
      </div>
    </div>
  );
}

/* ================= main app ================= */
export default function App() {
  const [data, setData] = useState(null);
  const [view, setView] = useState("briefing");
  const [modal, setModal] = useState(null); // {type, record}
  const [feed, setFeed] = useState([]);
  const [cmd, setCmd] = useState("");
  const [memQ, setMemQ] = useState("");
  const [dossier, setDossier] = useState(null);
  const histRef = useRef([]);
  const histPos = useRef(-1);
  const inputRef = useRef(null);

  useEffect(() => {
    loadData().then((d) => {
      if (!d.invoices.some((i) => i.external_id === "159")) {
        const r = realData();
        const merged = { ...d };
        Object.keys(EMPTY).forEach((k) => merged[k] = [...(r[k] || []), ...d[k]]);
        persist(merged);
        setData(merged);
      } else setData(d);
    });
  }, []);

  const update = (fn) => setData((prev) => { const next = fn(prev); persist(next); return next; });

  const saveRecord = (type, form) => {
    update((d) => {
      const list = d[type];
      if (modal.record) return { ...d, [type]: list.map((r) => r.id === modal.record.id ? { ...r, ...form, updated_at: todayStr() } : r) };
      return { ...d, [type]: [{ id: uid(), ...form, status: form.status ?? (type === "approvals" ? "pending" : form.status), created_at: todayStr() }, ...list] };
    });
    setModal(null);
  };
  const deleteRecord = (type, r) => {
    if (!window.confirm(`Delete this ${LABELS[type].replace(/s$/, "").toLowerCase()}? This can't be undone.`)) return;
    update((d) => ({ ...d, [type]: d[type].filter((x) => x.id !== r.id) }));
  };

  const [listening, setListening] = useState(false);
  const recRef = useRef(null);

  useEffect(() => {
    const h = (e) => {
      const tag = document.activeElement && document.activeElement.tagName;
      if (e.key === "/" && tag !== "INPUT" && tag !== "TEXTAREA") { e.preventDefault(); inputRef.current && inputRef.current.focus(); }
      if (e.key === "Escape") setModal(null);
    };
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, []);

  const toggleVoice = () => {
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SR) {
      setFeed((f) => [...f, { id: uid(), q: "(voice)", res: { text: "Voice input isn't supported in this browser — Chrome or Safari handle it best. The command bar still takes typed orders." } }]);
      setView("command");
      return;
    }
    if (listening) { recRef.current && recRef.current.stop(); return; }
    const rec = new SR();
    rec.lang = "en-US"; rec.interimResults = false; rec.maxAlternatives = 1;
    rec.onresult = (e) => { const t = e.results[0][0].transcript; setCmd(t); runCommand(t); };
    rec.onend = () => setListening(false);
    rec.onerror = () => setListening(false);
    recRef.current = rec;
    setListening(true);
    rec.start();
  };

  const setScale = (dir) => update((d) => {
    const opts = [0.92, 1, 1.12];
    let i = opts.indexOf((d.meta && d.meta.fontScale) || 1);
    if (i < 0) i = 1;
    i = Math.max(0, Math.min(opts.length - 1, i + dir));
    return { ...d, meta: { ...(d.meta || {}), fontScale: opts[i] } };
  });

  const runCommand = async (text, forceAI = false) => {
    if (!text.trim() || !data) return;
    histRef.current = [text, ...histRef.current.filter((h) => h !== text)].slice(0, 30);
    histPos.current = -1;
    const res = forceAI ? { fallback: true } : route(text, data);
    setCmd("");
    if (!res.fallback) {
      if (res.effect?.addApproval) update((d) => ({ ...d, approvals: [res.effect.addApproval, ...d.approvals] }));
      if (res.effect?.addMemory) update((d) => ({ ...d, memories: [res.effect.addMemory, ...d.memories] }));
      if (res.effect?.openForm) setModal({ type: res.effect.openForm });
      if (res.effect?.openDossier) { setDossier(res.effect.openDossier); setView("dossier"); return; }
      setFeed((f) => [...f, { id: uid(), q: text, res }]);
      if (!res.effect?.openForm) setView("command");
      return;
    }
    const id = uid();
    setFeed((f) => [...f, { id, q: text, res: { text: "Routing through the AI engine…", pending: true } }]);
    setView("command");
    try {
      const ai = await askAI(text, data);
      let goto = ai.goto;
      if (ai.draft && ai.draft.body) {
        const a = { id: uid(), type: ai.draft.type || "text", recipient: ai.draft.recipient || "—", subject: ai.draft.subject || "", body: ai.draft.body, status: "pending", created_at: todayStr() };
        update((d) => ({ ...d, approvals: [a, ...d.approvals] }));
        goto = "approvals";
      }
      setFeed((f) => f.map((e) => e.id === id ? { ...e, res: { text: ai.text || "Done.", items: ai.items, goto } } : e));
    } catch (err) {
      setFeed((f) => f.map((e) => e.id === id ? { ...e, res: { text: "The AI router couldn't process that one — try rephrasing, or use a direct command like \"show overdue invoices\". (Say \"help\" for the fast commands.)" } } : e));
    }
  };

  if (!data) return <div className="bob-root"><style>{CSS}</style><div className="loading mono">BOB · spinning up the engine…</div></div>;

  const b = buildBriefing(data);
  const hasSample = Object.values(data).some((arr) => arr.some?.((r) => r.source === "sample"));
  const NAV = [
    ["briefing", "Briefing", <LayoutDashboard size={16} />, b.focus.length && (b.overdue.length || b.blockers.length) ? "!" : ""],
    ["command", "Command", <TerminalSquare size={16} />, ""],
    ["customers", "Customers", <Users size={16} />, data.customers.length],
    ["jobs", "Jobs", <Hammer size={16} />, b.atRisk.length || ""],
    ["invoices", "Invoices", <FileText size={16} />, b.overdue.length || ""],
    ["leads", "Leads", <Target size={16} />, b.newLeads.length || ""],
    ["followups", "Follow-ups", <BellRing size={16} />, b.fupsDue.length || ""],
    ["specialists", "Rent A Trade", <Building2 size={16} />, b.ratNeeds.length || ""],
    ["strategy", "Strategy", <Compass size={16} />, ""],
    ["memories", "Memory", <Brain size={16} />, ""],
    ["approvals", "Outbox", <Send size={16} />, b.drafts.length || ""],
    ["data", "Data Intake", <Database size={16} />, buildHealth(data).length || ""]
  ];

  const listProps = (type) => ({
    type, data,
    onAdd: () => setModal({ type }),
    onEdit: (r) => setModal({ type, record: r }),
    onDelete: (r) => deleteRecord(type, r),
    rowAction: rowActions[type]
  });

  const draftFor = (c) => {
    const a = composeFollowUp(data, c);
    update((d) => ({ ...d, approvals: [a, ...d.approvals] }));
    setView("approvals");
  };

  const sendToOutbox = (a) => { update((d) => ({ ...d, approvals: [a, ...d.approvals] })); setView("approvals"); };

  const rowActions = {
    invoices: (r) => bal(r) > 0 ? [
      {
        label: "Payment",
        onClick: () => {
          const v = window.prompt(`Payment received for invoice #${r.invoice_number || "—"} (balance ${fmt$(bal(r))}). Amount:`);
          const n = Number(String(v || "").replace(/[$,\s]/g, ""));
          if (!v || isNaN(n) || n <= 0) return;
          update((d) => ({ ...d, invoices: d.invoices.map((x) => x.id === r.id ? { ...x, amount_paid: (Number(x.amount_paid) || 0) + n, status: (Number(x.amount_paid) || 0) + n >= Number(x.amount) ? "paid" : "partial", updated_at: todayStr() } : x) }));
        }
      },
      { label: "Chase", gold: true, onClick: () => sendToOutbox(composeCollection(data, r)) }
    ] : null,
    followups: (r) => r.status !== "done" ? [
      {
        label: "Done",
        onClick: () => update((d) => ({ ...d, followups: d.followups.map((x) => x.id === r.id ? { ...x, status: "done", updated_at: todayStr() } : x) }))
      },
      {
        label: "+1wk", gold: true,
        onClick: () => update((d) => ({
          ...d, followups: d.followups.map((x) => {
            if (x.id !== r.id) return x;
            const base = x.due_date && x.due_date > todayStr() ? x.due_date : todayStr();
            const dt = new Date(base); dt.setDate(dt.getDate() + 7);
            return { ...x, due_date: dt.toISOString().slice(0, 10), updated_at: todayStr() };
          })
        }))
      }
    ] : null,
    leads: (r) => !["won", "lost"].includes(r.status) ? [
      { label: "Chase", gold: true, onClick: () => sendToOutbox(composeEstimateChase(data, r)) },
      {
        label: "Won → Job",
        onClick: () => update((d) => {
          let c = matchCustomer(d, r.name, r.email, r.phone);
          let customers = d.customers;
          if (!c) { c = { id: uid(), name: r.name, phone: r.phone || "", email: r.email || "", source: "manual", created_at: todayStr() }; customers = [c, ...customers]; }
          const job = { id: uid(), customer_id: c.id, title: r.service_needed || r.name + " — new job", amount: Number(r.estimated_value) || "", status: "scheduled", payment_status: "unpaid", next_action: "Collect deposit", source: "manual", created_at: todayStr() };
          return { ...d, customers, jobs: [job, ...d.jobs], leads: d.leads.map((x) => x.id === r.id ? { ...x, status: "won", updated_at: todayStr() } : x) };
        })
      }
    ] : null
  };

  const memHits = memQ ? data.memories.filter((m) => (m.title + m.content + m.category).toLowerCase().includes(memQ.toLowerCase())) : data.memories;

  return (
    <div className="bob-root" style={{ fontSize: 14 * ((data.meta && data.meta.fontScale) || 1) + "px" }}>
      <style>{CSS}</style>
      <Boot data={data} />
      <aside className="side">
        <div className="logo">
          <span className="logo-mark mono">B·O·B</span>
          <span className="logo-sub">Business Operating Brain</span>
        </div>
        <nav aria-label="BOB modules">
          {NAV.map(([id, label, icon, badge]) => (
            <button key={id} className={`nav-btn ${view === id ? "on" : ""}`} aria-current={view === id ? "page" : undefined} onClick={() => setView(id)}>
              {icon}<span>{label}</span>{badge ? <span className="badge mono">{badge}</span> : null}
            </button>
          ))}
        </nav>
        <div className="side-foot">
          <div className="btn-row" role="group" aria-label="Text size">
            <button className="btn btn-sm" aria-label="Smaller text" onClick={() => setScale(-1)}>A−</button>
            <button className="btn btn-sm" aria-label="Larger text" onClick={() => setScale(1)}>A+</button>
          </div>
          <div className={`sys-status ${buildHealth(data).length ? "warn" : ""}`}><span className="sys-dot" /> {buildHealth(data).length ? `${buildHealth(data).length} DATA FLAG${buildHealth(data).length > 1 ? "S" : ""}` : "SYSTEMS NOMINAL"}</div>
          <div className="src-note">AI router & strategy: <b>live</b>.<br />Data: manual + sample.<br />Gmail / Housecall Pro: <b>not connected</b> — no fake integrations.</div>
          {hasSample
            ? <button className="btn btn-sm" onClick={() => update((d) => { const out = { ...d }; Object.keys(EMPTY).forEach((k) => out[k] = d[k].filter((r) => r.source !== "sample")); return out; })}>Clear sample data</button>
            : <button className="btn btn-sm" onClick={() => update((d) => { const s = sampleData(); const out = { ...d }; Object.keys(EMPTY).forEach((k) => out[k] = [...(s[k] || []), ...d[k]]); return out; })}><Sparkles size={12} /> Load sample data</button>}
        </div>
      </aside>

      <main className="main">
        <div className="hud-corners" aria-hidden="true"><span /><span /><span /><span /></div>
        <div className="datastream ds-l" aria-hidden="true" />
        <div className="datastream ds-r" aria-hidden="true" />
        <div className="cmdbar">
          <span className="cmd-prompt mono">BOB&gt;</span>
          <input
            ref={inputRef}
            className="mono"
            aria-label="Command BOB — type a command or question"
            placeholder='Ask BOB anything — "/" to focus · "what needs attention" · "draft an estimate for Ana&apos;s bathroom"'
            value={cmd}
            onChange={(e) => setCmd(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") runCommand(cmd);
              else if (e.key === "ArrowUp") { e.preventDefault(); const h = histRef.current; if (!h.length) return; histPos.current = Math.min(histPos.current + 1, h.length - 1); setCmd(h[histPos.current]); }
              else if (e.key === "ArrowDown") { e.preventDefault(); const h = histRef.current; if (histPos.current <= 0) { histPos.current = -1; setCmd(""); return; } histPos.current--; setCmd(h[histPos.current]); }
            }}
          />
          <button className={`btn btn-sm ${listening ? "btn-gold mic-on" : ""}`} onClick={toggleVoice} aria-label={listening ? "Stop listening" : "Push to talk"} aria-pressed={listening}><Mic size={14} /></button>
          <button className="btn btn-gold btn-sm" onClick={() => runCommand(cmd)}>Run</button>
        </div>

        <div className="content">
          {view === "briefing" && <Briefing data={data} go={setView} hasSample={hasSample} run={runCommand} update={update}
            loadReal={() => {
              if (data.invoices.some((i) => i.external_id === "159")) return;
              update((d) => { const r = realData(); const out = { ...d }; Object.keys(EMPTY).forEach((k) => out[k] = [...(r[k] || []), ...d[k]]); return out; });
            }}
            loadSample={() => update((d) => { const s = sampleData(); const out = { ...d }; Object.keys(EMPTY).forEach((k) => out[k] = [...(s[k] || []), ...d[k]]); return out; })}
            clearSample={() => update((d) => { const out = { ...d }; Object.keys(EMPTY).forEach((k) => out[k] = d[k].filter((r) => r.source !== "sample")); return out; })} />}
          {view === "command" && <CommandView feed={feed} go={setView} />}
          {view === "strategy" && <StrategyView data={data} />}
          {view === "customers" && <ListView {...listProps("customers")} onEdit={(r) => { setDossier(r.id); setView("dossier"); }} />}
          {view === "dossier" && <Dossier id={dossier} data={data} go={setView} onEdit={(r) => setModal({ type: "customers", record: r })} onDraft={draftFor} />}
          {["jobs", "invoices", "leads", "followups", "specialists"].includes(view) && <ListView {...listProps(view)} />}
          {view === "memories" && (
            <ListView {...listProps("memories")} extraHead={
              <div className="mem-search">
                <input placeholder="Search memory…" value={memQ} onChange={(e) => setMemQ(e.target.value)} />
                {memQ && <span className="hint">{memHits.length} match{memHits.length !== 1 ? "es" : ""}</span>}
              </div>
            } data={{ ...data, memories: memHits }} />
          )}
          {view === "approvals" && <Outbox data={data} update={update} onAdd={() => setModal({ type: "approvals" })} />}
          {view === "data" && <DataView data={data} update={update} go={setView} />}
        </div>
      </main>

      {modal && <EntityForm type={modal.type} record={modal.record} data={data} onClose={() => setModal(null)} onSave={(form) => saveRecord(modal.type, form)} />}
    </div>
  );
}

/* ================= styles ================= */
const CSS = `
@import url('https://fonts.googleapis.com/css2?family=Space+Grotesk:wght@500;700&family=Inter:wght@400;500;600&family=JetBrains+Mono:wght@400;500&display=swap');
.bob-root{--bg:#070b14;--panel:#0c1322;--panel2:#101a2e;--line:#1b2a45;--text:#e9eef8;--dim:#8b98b3;--gold:#f0b429;--gold-dim:#7a5d17;--cyan:#3ec5f0;--red:#ff6b6b;--green:#3ddc97;
  display:flex;min-height:100vh;color:var(--text);font-family:'Inter',sans-serif;font-size:14px;
  background:
    radial-gradient(1200px 600px at 80% -10%, rgba(13,24,48,.9) 0%, transparent 55%),
    repeating-linear-gradient(0deg, transparent 0 31px, rgba(62,197,240,.022) 31px 32px),
    repeating-linear-gradient(90deg, transparent 0 31px, rgba(62,197,240,.022) 31px 32px),
    var(--bg);}
.bob-root *{box-sizing:border-box;}
.logo-glow{text-shadow:0 0 16px rgba(240,180,41,.5);}
.gauge{width:118px;height:118px;flex-shrink:0;}
.gauge-ring{fill:none;stroke:rgba(62,197,240,.15);stroke-width:1;stroke-dasharray:2 5;}
.gauge-bg{fill:none;stroke:var(--panel2);stroke-width:8;}
.gauge-fg{fill:none;stroke:var(--gold);stroke-width:8;stroke-linecap:round;transform:rotate(-90deg);transform-origin:55px 55px;filter:drop-shadow(0 0 6px rgba(240,180,41,.55));transition:stroke-dashoffset .8s ease;}
.gauge-num{fill:var(--text);font-family:'Space Grotesk',sans-serif;font-size:26px;font-weight:700;text-anchor:middle;}
.gauge-lbl{fill:var(--dim);font-family:'JetBrains Mono',monospace;font-size:7.5px;letter-spacing:.22em;text-anchor:middle;}
.core-panel{border-color:var(--gold-dim);background:linear-gradient(160deg,rgba(240,180,41,.06),var(--panel));}
.core-row{display:flex;align-items:center;gap:14px;}
.core-stats{flex:1;min-width:0;}
.sys-status{font-family:'JetBrains Mono',monospace;font-size:10px;letter-spacing:.16em;color:var(--cyan);display:flex;align-items:center;gap:8px;padding:0 6px;}
.sys-status.warn{color:var(--gold);}
.sys-dot{width:7px;height:7px;border-radius:99px;background:currentColor;box-shadow:0 0 10px currentColor;animation:bobpulse 2.2s ease-in-out infinite;flex-shrink:0;}
@keyframes bobpulse{0%,100%{opacity:1;}50%{opacity:.3;}}
.display{font-family:'Space Grotesk',sans-serif;letter-spacing:-0.01em;}
.mono{font-family:'JetBrains Mono',monospace;}
.loading{margin:auto;color:var(--gold);letter-spacing:.1em;}

.side{width:228px;flex-shrink:0;border-right:1px solid var(--line);padding:20px 14px;display:flex;flex-direction:column;gap:18px;background:rgba(7,11,20,.6);}
.logo{display:flex;flex-direction:column;gap:2px;padding:0 8px;}
.logo-mark{color:var(--gold);font-weight:500;font-size:20px;letter-spacing:.18em;text-shadow:0 0 16px rgba(240,180,41,.5);}
.logo-sub{color:var(--dim);font-size:10.5px;text-transform:uppercase;letter-spacing:.14em;}
nav{display:flex;flex-direction:column;gap:2px;flex:1;}
.nav-btn{display:flex;align-items:center;gap:10px;width:100%;padding:9px 10px;border:0;border-radius:8px;background:none;color:var(--dim);cursor:pointer;font:inherit;text-align:left;transition:background .12s,color .12s;}
.nav-btn:hover{background:var(--panel2);color:var(--text);}
.nav-btn .badge{margin-left:auto;font-size:11px;color:var(--gold);background:rgba(240,180,41,.12);padding:1px 7px;border-radius:99px;}
.side-foot{display:flex;flex-direction:column;gap:10px;}
.src-note{font-size:11px;color:var(--dim);line-height:1.5;border:1px dashed var(--line);border-radius:8px;padding:9px 10px;}
.src-note b{color:var(--gold);font-weight:600;}

.main{flex:1;display:flex;flex-direction:column;min-width:0;}
.cmdbar{display:flex;align-items:center;gap:10px;padding:14px 22px;border-bottom:1px solid var(--gold-dim);background:linear-gradient(180deg,rgba(240,180,41,.07),rgba(240,180,41,.02));position:sticky;top:0;z-index:5;backdrop-filter:blur(6px);box-shadow:0 6px 24px -12px rgba(240,180,41,.35);}
.cmd-prompt{color:var(--gold);font-size:13px;font-weight:500;}
.cmdbar input{flex:1;background:none;border:0;outline:none;color:var(--text);font-size:13px;}
.cmdbar input::placeholder{color:#5d6a85;}
.content{padding:24px 26px 60px;max-width:980px;width:100%;}

.view-head{display:flex;align-items:center;justify-content:space-between;margin-bottom:16px;}
.view-head h2{margin:0;font-size:22px;}
h1.brief-greet{font-size:26px;margin:4px 0 6px;}
.brief-sub{color:var(--dim);max-width:560px;line-height:1.6;margin:0 0 18px;}

.focus-card{border:1px solid var(--gold-dim);background:linear-gradient(180deg,rgba(240,180,41,.08),transparent);border-radius:12px;padding:16px 18px;margin:18px 0 20px;}
.focus-label{font-size:11px;text-transform:uppercase;letter-spacing:.14em;color:var(--gold);margin-bottom:10px;}
.focus-line{display:flex;gap:12px;padding:5px 0;line-height:1.5;}
.focus-num{color:var(--gold);}
.bgrid{display:grid;grid-template-columns:repeat(auto-fill,minmax(280px,1fr));gap:12px;}
.bsec{border:1px solid var(--line);border-radius:12px;padding:13px 15px;background:rgba(12,19,34,.55);backdrop-filter:blur(10px) saturate(1.25);-webkit-backdrop-filter:blur(10px) saturate(1.25);transition:border-color .15s,box-shadow .2s,transform .35s;}
.bsec:hover{border-color:rgba(62,197,240,.45);}
.bsec-head{display:flex;align-items:center;gap:8px;font-size:12px;text-transform:uppercase;letter-spacing:.1em;color:var(--dim);margin-bottom:10px;}
.bsec-go{margin-left:auto;}
.bsec-red .bsec-head{color:var(--red);} .bsec-gold .bsec-head{color:var(--gold);} .bsec-cyan .bsec-head{color:var(--cyan);} .bsec-green .bsec-head{color:var(--green);}
.bline{display:flex;justify-content:space-between;gap:10px;padding:3px 0;font-size:13px;color:var(--text);}
.bline span:last-child{color:var(--dim);}
.sample-banner{font-size:12.5px;color:var(--dim);border:1px solid var(--line);border-radius:8px;padding:8px 12px;margin-bottom:6px;}
.sample-banner button{background:none;border:0;color:var(--gold);cursor:pointer;font:inherit;text-decoration:underline;padding:0;}

.rows{display:flex;flex-direction:column;gap:8px;}
.row{display:flex;justify-content:space-between;gap:14px;border:1px solid var(--line);background:rgba(12,19,34,.5);backdrop-filter:blur(6px);-webkit-backdrop-filter:blur(6px);border-radius:10px;padding:12px 14px;cursor:pointer;transition:border-color .12s,box-shadow .15s;}
.row:hover{border-color:rgba(62,197,240,.4);box-shadow:0 0 16px -8px rgba(62,197,240,.4);}
.row-main{min-width:0;}
.row-title{font-weight:600;font-size:13.5px;}
.row-sub{color:var(--dim);font-size:12.5px;margin-top:2px;line-height:1.45;overflow:hidden;text-overflow:ellipsis;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;}
.row-warn{display:flex;align-items:center;gap:5px;color:var(--red);font-size:12px;margin-top:4px;}
.row-side{display:flex;align-items:center;gap:10px;flex-shrink:0;}
.row-right{font-size:12.5px;color:var(--text);}
.sample-tag{font-size:9.5px;color:var(--dim);border:1px solid var(--line);border-radius:4px;padding:1px 4px;margin-left:6px;vertical-align:middle;text-transform:uppercase;letter-spacing:.06em;}

.pill{font-size:10.5px;padding:2px 8px;border-radius:99px;text-transform:uppercase;letter-spacing:.05em;font-weight:600;white-space:nowrap;}
.pill-dim{color:var(--dim);background:rgba(139,152,179,.12);}
.pill-gold{color:var(--gold);background:rgba(240,180,41,.13);}
.pill-cyan{color:var(--cyan);background:rgba(62,197,240,.12);}
.pill-red{color:var(--red);background:rgba(255,107,107,.12);}
.pill-green{color:var(--green);background:rgba(61,220,151,.12);}

.btn{display:inline-flex;align-items:center;gap:6px;border:1px solid var(--line);background:var(--panel2);color:var(--text);border-radius:8px;padding:8px 14px;font:inherit;font-size:13px;cursor:pointer;transition:filter .12s;}
.btn:hover{filter:brightness(1.15);}
.btn:disabled{opacity:.4;cursor:not-allowed;}
.btn-gold{background:var(--gold);border-color:var(--gold);color:#161203;font-weight:600;}
.btn-green{background:rgba(61,220,151,.14);border-color:rgba(61,220,151,.4);color:var(--green);}
.btn-sm{padding:5px 10px;font-size:12px;}
.btn-row{display:flex;gap:8px;flex-wrap:wrap;margin-top:8px;}
.icon-btn{background:none;border:0;color:var(--dim);cursor:pointer;padding:4px;border-radius:6px;display:inline-flex;}
.icon-btn:hover{color:var(--red);background:rgba(255,107,107,.08);}

.empty{border:1px dashed var(--line);border-radius:12px;padding:40px 20px;display:flex;flex-direction:column;align-items:center;gap:8px;color:var(--dim);text-align:center;}
.empty-t{color:var(--text);font-weight:600;}
.empty-s{font-size:13px;max-width:420px;line-height:1.55;}
.empty .btn{margin-top:8px;}

.feed{display:flex;flex-direction:column;gap:14px;}
.feed-item{border:1px solid var(--line);border-radius:12px;background:var(--panel);overflow:hidden;}
.feed-q{padding:9px 14px;color:var(--gold);font-size:12.5px;border-bottom:1px solid var(--line);background:rgba(240,180,41,.04);}
.feed-a{padding:12px 14px;}
.feed-a p{margin:0 0 8px;line-height:1.55;}
.feed-items{display:flex;flex-direction:column;gap:6px;margin-bottom:8px;}
.feed-row{display:flex;justify-content:space-between;gap:10px;border:1px solid var(--line);border-radius:8px;padding:8px 11px;background:var(--panel2);}

.honesty{font-size:12.5px;color:var(--dim);border:1px dashed var(--gold-dim);border-radius:8px;padding:9px 12px;margin-bottom:16px;}
.ob-group{margin-bottom:20px;}
.ob-label{font-size:11px;text-transform:uppercase;letter-spacing:.12em;color:var(--dim);margin-bottom:8px;}
.ob-card{border:1px solid var(--line);border-radius:12px;background:var(--panel);padding:13px 15px;margin-bottom:10px;}
.ob-top{display:flex;justify-content:space-between;gap:10px;margin-bottom:8px;}
.ob-body{font-size:13px;line-height:1.6;color:var(--text);background:var(--panel2);border-radius:8px;padding:10px 12px;white-space:pre-wrap;}

.star{fill:rgba(233,238,248,.7);animation:twinkle 3.2s ease-in-out infinite;}
@keyframes twinkle{0%,100%{opacity:.12;}50%{opacity:.85;}}
.ped{fill:none;stroke:rgba(240,180,41,.45);stroke-dasharray:4 6;}
.ped.dim{stroke:rgba(240,180,41,.25);stroke-dasharray:2 5;}
.ped-pulse{fill:none;stroke:rgba(62,197,240,.5);transform-origin:160px 318px;animation:pedp 2.8s ease-out infinite;}
@keyframes pedp{0%{transform:scale(.55);opacity:.7;}100%{transform:scale(1.28);opacity:0;}}
.dring{fill:none;stroke:rgba(62,197,240,.3);stroke-dasharray:1 7;transform-origin:160px 160px;animation:orbrev 46s linear infinite;}
@keyframes orbrev{to{transform:rotate(-360deg);}}
.gsweep{stroke:rgba(62,197,240,.32);stroke-width:1.4;transform-origin:160px 160px;animation:orb 8s linear infinite;filter:drop-shadow(0 0 4px rgba(62,197,240,.55));}
.arc{fill:none;stroke:rgba(240,180,41,.55);stroke-width:1;stroke-dasharray:5 9;animation:flow 1.7s linear infinite;filter:drop-shadow(0 0 3px rgba(240,180,41,.45));}
@keyframes flow{to{stroke-dashoffset:-28;}}
.gsat2{fill:var(--gold);filter:drop-shadow(0 0 6px var(--gold));}
.target{fill:none;stroke:var(--red);stroke-width:1.4;filter:drop-shadow(0 0 5px rgba(255,107,107,.65));animation:bobpulse 1.6s ease-in-out infinite;}
.tlead{stroke:rgba(255,107,107,.5);stroke-width:1;}
.tlabel{fill:var(--red);font-family:'JetBrains Mono',monospace;font-size:8px;letter-spacing:.1em;}
.ticker{overflow:hidden;border:1px solid var(--line);border-radius:8px;background:var(--panel);margin:0 0 14px;}
.ticker-inner{display:inline-block;white-space:nowrap;padding:7px 0;font-family:'JetBrains Mono',monospace;font-size:10.5px;letter-spacing:.12em;color:var(--cyan);animation-name:tick;animation-timing-function:linear;animation-iteration-count:infinite;will-change:transform;}
@keyframes tick{from{transform:translateX(0);}to{transform:translateX(-50%);}}
.hud-corners{position:absolute;inset:10px;pointer-events:none;z-index:3;}
.hud-corners span{position:absolute;width:22px;height:22px;border:0 solid rgba(62,197,240,.4);}
.hud-corners span:nth-child(1){top:0;left:0;border-top-width:2px;border-left-width:2px;}
.hud-corners span:nth-child(2){top:0;right:0;border-top-width:2px;border-right-width:2px;}
.hud-corners span:nth-child(3){bottom:0;left:0;border-bottom-width:2px;border-left-width:2px;}
.hud-corners span:nth-child(4){bottom:0;right:0;border-bottom-width:2px;border-right-width:2px;}

.globe-panel{margin-bottom:20px;background:linear-gradient(180deg,rgba(62,197,240,.05),rgba(12,19,34,.55));}
.globe-panel:hover{transform:perspective(950px) rotateX(2.2deg);box-shadow:0 18px 40px -22px rgba(62,197,240,.5);}
.globe{width:min(300px,74vw);height:auto;flex-shrink:0;animation:gfloat 6.5s ease-in-out infinite;}
@keyframes gfloat{0%,100%{transform:translateY(0);}50%{transform:translateY(-5px);}}
.datastream{position:absolute;top:64px;bottom:8px;width:13px;pointer-events:none;z-index:2;opacity:.4;
  background:repeating-linear-gradient(180deg,transparent 0 7px,rgba(62,197,240,.45) 7px 10px,transparent 10px 26px,rgba(62,197,240,.2) 26px 28px,transparent 28px 46px);
  background-size:100% 230px;animation:rain 3.2s linear infinite;
  -webkit-mask:linear-gradient(180deg,transparent,#000 12%,#000 88%,transparent);mask:linear-gradient(180deg,transparent,#000 12%,#000 88%,transparent);}
.ds-l{left:3px;}
.ds-r{right:3px;animation-duration:4.4s;animation-delay:-1.2s;}
@keyframes rain{from{background-position:0 0;}to{background-position:0 230px;}}
.report-panel{margin-bottom:14px;border-color:var(--gold-dim);background:linear-gradient(180deg,rgba(240,180,41,.07),rgba(12,19,34,.55));}
.report-btn{margin-left:auto;}
.report-body{white-space:pre-wrap;line-height:1.7;font-size:13.5px;border-left:2px solid var(--gold);padding:4px 0 4px 14px;margin-top:4px;}

.globe-wrap{display:flex;gap:26px;align-items:center;justify-content:center;flex-wrap:wrap;padding:6px 0 2px;}
.wire{fill:none;stroke:rgba(62,197,240,.4);stroke-width:1;}
.wire.dim{stroke:rgba(62,197,240,.2);}
.wire.edge{stroke:rgba(62,197,240,.65);stroke-width:1.3;filter:drop-shadow(0 0 8px rgba(62,197,240,.5));}
.wire.mer{stroke:rgba(62,197,240,.5);}
.orbit{fill:none;stroke:rgba(240,180,41,.5);stroke-width:1;stroke-dasharray:3 6;}
.orbit2{stroke:rgba(62,197,240,.22);stroke-dasharray:2 9;}
.orbit-a{animation:orb 28s linear infinite;transform-origin:160px 160px;}
@keyframes orb{to{transform:rotate(360deg);}}
.gnode{fill:var(--gold);filter:drop-shadow(0 0 5px var(--gold));}
.gnode-ping{fill:none;stroke:var(--gold);stroke-width:1;animation:gping 2.6s ease-out infinite;}
@keyframes gping{0%{r:3.2;opacity:.8;}100%{r:17;opacity:0;}}
.gsat{fill:var(--cyan);filter:drop-shadow(0 0 7px var(--cyan));}
.globe-stats{min-width:230px;font-size:11px;letter-spacing:.1em;color:var(--cyan);}
.gs-line{display:flex;justify-content:space-between;gap:14px;padding:3.5px 0;}
.gs-line.gold{color:var(--gold);}
.gs-div{height:1px;background:var(--line);margin:8px 0;}
.gs-sub{color:var(--dim);font-size:10px;letter-spacing:.18em;margin-bottom:4px;}

.chips{display:flex;gap:8px;flex-wrap:wrap;margin:2px 0 14px;}
.chip{font-family:'JetBrains Mono',monospace;font-size:11px;letter-spacing:.03em;color:var(--dim);background:var(--panel);border:1px solid var(--line);border-radius:99px;padding:5px 12px;cursor:pointer;display:inline-flex;align-items:center;gap:6px;transition:color .12s,border-color .12s;}
.chip:hover{color:var(--cyan);border-color:var(--cyan);}
.chip-gold{color:var(--gold);border-color:var(--gold-dim);}
.chip-gold:hover{color:var(--gold);border-color:var(--gold);box-shadow:0 0 14px -6px var(--gold);}
.clink{color:var(--cyan);text-decoration:none;}
.clink:hover{text-decoration:underline;}

.bob-root :focus-visible{outline:2px solid var(--gold);outline-offset:2px;border-radius:6px;}
.mic-on{animation:bobpulse 1s ease-in-out infinite;}
.report-copy{margin-left:auto;}
.report-copy + .report-btn{margin-left:8px;}

.boot{position:fixed;inset:0;background:var(--bg);z-index:99;display:flex;align-items:center;justify-content:center;}
.boot-inner{font-family:'JetBrains Mono',monospace;font-size:12.5px;color:var(--cyan);width:min(480px,88%);letter-spacing:.04em;}
.boot-logo{font-size:32px;color:var(--gold);letter-spacing:.32em;text-shadow:0 0 26px rgba(240,180,41,.65);margin-bottom:18px;font-family:'Space Grotesk',sans-serif;font-weight:700;}
.boot-line{padding:3px 0;opacity:.92;}
.boot-bar{height:3px;background:var(--panel2);margin-top:16px;border-radius:99px;overflow:hidden;}
.boot-fill{height:100%;width:0;background:linear-gradient(90deg,var(--cyan),var(--gold));animation:bootfill 2.1s ease forwards;box-shadow:0 0 14px var(--cyan);}
@keyframes bootfill{to{width:100%;}}

.bob-root::before{content:"";position:fixed;inset:0;pointer-events:none;z-index:0;
  background:radial-gradient(440px 320px at 14% 82%, rgba(62,197,240,.07), transparent 62%),radial-gradient(540px 380px at 86% 18%, rgba(240,180,41,.06), transparent 62%);
  animation:drift 16s ease-in-out infinite alternate;}
@keyframes drift{to{transform:translate(-26px,18px) scale(1.05);}}
.side,.main{position:relative;z-index:1;}
.main::after{content:"";position:absolute;inset:0;pointer-events:none;z-index:2;
  background:linear-gradient(180deg,transparent 0%,rgba(62,197,240,.045) 50%,transparent 100%);
  background-size:100% 240px;background-repeat:no-repeat;animation:scan 8s linear infinite;}
@keyframes scan{0%{background-position:0 -240px;}100%{background-position:0 120vh;}}

.bsec{position:relative;}
.bsec::before{content:"";position:absolute;top:-1px;left:-1px;width:14px;height:14px;border-top:2px solid var(--cyan);border-left:2px solid var(--cyan);border-radius:10px 0 0 0;opacity:.45;pointer-events:none;}
.bsec::after{content:"";position:absolute;bottom:-1px;right:-1px;width:14px;height:14px;border-bottom:2px solid var(--gold);border-right:2px solid var(--gold);border-radius:0 0 10px 0;opacity:.45;pointer-events:none;}
.bsec:hover{box-shadow:0 0 22px -8px rgba(62,197,240,.45);}

.core-gauge-wrap{position:relative;flex-shrink:0;}
.core-gauge-wrap::before{content:"";position:absolute;inset:-7px;border-radius:50%;pointer-events:none;
  background:conic-gradient(from 0deg, transparent 0deg, rgba(62,197,240,.4) 24deg, transparent 64deg);
  -webkit-mask:radial-gradient(circle, transparent 57%, #000 60%, #000 67%, transparent 70%);
  mask:radial-gradient(circle, transparent 57%, #000 60%, #000 67%, transparent 70%);
  animation:radar 4.5s linear infinite;}
@keyframes radar{to{transform:rotate(360deg);}}

.hud{display:flex;align-items:center;gap:18px;flex-wrap:wrap;font-size:10.5px;letter-spacing:.14em;color:var(--cyan);opacity:.85;margin-bottom:10px;}
.hud-tag{color:var(--gold);}
.hud-cursor{animation:bobpulse 1.1s steps(1) infinite;}

.nav-btn.on{background:var(--panel2);color:var(--text);box-shadow:inset 2px 0 0 var(--gold),0 0 18px -6px rgba(62,197,240,.5);}

.bar-row{display:grid;grid-template-columns:92px 1fr 76px;gap:8px;align-items:center;padding:4px 0;font-size:12px;}
.bar-label{color:var(--dim);white-space:nowrap;}
.bar-track{height:10px;background:var(--panel2);border-radius:99px;overflow:hidden;}
.bar-fill{height:100%;border-radius:99px;transition:width .4s ease;}
.bar-gold{background:var(--gold);}.bar-red{background:var(--red);}.bar-cyan{background:var(--cyan);}.bar-green{background:var(--green);}
.bar-val{text-align:right;font-size:11.5px;}

.wiz-steps{display:flex;gap:6px;margin:4px 0 18px;flex-wrap:wrap;}
.wstep{font-size:11px;padding:3px 10px;border-radius:99px;border:1px solid var(--line);color:var(--dim);letter-spacing:.04em;}
.wstep.on{border-color:var(--gold);color:var(--gold);}
.wiz-select{background:var(--panel);border:1px solid var(--line);border-radius:8px;padding:8px 12px;color:var(--text);font:inherit;outline:none;}
.wiz-paste{width:100%;background:var(--panel);border:1px solid var(--line);border-radius:8px;padding:10px 12px;color:var(--text);font-family:'JetBrains Mono',monospace;font-size:12px;outline:none;resize:vertical;margin-bottom:8px;}
.wiz-paste:focus{border-color:var(--gold-dim);}
.imp-wrap{overflow-x:auto;border:1px solid var(--line);border-radius:10px;background:var(--panel);}
.imp-table{border-collapse:collapse;width:100%;font-size:12px;font-family:'JetBrains Mono',monospace;}
.imp-table th,.imp-table td{border-bottom:1px solid var(--line);padding:7px 10px;text-align:left;white-space:nowrap;max-width:200px;overflow:hidden;text-overflow:ellipsis;}
.imp-table th{color:var(--gold);font-weight:500;background:var(--panel2);text-transform:uppercase;font-size:10.5px;letter-spacing:.06em;}
.score-num{font-family:'Space Grotesk',sans-serif;font-size:40px;font-weight:700;color:var(--gold);line-height:1.1;}
.chk{display:flex;align-items:center;gap:8px;font-size:13px;color:var(--text);cursor:pointer;}
.chk input{accent-color:var(--gold);}

.dos-head{display:flex;justify-content:space-between;align-items:flex-start;gap:14px;flex-wrap:wrap;margin:14px 0 18px;}
.dos-name{font-size:24px;margin:0 0 6px;display:flex;align-items:center;gap:10px;flex-wrap:wrap;}
.dos-block{margin-bottom:18px;}
.tl{border-left:2px solid var(--line);padding-left:14px;display:flex;flex-direction:column;gap:8px;}
.tl-item{display:flex;gap:12px;font-size:13px;line-height:1.5;position:relative;}
.tl-item::before{content:"";position:absolute;left:-19px;top:6px;width:7px;height:7px;border-radius:99px;background:var(--gold);}
.tl-date{color:var(--dim);flex-shrink:0;font-size:11.5px;padding-top:1px;}

.chat{display:flex;flex-direction:column;gap:10px;margin-bottom:14px;}
.msg{max-width:85%;padding:10px 13px;border-radius:12px;line-height:1.6;font-size:13.5px;white-space:pre-wrap;}
.msg-u{align-self:flex-end;background:rgba(240,180,41,.12);border:1px solid var(--gold-dim);}
.msg-b{align-self:flex-start;background:var(--panel);border:1px solid var(--line);}
.dim-italic{color:var(--dim);font-style:italic;}
.chat-bar{display:flex;gap:8px;}
.chat-bar input{flex:1;background:var(--panel);border:1px solid var(--line);border-radius:8px;padding:9px 12px;color:var(--text);font:inherit;outline:none;}
.chat-bar input:focus{border-color:var(--gold-dim);}

.mem-search{display:flex;align-items:center;gap:10px;margin-bottom:12px;}
.mem-search input{flex:1;background:var(--panel);border:1px solid var(--line);border-radius:8px;padding:8px 12px;color:var(--text);font:inherit;outline:none;}
.mem-search input:focus{border-color:var(--gold-dim);}
.hint{font-size:12px;color:var(--dim);}

.overlay{position:fixed;inset:0;background:rgba(4,7,13,.7);display:flex;align-items:center;justify-content:center;z-index:50;padding:18px;backdrop-filter:blur(3px);}
.modal{background:var(--panel);border:1px solid var(--line);border-radius:14px;width:100%;max-width:620px;max-height:88vh;overflow-y:auto;}
.modal-head{display:flex;justify-content:space-between;align-items:center;padding:15px 18px;border-bottom:1px solid var(--line);font-size:16px;font-weight:600;}
.modal-grid{display:grid;grid-template-columns:1fr 1fr;gap:12px;padding:16px 18px;}
.modal-grid label{display:flex;flex-direction:column;gap:5px;}
.modal-grid .span2{grid-column:span 2;}
.flabel{font-size:11.5px;color:var(--dim);text-transform:uppercase;letter-spacing:.07em;}
.modal-grid input,.modal-grid select,.modal-grid textarea{background:var(--panel2);border:1px solid var(--line);border-radius:8px;padding:8px 10px;color:var(--text);font:inherit;outline:none;resize:vertical;}
.modal-grid input:focus,.modal-grid select:focus,.modal-grid textarea:focus{border-color:var(--gold-dim);}
.modal-grid input[type=date]{color-scheme:dark;}
.modal-foot{display:flex;justify-content:flex-end;align-items:center;gap:12px;padding:14px 18px;border-top:1px solid var(--line);}

@media (max-width:760px){
  .bob-root{flex-direction:column;}
  .side{width:100%;flex-direction:row;align-items:center;overflow-x:auto;padding:10px 12px;gap:10px;}
  .logo-sub,.side-foot{display:none;}
  nav{flex-direction:row;}
  .nav-btn span:not(.badge){display:none;}
  .modal-grid{grid-template-columns:1fr;}
  .modal-grid .span2{grid-column:span 1;}
  .content{padding:16px 14px 50px;}
}
@media (prefers-reduced-motion:reduce){.bob-root *{transition:none!important;animation:none!important;}}
`;
