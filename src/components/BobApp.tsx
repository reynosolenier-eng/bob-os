"use client";

import React, { useState, useEffect, useRef, useCallback, useMemo } from "react";
import dynamic from "next/dynamic";
import {
  LayoutDashboard, TerminalSquare, Users, Hammer, FileText, Target,
  BellRing, Brain, Send, Building2, Plus, Check, X, Trash2, Pencil,
  AlertTriangle, Copy, Sparkles, Database, ChevronRight, Compass,
  Upload, Link2, Mail, RefreshCw, Calendar, Mic, MicOff, Volume2, VolumeX, Menu,
  MessageSquare, Settings, Search, TrendingUp, Zap, Phone, LayoutGrid, List, Bot,
} from "lucide-react";

const NeuralSphere = dynamic(() => import("./NeuralSphere"), { ssr: false });
import Papa from "papaparse";
import { signOut } from "next-auth/react";
import {
  fmt$, bal, cName, invStatus, buildBriefing, buildInsights, buildHealth,
  buildTimeline, readiness, snapshot, matchCustomer, lastTouch, daysSince,
  custRisk, relatedMemories, todayStr, buildToday, buildRevenue, searchAll,
} from "@/lib/engine";
import type {
  BobData, BobCustomer, BobInvoice, BobApproval, BobMessage, InboxSignal, CalendarEvent,
} from "@/lib/types";
import { composeFollowUp, composeCollection, composeEstimateChase } from "@/lib/composers";

// ─── types ───────────────────────────────────────────────────────────────────

interface SpeechRecogResult { transcript: string }
interface SpeechRecogResultItem extends ArrayLike<SpeechRecogResult> { isFinal: boolean }
interface SpeechRecogEvent { results: ArrayLike<SpeechRecogResultItem>; resultIndex: number }
interface SpeechRecogErrorEvent { error: string }
interface SpeechRecogInstance {
  continuous: boolean; interimResults: boolean; lang: string; maxAlternatives: number;
  onresult: ((e: SpeechRecogEvent) => void) | null;
  onend: (() => void) | null;
  onerror: ((e: SpeechRecogErrorEvent) => void) | null;
  start(): void; stop(): void; abort(): void;
}

type View =
  | "briefing" | "command" | "chat" | "customers" | "dossier" | "jobs" | "invoices"
  | "leads" | "followups" | "specialists" | "memories" | "approvals"
  | "strategy" | "data" | "inbox" | "messages" | "admin";

interface FeedEntry {
  id: string;
  q: string;
  res: { text?: string; items?: { title: string; sub?: string; right?: string }[]; goto?: string; pending?: boolean };
}

interface ModalState { type: string; record?: Record<string, unknown> }

type AnyRecord = Record<string, unknown>;

// ─── constants ───────────────────────────────────────────────────────────────

const EMPTY: BobData = {
  customers: [], jobs: [], invoices: [], leads: [],
  followups: [], memories: [], approvals: [], specialists: [], messages: [],
};

const LABELS: Record<string, string> = {
  customers: "Customers", jobs: "Jobs", invoices: "Invoices", leads: "Leads",
  followups: "Follow-ups", memories: "Memory", approvals: "Outbox",
  specialists: "Specialists",
};

const FIELDS: Record<string, { n: string; l: string; req?: boolean; t?: string; o?: string[]; ref?: string }[]> = {
  customers: [
    { n: "name", l: "Name", req: true }, { n: "phone", l: "Phone" },
    { n: "email", l: "Email" }, { n: "address", l: "Address" },
    { n: "tags", l: "Tags" }, { n: "notes", l: "Notes", t: "textarea" },
  ],
  jobs: [
    { n: "customerId", l: "Customer", t: "ref", ref: "customers" },
    { n: "title", l: "Job title", req: true }, { n: "address", l: "Job address" },
    { n: "scope", l: "Scope", t: "textarea" },
    { n: "status", l: "Status", t: "select", o: ["scheduled", "active", "on hold", "done"] },
    { n: "startDate", l: "Start date", t: "date" }, { n: "dueDate", l: "Due date", t: "date" },
    { n: "crew", l: "Crew" }, { n: "amount", l: "Amount ($)", t: "number" },
    { n: "paymentStatus", l: "Payment", t: "select", o: ["unpaid", "partial", "paid"] },
    { n: "nextAction", l: "Next action" }, { n: "blockers", l: "Blockers" },
  ],
  invoices: [
    { n: "customerId", l: "Customer", t: "ref", ref: "customers" },
    { n: "jobId", l: "Job", t: "ref", ref: "jobs" },
    { n: "invoiceNumber", l: "Invoice #" },
    { n: "amount", l: "Amount ($)", t: "number", req: true },
    { n: "amountPaid", l: "Paid so far ($)", t: "number" },
    { n: "dueDate", l: "Due date", t: "date" },
    { n: "status", l: "Status", t: "select", o: ["draft", "sent", "partial", "paid"] },
    { n: "notes", l: "Notes", t: "textarea" },
  ],
  leads: [
    { n: "name", l: "Name", req: true }, { n: "source", l: "Source" },
    { n: "phone", l: "Phone" }, { n: "email", l: "Email" },
    { n: "serviceNeeded", l: "Service needed" },
    { n: "status", l: "Status", t: "select", o: ["new", "contacted", "estimate sent", "won", "lost"] },
    { n: "estimatedValue", l: "Estimated value ($)", t: "number" },
    { n: "nextFollowUp", l: "Next follow-up", t: "date" },
    { n: "notes", l: "Notes", t: "textarea" },
  ],
  followups: [
    { n: "customerId", l: "Customer", t: "ref", ref: "customers" },
    { n: "dueDate", l: "Due date", t: "date", req: true },
    { n: "priority", l: "Priority", t: "select", o: ["high", "medium", "low"] },
    { n: "message", l: "What needs to happen", t: "textarea", req: true },
    { n: "status", l: "Status", t: "select", o: ["pending", "done"] },
  ],
  memories: [
    { n: "category", l: "Category", t: "select", o: ["business", "customer", "pricing", "procedure", "decision", "preference", "note"] },
    { n: "title", l: "Title", req: true },
    { n: "content", l: "Content", t: "textarea", req: true },
    { n: "importance", l: "Importance", t: "select", o: ["high", "medium", "low"] },
  ],
  specialists: [
    { n: "name", l: "Name", req: true }, { n: "trade", l: "Trade" },
    { n: "phone", l: "Phone" },
    { n: "profileStatus", l: "Profile", t: "select", o: ["incomplete", "complete"] },
    { n: "onboarding", l: "Onboarding", t: "select", o: ["applied", "in progress", "onboarded", "featured"] },
    { n: "nextAction", l: "Next action" }, { n: "notes", l: "Notes", t: "textarea" },
  ],
  approvals: [
    { n: "type", l: "Type", t: "select", o: ["text", "email", "estimate", "follow-up"] },
    { n: "recipient", l: "Recipient", req: true },
    { n: "subject", l: "Subject" },
    { n: "body", l: "Message", t: "textarea", req: true },
  ],
};

const IMPORT_TARGETS: Record<string, { fields: string[]; req: string[]; link?: boolean }> = {
  customers: { fields: ["external_id", "name", "phone", "email", "address", "tags", "notes"], req: ["name"] },
  leads: { fields: ["external_id", "name", "source", "phone", "email", "service_needed", "estimated_value", "next_follow_up", "notes"], req: ["name"] },
  jobs: { fields: ["external_id", "title", "address", "scope", "status", "start_date", "due_date", "crew", "amount", "payment_status", "next_action"], req: ["title"], link: true },
  invoices: { fields: ["external_id", "invoice_number", "amount", "amount_paid", "due_date", "notes"], req: ["amount"], link: true },
};
const LINK_FIELDS = ["customer_name", "customer_email", "customer_phone"];
const SYN: Record<string, string[]> = {
  external_id: ["id", "customer id", "job id", "invoice id", "hcp id", "external id", "uuid"],
  name: ["name", "customer name", "full name", "display name", "client name", "customer", "client"],
  phone: ["phone", "mobile phone", "mobile", "phone number", "home phone", "cell"],
  email: ["email", "email address", "e-mail"],
  address: ["full address", "address", "service address", "billing address", "street"],
  notes: ["notes", "note", "memo", "comments"], tags: ["tags", "tag", "labels"],
  title: ["job name", "job description", "title", "description", "job", "work"],
  scope: ["scope", "line items", "details"], status: ["job status", "status", "stage"],
  start_date: ["start date", "scheduled date", "scheduled", "start", "created date"],
  due_date: ["due date", "end date", "due", "finish date"],
  crew: ["crew", "assigned to", "employee", "technician", "tech"],
  amount: ["amount", "total", "job total", "invoice total", "amount due", "subtotal", "price"],
  amount_paid: ["amount paid", "paid amount", "payments", "paid"],
  payment_status: ["payment status", "paid status"], invoice_number: ["invoice number", "invoice #", "invoice", "inv #"],
  estimated_value: ["estimated value", "estimate", "value", "amount"],
  source: ["lead source", "source", "referral"], service_needed: ["service needed", "job type", "service", "work type"],
  next_follow_up: ["next follow up", "follow up date", "follow-up date", "follow up"],
  next_action: ["next action", "next step"],
  customer_name: ["customer name", "customer", "client name", "client", "full name", "name"],
  customer_email: ["customer email", "client email", "email"],
  customer_phone: ["customer phone", "client phone", "mobile phone", "phone"],
};

const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
const digits = (s?: string | null) => String(s || "").replace(/\D/g, "");
const normName = (s?: string | null) => String(s || "").toLowerCase().replace(/[^a-z ]/g, "").replace(/\s+/g, " ").trim();
const dateStr = (d?: string | null) => (d ? String(d).slice(0, 10) : "—");

function toneFor(v?: string | null) {
  if (!v) return "dim";
  const s = v.toLowerCase();
  if (["overdue", "high", "blocked", "unpaid", "lost"].includes(s)) return "red";
  if (["active", "done", "paid", "complete", "approved", "featured"].includes(s)) return "green";
  if (["gold", "elevated"].includes(s)) return "gold";
  if (["partial", "pending", "medium", "on hold", "estimate sent"].includes(s)) return "gold";
  if (["new", "scheduled", "normal", "open"].includes(s)) return "cyan";
  return "dim";
}

const download = (name: string, content: string, type: string) => {
  const b = new Blob([content], { type });
  const u = URL.createObjectURL(b);
  const a = document.createElement("a");
  a.href = u; a.download = name; a.click();
  URL.revokeObjectURL(u);
};

function parseDateAny(v: string) {
  v = String(v || "").trim(); if (!v) return "";
  if (/^\d{4}-\d{2}-\d{2}/.test(v)) return v.slice(0, 10);
  const m = v.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{2,4})/);
  if (m) { const y = m[3].length === 2 ? "20" + m[3] : m[3]; return `${y}-${String(m[1]).padStart(2, "0")}-${String(m[2]).padStart(2, "0")}`; }
  const dd = new Date(v); return isNaN(dd.getTime()) ? "" : dd.toISOString().slice(0, 10);
}

const normJobStatus = (v: string) => { const s = String(v || "").toLowerCase(); if (/complete|done|finish|closed/.test(s)) return "done"; if (/progress|active|started/.test(s)) return "active"; if (/hold|cancel|pause/.test(s)) return "on hold"; if (/schedul|pending|upcoming/.test(s)) return "scheduled"; return ""; };
const normPay = (v: string) => { const s = String(v || "").toLowerCase(); if (/paid in full|^paid/.test(s)) return "paid"; if (/partial/.test(s)) return "partial"; if (s) return "unpaid"; return ""; };

function guessMapping(target: string, headers: string[]) {
  const T = IMPORT_TARGETS[target];
  const fields = [...T.fields, ...(T.link ? LINK_FIELDS : [])];
  const lc = headers.map((h) => String(h).toLowerCase().trim());
  const map: Record<string, string> = {};
  fields.forEach((f) => {
    const syns = SYN[f] || [f.replace(/_/g, " ")];
    let idx = -1;
    for (const s of syns) { idx = lc.findIndex((h) => h === s); if (idx > -1) break; }
    if (idx < 0) for (const s of syns) { if (s.length > 3) { idx = lc.findIndex((h) => h.includes(s)); if (idx > -1) break; } }
    map[f] = idx > -1 ? headers[idx] : "";
  });
  return map;
}

function mapRows(target: string, csv: { headers: string[]; rows: AnyRecord[] }, mapping: Record<string, string>, d: BobData) {
  const T = IMPORT_TARGETS[target];
  const moneyF = ["amount", "amount_paid", "estimated_value"], dateF = ["start_date", "due_date", "next_follow_up"];
  return csv.rows.map((raw) => {
    const r: AnyRecord = {};
    Object.entries(mapping).forEach(([f, h]) => { if (h) r[f] = String((raw as Record<string, unknown>)[h] ?? "").trim(); });
    moneyF.forEach((f) => { if (r[f] !== undefined && r[f] !== "") { const n = Number(String(r[f]).replace(/[$,\s]/g, "")); r[f] = isNaN(n) ? "" : n; } });
    dateF.forEach((f) => { if (r[f]) r[f] = parseDateAny(r[f] as string); });
    if (target === "jobs") { if (r.status) r.status = normJobStatus(r.status as string) || "scheduled"; if (r.payment_status) r.payment_status = normPay(r.payment_status as string); }
    const errors: string[] = [], warns: string[] = [];
    T.req.forEach((f) => { if (r[f] !== 0 && !String(r[f] ?? "").trim()) errors.push("missing " + f.replace(/_/g, " ")); });
    if (T.link && !r.customer_name && !r.customer_email && !r.customer_phone) warns.push("no customer column mapped — will import unlinked");
    let dup = false;
    if (target === "customers" || target === "leads") {
      dup = !!matchCustomer(d, r.name as string, r.email as string, r.phone as string) || (!!r.external_id && (d as unknown as Record<string, AnyRecord[]>)[target].some((x) => x.externalId && x.externalId === r.external_id));
    } else if (r.external_id) dup = (d as unknown as Record<string, AnyRecord[]>)[target].some((x) => x.externalId && x.externalId === r.external_id);
    if (dup) warns.push("looks like a record BOB already has");
    return { ...r, __errors: errors, __warns: warns, __dup: dup } as AnyRecord;
  });
}

// ─── toast + dialog types ─────────────────────────────────────────────────────

interface Toast { id: string; type: "success" | "error" | "info"; text: string }

// ─── new ui components ────────────────────────────────────────────────────────

function ConfirmDialog({ message, onConfirm, onCancel }: { message: string; onConfirm: () => void; onCancel: () => void }) {
  return (
    <div className="overlay" onClick={onCancel}>
      <div className="modal" style={{ maxWidth: 420 }} role="dialog" aria-modal="true" onClick={(e) => e.stopPropagation()}>
        <div className="modal-head"><span>Confirm action</span><button className="icon-btn" onClick={onCancel}><X size={16} /></button></div>
        <div style={{ padding: "20px 22px", lineHeight: 1.65, fontSize: 14, color: "var(--text)" }}>{message}</div>
        <div className="modal-foot">
          <button className="btn btn-sm" onClick={onCancel}>Cancel</button>
          <button className="btn btn-gold btn-sm" onClick={onConfirm}><Check size={13} /> Confirm</button>
        </div>
      </div>
    </div>
  );
}

function PaymentDialog({ invoiceNum, balance, onConfirm, onCancel }: { invoiceNum: string; balance: number; onConfirm: (amount: number) => void; onCancel: () => void }) {
  const [val, setVal] = useState("");
  const n = Number(String(val || "").replace(/[$,\s]/g, ""));
  const valid = val !== "" && !isNaN(n) && n > 0;
  return (
    <div className="overlay" onClick={onCancel}>
      <div className="modal" style={{ maxWidth: 380 }} role="dialog" aria-modal="true" onClick={(e) => e.stopPropagation()}>
        <div className="modal-head"><span>Record payment — #{invoiceNum}</span><button className="icon-btn" onClick={onCancel}><X size={16} /></button></div>
        <div style={{ padding: "18px 22px 6px" }}>
          <div className="row-sub" style={{ marginBottom: 12 }}>Balance: {fmt$(balance)}</div>
          <label style={{ display: "flex", flexDirection: "column", gap: 5 }}>
            <span className="flabel">Payment amount ($)</span>
            <input
              type="number" min="0.01" step="0.01"
              value={val} onChange={(e) => setVal(e.target.value)}
              onKeyDown={(e) => { if (e.key === "Enter" && valid) onConfirm(n); if (e.key === "Escape") onCancel(); }}
              autoFocus
              style={{ background: "rgba(4,12,28,0.9)", border: "1px solid rgba(62,197,240,0.16)", borderRadius: 9, padding: "9px 11px", color: "var(--text)", font: "inherit", outline: "none" }}
            />
          </label>
        </div>
        <div className="modal-foot">
          <button className="btn btn-sm" onClick={onCancel}>Cancel</button>
          <button className="btn btn-gold btn-sm" disabled={!valid} onClick={() => onConfirm(n)}><Check size={13} /> Record payment</button>
        </div>
      </div>
    </div>
  );
}

function Toasts({ toasts, dismiss }: { toasts: Toast[]; dismiss: (id: string) => void }) {
  if (!toasts.length) return null;
  return (
    <div className="toast-container" aria-live="polite">
      {toasts.map((t) => (
        <div key={t.id} className={`toast toast-${t.type}`}>
          <span>{t.text}</span>
          <button className="icon-btn" style={{ padding: "2px 4px", marginLeft: 6, flexShrink: 0 }} onClick={() => dismiss(t.id)}><X size={12} /></button>
        </div>
      ))}
    </div>
  );
}

function VoiceBar({ active }: { active: boolean }) {
  if (!active) return null;
  return (
    <div className="voice-bar" role="status" aria-live="polite" aria-label="Voice input active">
      <span className="voice-bar-dot" />
      <span className="voice-bar-dot" />
      <span className="voice-bar-dot" />
      <span className="voice-bar-text">LISTENING</span>
    </div>
  );
}

const SUGGESTIONS = [
  "who owes me money", "what needs attention today", "show overdue invoices",
  "show blocked jobs", "which leads are worth the most", "draft a follow-up for",
  "what does Grammy owe me", "start a new customer", "add a job for",
  "show customers with overdue invoices", "how is business",
  "what should I prioritize", "show active jobs", "show pipeline value",
  "show all specialists", "show pending approvals",
];

function CommandSuggestions({ input, history, onSelect }: { input: string; history: string[]; onSelect: (s: string) => void }) {
  const q = input.toLowerCase().trim();
  if (!q) return null;
  const histMatches = history.filter((h) => h.toLowerCase().includes(q) && h.toLowerCase() !== q).slice(0, 3);
  const suggMatches = SUGGESTIONS.filter((s) => s.includes(q) && !histMatches.includes(s)).slice(0, 5);
  const all = [...histMatches, ...suggMatches].slice(0, 7);
  if (!all.length) return null;
  return (
    <div className="cmd-suggest" role="listbox">
      {all.map((s, i) => (
        <button key={i} role="option" className="cmd-suggest-item mono" onMouseDown={(e) => { e.preventDefault(); onSelect(s); }}>
          {history.includes(s) ? "↑ " : "→ "}{s}
        </button>
      ))}
    </div>
  );
}

// ─── global search ───────────────────────────────────────────────────────────

function GlobalSearch({ data, onNavigate, onDossier, onClose }: {
  data: BobData;
  onNavigate: (v: View) => void;
  onDossier: (id: string) => void;
  onClose: () => void;
}) {
  const [q, setQ] = useState("");
  const [sel, setSel] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  useEffect(() => { inputRef.current?.focus(); }, []);

  const results = searchAll(data, q);
  const flat: Array<{ label: string; sub: string; right: string; go: () => void }> = [
    ...results.customers.map((c) => ({ label: c.name, sub: [c.phone, c.email, c.address].filter(Boolean).slice(0, 1).join(""), right: "Customer", go: () => { onDossier(c.id); onClose(); } })),
    ...results.jobs.map((j) => ({ label: j.title, sub: cName(data, j.customerId) + " · " + j.status, right: fmt$(j.amount), go: () => { onNavigate("jobs"); onClose(); } })),
    ...results.invoices.map((i) => ({ label: `#${i.invoiceNumber || "—"} · ${cName(data, i.customerId)}`, sub: "due " + (i.dueDate || "—"), right: fmt$(bal(i)) + " open", go: () => { onNavigate("invoices"); onClose(); } })),
    ...results.leads.map((l) => ({ label: l.name, sub: l.serviceNeeded || "", right: fmt$(l.estimatedValue), go: () => { onNavigate("leads"); onClose(); } })),
    ...results.memories.map((m) => ({ label: m.title, sub: m.content.slice(0, 70), right: "Memory", go: () => { onNavigate("memories"); onClose(); } })),
  ];
  const idx = Math.max(0, Math.min(sel, flat.length - 1));

  return (
    <div className="search-overlay" onClick={onClose}>
      <div className="search-box" onClick={(e) => e.stopPropagation()}>
        <div className="search-input-row">
          <Search size={16} className="search-icon" />
          <input
            ref={inputRef}
            className="search-input mono"
            placeholder="Search customers, jobs, invoices, leads, memory…"
            value={q}
            onChange={(e) => { setQ(e.target.value); setSel(0); }}
            onKeyDown={(e) => {
              if (e.key === "ArrowDown") { e.preventDefault(); setSel((s) => Math.min(s + 1, flat.length - 1)); }
              else if (e.key === "ArrowUp") { e.preventDefault(); setSel((s) => Math.max(s - 1, 0)); }
              else if (e.key === "Enter" && flat[idx]) { flat[idx].go(); }
              else if (e.key === "Escape") onClose();
            }}
          />
          <kbd className="search-esc" onClick={onClose}>ESC</kbd>
        </div>
        {q.length >= 2 && (
          <div className="search-results">
            {flat.length === 0 ? (
              <div className="search-empty mono">No results for &ldquo;{q}&rdquo;</div>
            ) : (
              flat.map((r, i) => (
                <button key={i} className={`search-result${i === idx ? " search-result-sel" : ""}`} onMouseEnter={() => setSel(i)} onClick={r.go}>
                  <div className="search-result-main">
                    <span className="search-result-label">{r.label}</span>
                    {r.sub && <span className="search-result-sub">{r.sub}</span>}
                  </div>
                  <div className="search-result-side">
                    {r.right && <span className="mono search-result-right">{r.right}</span>}
                    <span className="search-result-type">{r.right === "Customer" || r.right === "Memory" ? r.right : r.right.includes("open") ? "Invoice" : r.right.includes("pipeline") ? "Lead" : "Job"}</span>
                  </div>
                </button>
              ))
            )}
          </div>
        )}
        {!q && (
          <div className="search-hints">
            <div className="search-hint-row"><kbd>↑↓</kbd> navigate</div>
            <div className="search-hint-row"><kbd>↵</kbd> open</div>
            <div className="search-hint-row"><kbd>Esc</kbd> close</div>
          </div>
        )}
      </div>
    </div>
  );
}

// ─── today panel ─────────────────────────────────────────────────────────────

function TodayPanel({ data, go, run }: { data: BobData; go: (v: View) => void; run: (t: string) => void }) {
  const t = buildToday(data);
  const total = t.activeJobs.length + t.fupsDueToday.length + t.leadsDueToday.length + t.invDueToday.length + t.overdue.length;
  if (total === 0) return null;

  return (
    <div className="today-strip">
      <div className="today-label mono"><Zap size={11} /> TODAY</div>
      <div className="today-chips">
        {t.activeJobs.length > 0 && (
          <button className="today-chip today-chip-cyan" onClick={() => go("jobs")}>
            <Hammer size={12} /> {t.activeJobs.length} active job{t.activeJobs.length !== 1 ? "s" : ""}
          </button>
        )}
        {(t.fupsDueToday.length + t.leadsDueToday.length) > 0 && (
          <button className="today-chip today-chip-gold" onClick={() => run("who to call today")}>
            <Phone size={12} /> {t.fupsDueToday.length + t.leadsDueToday.length} call{t.fupsDueToday.length + t.leadsDueToday.length !== 1 ? "s" : ""} due
          </button>
        )}
        {t.overdue.length > 0 && (
          <button className="today-chip today-chip-red" onClick={() => run("show overdue invoices")}>
            <AlertTriangle size={12} /> {t.overdue.length} overdue
          </button>
        )}
        {t.invDueToday.length > 0 && (
          <button className="today-chip today-chip-gold" onClick={() => go("invoices")}>
            <FileText size={12} /> {t.invDueToday.length} inv due today
          </button>
        )}
      </div>
    </div>
  );
}

// ─── revenue panel ────────────────────────────────────────────────────────────

function RevenuePanel({ data, go }: { data: BobData; go: (v: View) => void }) {
  const r = buildRevenue(data);
  const total = r.collected + r.openAR;
  const collectedPct = total > 0 ? Math.round((r.collected / total) * 100) : 0;
  const cv = useCountUp(r.collected);
  const av = useCountUp(r.openAR);
  const pv = useCountUp(r.pipeline);

  return (
    <div className="rev-panel">
      <div className="rev-head">
        <TrendingUp size={14} />
        <span>Revenue this month</span>
        <button className="chip chip-sm" onClick={() => go("invoices")}>View invoices</button>
      </div>
      <div className="rev-meters">
        <div className="rev-metric">
          <div className="rev-num gold">{fmt$(cv)}</div>
          <div className="rev-label">Collected</div>
        </div>
        <div className="rev-metric">
          <div className="rev-num red">{fmt$(av)}</div>
          <div className="rev-label">Open AR</div>
        </div>
        <div className="rev-metric">
          <div className="rev-num cyan">{fmt$(pv)}</div>
          <div className="rev-label">Pipeline</div>
        </div>
      </div>
      {total > 0 && (
        <div className="rev-bar-wrap">
          <div className="rev-bar-track">
            <div className="rev-bar-fill" style={{ width: collectedPct + "%" }} title={`${collectedPct}% collected`} />
          </div>
          <span className="mono rev-bar-pct">{collectedPct}% collected</span>
        </div>
      )}
    </div>
  );
}

// ─── jobs board (kanban) ──────────────────────────────────────────────────────

const BOARD_COLS = [
  { id: "scheduled", label: "Scheduled", tone: "cyan" },
  { id: "active",    label: "Active",    tone: "green" },
  { id: "on hold",   label: "On Hold",   tone: "gold" },
  { id: "done",      label: "Done",      tone: "dim" },
];

function JobsBoard({ data, onEdit, onDelete }: { data: BobData; onEdit: (r: AnyRecord) => void; onDelete: (r: AnyRecord) => void }) {
  return (
    <div className="board">
      {BOARD_COLS.map((col) => {
        const jobs = data.jobs.filter((j) => j.status === col.id);
        const val = jobs.reduce((s, j) => s + (Number(j.amount) || 0), 0);
        return (
          <div key={col.id} className={`board-col board-col-${col.tone}`}>
            <div className="board-col-head">
              <span className={`pill pill-${col.tone}`}>{col.label}</span>
              <span className="board-col-count mono">{jobs.length}</span>
              {val > 0 && <span className="board-col-val mono">{fmt$(val)}</span>}
            </div>
            <div className="board-cards">
              {jobs.length === 0 && <div className="board-empty">No jobs</div>}
              {jobs.map((j) => (
                <div key={j.id} className="board-card" onClick={() => onEdit(j as unknown as AnyRecord)}>
                  <div className="board-card-title">{j.title}</div>
                  <div className="board-card-sub">{cName(data, j.customerId)}</div>
                  {j.amount && <div className="board-card-amt mono">{fmt$(j.amount)}</div>}
                  {(j.blockers || "").trim() && <div className="board-card-warn"><AlertTriangle size={10} /> {j.blockers}</div>}
                  {j.nextAction && <div className="board-card-action">{j.nextAction}</div>}
                  <button className="board-card-del icon-btn" onClick={(e) => { e.stopPropagation(); onDelete(j as unknown as AnyRecord); }}><Trash2 size={11} /></button>
                </div>
              ))}
            </div>
          </div>
        );
      })}
    </div>
  );
}

// ─── keyboard shortcut help ───────────────────────────────────────────────────

function ShortcutHelp({ onClose }: { onClose: () => void }) {
  const shortcuts = [
    ["/", "Focus command bar"],
    ["Cmd+K / Ctrl+K", "Global search"],
    ["?", "Show shortcuts"],
    ["Esc", "Close overlay / clear input"],
    ["↑ / ↓", "Command history / search nav"],
    ["Enter", "Run command / confirm"],
  ];
  const cmds = [
    ["today", "What's on my plate today"],
    ["show overdue", "Overdue invoices"],
    ["who to call today", "Ranked call list"],
    ["revenue", "Month-to-date stats"],
    ["high priority", "Urgent items ranked"],
    ["this week", "Week's schedule"],
    ["pipeline total", "Pipeline value"],
    ["draft follow-up for [name]", "Queue a draft"],
    ["remember [fact]", "Store to memory"],
    ["add job / customer / lead", "Open form"],
  ];
  return (
    <div className="overlay" onClick={onClose}>
      <div className="modal" style={{ maxWidth: 520 }} onClick={(e) => e.stopPropagation()}>
        <div className="modal-head"><span><Zap size={14} style={{ marginRight: 6, verticalAlign: "-2px" }} />Keyboard shortcuts &amp; commands</span><button className="icon-btn" onClick={onClose}><X size={16} /></button></div>
        <div style={{ padding: "10px 22px 18px", display: "grid", gridTemplateColumns: "1fr 1fr", gap: "0 20px" }}>
          <div>
            <div className="ob-label" style={{ marginBottom: 8 }}>Keyboard</div>
            {shortcuts.map(([k, d]) => (
              <div key={k} className="shortcut-row">
                <kbd className="shortcut-key">{k}</kbd>
                <span className="row-sub">{d}</span>
              </div>
            ))}
          </div>
          <div>
            <div className="ob-label" style={{ marginBottom: 8 }}>Command bar</div>
            {cmds.map(([k, d]) => (
              <div key={k} className="shortcut-row">
                <code className="shortcut-cmd mono">{k}</code>
                <span className="row-sub">{d}</span>
              </div>
            ))}
          </div>
        </div>
        <div className="modal-foot"><button className="btn btn-gold btn-sm" onClick={onClose}>Got it</button></div>
      </div>
    </div>
  );
}

// ─── voice picker ────────────────────────────────────────────────────────────

function VoicePicker({ current, onSelect, onClose }: { current: string; onSelect: (uri: string) => void; onClose: () => void }) {
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([]);
  const [preview, setPreview] = useState("");

  useEffect(() => {
    const load = () => {
      const all = window.speechSynthesis.getVoices();
      const en = all.filter((v) => v.lang.startsWith("en")).sort((a, b) => (a.localService ? -1 : 1) - (b.localService ? -1 : 1) || a.name.localeCompare(b.name));
      setVoices(en.length ? en : all);
    };
    load();
    window.speechSynthesis.onvoiceschanged = load;
  }, []);

  const tryVoice = (v: SpeechSynthesisVoice) => {
    window.speechSynthesis.cancel();
    const utt = new SpeechSynthesisUtterance("BOB online. All systems nominal. Ready for commands.");
    utt.voice = v;
    utt.rate = 1.05;
    setPreview(v.voiceURI);
    window.speechSynthesis.speak(utt);
  };

  return (
    <div className="overlay" onClick={onClose}>
      <div className="modal" style={{ maxWidth: 480 }} role="dialog" aria-modal="true" onClick={(e) => e.stopPropagation()}>
        <div className="modal-head"><span><Settings size={14} style={{ marginRight: 6, verticalAlign: "-2px" }} />Voice selection</span><button className="icon-btn" onClick={onClose}><X size={16} /></button></div>
        <div style={{ padding: "6px 22px 14px", maxHeight: 400, overflowY: "auto" }}>
          <div className="row-sub" style={{ marginBottom: 12 }}>Pick BOB&apos;s voice. Click a voice to preview it, then select.</div>
          {voices.length === 0 && <div className="row-sub">No voices found — try Chrome or Edge.</div>}
          {voices.map((v) => (
            <div key={v.voiceURI} className={`voice-opt${current === v.voiceURI ? " voice-opt-on" : ""}${preview === v.voiceURI ? " voice-opt-preview" : ""}`}>
              <div className="voice-opt-info" onClick={() => tryVoice(v)}>
                <span className="voice-opt-name">{v.name}</span>
                <span className="voice-opt-meta mono">{v.lang}{v.localService ? " · local" : " · cloud"}</span>
              </div>
              <button className="btn btn-gold btn-sm" style={{ flexShrink: 0 }} onClick={() => { onSelect(v.voiceURI); onClose(); }}>{current === v.voiceURI ? "✓ Selected" : "Select"}</button>
            </div>
          ))}
        </div>
        <div className="modal-foot">
          <button className="btn btn-sm" onClick={() => { onSelect(""); onClose(); }}>Reset to default</button>
          <button className="btn btn-gold btn-sm" onClick={onClose}>Done</button>
        </div>
      </div>
    </div>
  );
}

// ─── messages view ────────────────────────────────────────────────────────────

const MSG_CAT_TONE: Record<string, string> = { lead: "cyan", cash_signal: "gold", customer_thread: "green", sms: "gold", email: "dim" };

function MessagesView({ messages, data, onMarkRead }: { messages: BobMessage[]; data: BobData; onMarkRead: (ids: string[]) => Promise<void> }) {
  const [filter, setFilter] = useState<"all" | "sms" | "email">("all");
  const [markingAll, setMarkingAll] = useState(false);

  const shown = messages.filter((m) => filter === "all" ? true : m.source === filter);
  const unread = messages.filter((m) => !m.isRead).length;
  const smsCount = messages.filter((m) => m.source === "sms").length;
  const emailCount = messages.filter((m) => m.source === "email").length;

  const markAll = async () => {
    setMarkingAll(true);
    await onMarkRead([]);
    setMarkingAll(false);
  };

  return (
    <div>
      <div className="view-head">
        <h2 className="display">Messages{unread > 0 ? <span className="badge mono" style={{ marginLeft: 10 }}>{unread} unread</span> : null}</h2>
        {unread > 0 && <button className="btn btn-sm" disabled={markingAll} onClick={markAll}>{markingAll ? "Marking…" : "Mark all read"}</button>}
      </div>
      <div className="honesty">
        SMS messages arrive via Twilio webhook. Email signals come from Gmail inbox scans.
        BOB <b>never sends messages automatically</b> — everything goes through the outbox.
      </div>
      <div className="msg-filter-bar">
        {(["all", "sms", "email"] as const).map((f) => (
          <button key={f} className={`chip${filter === f ? " chip-gold" : ""}`} onClick={() => setFilter(f)}>
            {f === "all" ? `All (${messages.length})` : f === "sms" ? `SMS (${smsCount})` : `Email (${emailCount})`}
          </button>
        ))}
      </div>
      {shown.length === 0 ? (
        <div className="empty">
          <MessageSquare size={22} strokeWidth={1.5} />
          <div className="empty-t">No {filter === "all" ? "" : filter + " "}messages yet</div>
          <div className="empty-s">{filter === "sms" ? "Configure your Twilio webhook to start receiving SMS." : filter === "email" ? "Run an inbox scan to pull in email signals." : "SMS arrives via Twilio. Email signals appear after inbox scans."}</div>
        </div>
      ) : (
        <div className="rows">
          {shown.map((m) => {
            const cust = m.customerId ? data.customers.find((c) => c.id === m.customerId) : null;
            return (
              <div key={m.id} className={`row msg-row${!m.isRead ? " msg-unread" : ""}`} onClick={() => !m.isRead && onMarkRead([m.id])}>
                <div className="row-main">
                  <div className="row-title">
                    {!m.isRead && <span className="msg-dot" />}
                    {m.subject || m.from || "Message"}
                    {m.category && m.category !== "sms" && <Pill tone={MSG_CAT_TONE[m.category] || "dim"}>{m.category.replace("_", " ")}</Pill>}
                  </div>
                  <div className="row-sub">{m.from}{cust ? ` · ${cust.name}` : ""} · {new Date(m.receivedAt).toLocaleDateString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}</div>
                  {(m.summary || m.body) && <div className="row-sub" style={{ marginTop: 2 }}>{(m.summary || m.body).slice(0, 120)}</div>}
                </div>
                <div className="row-side">
                  <Pill tone={m.source === "sms" ? "gold" : "dim"}>{m.source.toUpperCase()}</Pill>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

// ─── api helpers ─────────────────────────────────────────────────────────────

async function apiFetch(path: string, opts?: RequestInit) {
  const res = await fetch(path, opts);
  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new Error(text || `API ${res.status}`);
  }
  return res.json();
}

const JSON_OPTS = (body: unknown): RequestInit => ({
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify(body),
});

// ─── sub-components ───────────────────────────────────────────────────────────

function Pill({ tone, children }: { tone: string; children: React.ReactNode }) {
  return <span className={`pill pill-${tone}`}>{children}</span>;
}

function Empty({ title, sub, action, onAction }: { title: string; sub: string; action?: string; onAction?: () => void }) {
  return (
    <div className="empty">
      <Database size={22} strokeWidth={1.5} />
      <div className="empty-t">{title}</div>
      <div className="empty-s">{sub}</div>
      {action && <button className="btn btn-gold" onClick={onAction}><Plus size={14} /> {action}</button>}
    </div>
  );
}

function useCountUp(target: number, dur = 950) {
  const [v, setV] = useState(0);
  const prev = useRef(0);
  useEffect(() => {
    const from = prev.current, to = Number(target) || 0;
    prev.current = to;
    if (from === to) { setV(to); return; }
    if (typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) { setV(to); return; }
    const t0 = performance.now();
    let raf: number;
    const step = (t: number) => {
      const p = Math.min(1, (t - t0) / dur);
      const e = 1 - Math.pow(1 - p, 3);
      setV(from + (to - from) * e);
      if (p < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [target, dur]);
  return v;
}

function Count({ v, money }: { v: number; money?: boolean }) {
  const n = useCountUp(Number(v) || 0);
  return <>{money ? fmt$(n) : Math.round(n)}</>;
}

function Gauge({ value, label }: { value: number; label: string }) {
  const av = useCountUp(value);
  const r = 44, c = 2 * Math.PI * r, off = c * (1 - Math.min(100, Math.max(0, av)) / 100);
  return (
    <svg viewBox="0 0 110 110" className="gauge" aria-label={`${label} ${value}`}>
      <circle cx="55" cy="55" r={r + 6} className="gauge-ring" />
      <circle cx="55" cy="55" r={r} className="gauge-bg" />
      <circle cx="55" cy="55" r={r} className="gauge-fg" strokeDasharray={c} strokeDashoffset={off} />
      <text x="55" y="54" className="gauge-num">{Math.round(av)}</text>
      <text x="55" y="72" className="gauge-lbl">{label}</text>
    </svg>
  );
}

function Ticker({ data }: { data: BobData }) {
  const items: string[] = [];
  data.invoices.filter((i) => bal(i) > 0).forEach((i) => items.push(`INV ${i.invoiceNumber || "—"} · ${cName(data, i.customerId).toUpperCase()} · ${fmt$(bal(i))} OPEN`));
  data.leads.filter((l) => !["won", "lost"].includes(l.status) && Number(l.estimatedValue) > 0).forEach((l) => items.push(`EST · ${l.name.toUpperCase()} · ${fmt$(l.estimatedValue)} PIPELINE`));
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

function Boot({ data }: { data: BobData }) {
  const [done, setDone] = useState(false);
  const [fading, setFading] = useState(false);
  const [line, setLine] = useState(0);
  useEffect(() => {
    if (typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) { setDone(true); return; }
    const iv = setInterval(() => setLine((l) => l + 1), 260);
    const fade = setTimeout(() => setFading(true), 2400);
    const to = setTimeout(() => setDone(true), 3150);
    return () => { clearInterval(iv); clearTimeout(fade); clearTimeout(to); };
  }, []);
  if (done) return null;
  const ar = data.invoices.reduce((s, i) => s + bal(i), 0);
  const pipe = data.leads.filter((l) => !["won", "lost"].includes(l.status)).reduce((s, l) => s + (Number(l.estimatedValue) || 0), 0);
  const lines = [
    "INITIALIZING BUSINESS OPERATING BRAIN…",
    "LOADING BUSINESS GRAPH…",
    `CUSTOMERS: ${data.customers.length} · JOBS: ${data.jobs.length} · INVOICES: ${data.invoices.length}`,
    `OPEN AR: ${fmt$(ar)} · PIPELINE: ${fmt$(pipe)}`,
    "NEURAL SPHERE: MATERIALIZING…",
    "COMMAND ROUTER: ONLINE · AI CORE: LIVE",
    "ALL SYSTEMS NOMINAL — WELCOME BACK, LENNY",
  ];
  return (
    <div className={`boot${fading ? " boot-out" : ""}`}>
      <div className="boot-inner">
        <div className="boot-logo">B·O·B</div>
        {lines.slice(0, line).map((l, i) => <div key={i} className={`boot-line${i === 4 ? " highlight" : ""}`}>▸ {l}</div>)}
        <div className="boot-bar"><div className="boot-fill" /></div>
      </div>
    </div>
  );
}

function MorningReport({ data }: { data: BobData }) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [report, setReport] = useState<{ date: string; text: string } | null>(null);
  const [copied, setCopied] = useState(false);
  const fresh = report?.date === todayStr();
  const gen = async () => {
    setBusy(true); setErr("");
    try {
      const d = await apiFetch("/api/morning-report", { method: "POST" });
      setReport({ date: todayStr(), text: d.text || "" });
    } catch { setErr("Report engine hit an error — try again."); }
    setBusy(false);
  };
  const copyRep = async () => {
    if (!report) return;
    try { await navigator.clipboard.writeText(report.text); setCopied(true); setTimeout(() => setCopied(false), 1500); } catch { }
  };
  void data;
  return (
    <div className="bsec report-panel">
      <div className="bsec-head"><Sparkles size={14} /><span>AI morning report</span>
        {fresh && <button className="chip report-copy" onClick={copyRep}>{copied ? "Copied!" : "Copy"}</button>}
        <button className="chip chip-gold report-btn" onClick={gen} disabled={busy}>{busy ? "Analyzing…" : fresh ? "Regenerate" : "Generate today's report"}</button>
      </div>
      {fresh && report ? <div className="report-body">{report.text}</div> : <div className="row-sub">{busy ? "BOB is reading every record in the business…" : "One tap — BOB reads the entire business graph and writes today's CEO report."}{err ? " " + err : ""}</div>}
    </div>
  );
}

function EntityForm({ type, record, data, onSave, onClose }: { type: string; record?: AnyRecord; data: BobData; onSave: (form: AnyRecord) => void; onClose: () => void }) {
  const fields = FIELDS[type] || [];
  const init: AnyRecord = {};
  fields.forEach((f) => {
    let val = record?.[f.n] ?? (f.t === "select" ? (f.o?.[0] ?? "") : "");
    if (f.t === "date" && val) val = String(val).slice(0, 10);
    init[f.n] = val ?? "";
  });
  const [form, setForm] = useState<AnyRecord>(init);
  const boxRef = useRef<HTMLDivElement>(null);
  useEffect(() => { const el = boxRef.current?.querySelector("input,select,textarea") as HTMLElement; el?.focus(); }, []);
  const set = (n: string, v: unknown) => setForm((p) => ({ ...p, [n]: v }));
  const missing = fields.filter((f) => f.req && !String(form[f.n] || "").trim());
  return (
    <div className="overlay" onClick={onClose}>
      <div className="modal" ref={boxRef} role="dialog" aria-modal="true" onClick={(e) => e.stopPropagation()}>
        <div className="modal-head">
          <span className="display">{record ? "Edit" : "Add"} {LABELS[type]?.replace(/s$/, "").toLowerCase()}</span>
          <button className="icon-btn" onClick={onClose}><X size={16} /></button>
        </div>
        <div className="modal-grid">
          {fields.map((f) => (
            <label key={f.n} className={f.t === "textarea" ? "span2" : ""}>
              <span className="flabel">{f.l}{f.req ? " *" : ""}</span>
              {f.t === "select" ? (
                <select value={String(form[f.n] || "")} onChange={(e) => set(f.n, e.target.value)}>
                  {f.o?.map((o) => <option key={o} value={o}>{o}</option>)}
                </select>
              ) : f.t === "ref" ? (
                <select value={String(form[f.n] || "")} onChange={(e) => set(f.n, e.target.value)}>
                  <option value="">— none —</option>
                  {(f.ref === "customers" ? data.customers : f.ref === "jobs" ? data.jobs : []).map((r) => (
                    <option key={r.id} value={r.id}>{(r as { name?: string; title?: string }).name || (r as { name?: string; title?: string }).title}</option>
                  ))}
                </select>
              ) : f.t === "textarea" ? (
                <textarea rows={3} value={String(form[f.n] || "")} onChange={(e) => set(f.n, e.target.value)} />
              ) : (
                <input type={f.t === "number" ? "number" : f.t === "date" ? "date" : "text"} value={String(form[f.n] || "")} onChange={(e) => set(f.n, e.target.value)} />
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

interface RowConfig {
  title: string;
  sub: string;
  right: string;
  pill: { t: string; v: string } | null;
  warn?: string;
}

function rowFor(type: string, r: AnyRecord, data: BobData): RowConfig {
  const s = (v: unknown) => String(v ?? "");
  switch (type) {
    case "customers": return { title: s(r.name), sub: ([r.phone, r.address] as string[]).filter(Boolean).join(" · ") || s(r.notes), right: "", pill: r.tags ? { t: "dim", v: s(r.tags) } : null };
    case "jobs": return { title: s(r.title), sub: cName(data, r.customerId as string) + (r.nextAction ? " · next: " + s(r.nextAction) : ""), right: fmt$(r.amount as number), pill: { t: toneFor(r.status as string), v: s(r.status) }, warn: s(r.blockers).trim() };
    case "invoices": { const st = invStatus(r as unknown as BobInvoice); return { title: `#${s(r.invoiceNumber) || "—"} · ${cName(data, r.customerId as string)}`, sub: `due ${dateStr(r.dueDate as string)}` + (r.notes ? " · " + s(r.notes) : ""), right: fmt$(bal(r as unknown as BobInvoice)) + " due", pill: { t: toneFor(st), v: st } }; }
    case "leads": return { title: s(r.name), sub: ([r.serviceNeeded, r.source] as string[]).filter(Boolean).join(" · "), right: fmt$(r.estimatedValue as number), pill: { t: toneFor(r.status as string), v: s(r.status) } };
    case "followups": return { title: cName(data, r.customerId as string), sub: s(r.message), right: dateStr(r.dueDate as string), pill: { t: toneFor(r.status === "done" ? "done" : s(r.priority)), v: r.status === "done" ? "done" : s(r.priority) } };
    case "memories": return { title: s(r.title), sub: s(r.content), right: "", pill: { t: (r.importance as string) === "high" ? "gold" : "dim", v: s(r.category) } };
    case "specialists": return { title: s(r.name), sub: ([r.trade, r.nextAction] as string[]).filter(Boolean).join(" · "), right: s(r.phone), pill: { t: toneFor(r.onboarding as string), v: s(r.onboarding) }, warn: (r.profileStatus as string) === "incomplete" ? "profile incomplete" : "" };
    default: return { title: s(r.subject || r.recipient), sub: s(r.body), right: "", pill: { t: toneFor(r.status as string), v: s(r.status) } };
  }
}

function ListView({ type, data, onAdd, onEdit, onDelete, extraHead, rowAction }: {
  type: string; data: BobData; onAdd: () => void; onEdit: (r: AnyRecord) => void; onDelete: (r: AnyRecord) => void;
  extraHead?: React.ReactNode; rowAction?: (r: AnyRecord) => Array<{ label: string; gold?: boolean; onClick: () => void }> | null;
}) {
  const rows = (data as unknown as Record<string, AnyRecord[]>)[type] || [];
  return (
    <div>
      <div className="view-head">
        <h2 className="display">{LABELS[type]}</h2>
        <button className="btn btn-gold" onClick={onAdd}><Plus size={14} /> Add</button>
      </div>
      {extraHead}
      {rows.length === 0 ? (
        <Empty title={`No ${LABELS[type].toLowerCase()} yet`} sub="Add the first one — every record here feeds the briefing and the command router." action={`Add ${LABELS[type].replace(/s$/, "").toLowerCase()}`} onAction={onAdd} />
      ) : (
        <div className="rows">
          {rows.map((r) => {
            const row = rowFor(type, r, data);
            const actions = rowAction ? [].concat(rowAction(r) as never || []).filter(Boolean) : [];
            return (
              <div key={r.id as string} className="row" onClick={() => onEdit(r)}>
                <div className="row-main">
                  <div className="row-title">{row.title}</div>
                  {row.sub && <div className="row-sub">{row.sub}</div>}
                  {row.warn && <div className="row-warn"><AlertTriangle size={12} /> {row.warn}</div>}
                </div>
                <div className="row-side">
                  {row.right && <span className="mono row-right">{row.right}</span>}
                  {row.pill && <Pill tone={row.pill.t}>{row.pill.v}</Pill>}
                  {(actions as Array<{ label: string; gold?: boolean; onClick: () => void }>).map((a, i) => (
                    <button key={i} className={`btn btn-sm ${a.gold ? "btn-gold" : "btn-green"}`} onClick={(e) => { e.stopPropagation(); a.onClick(); }}>{a.label}</button>
                  ))}
                  <button className="icon-btn" onClick={(e) => { e.stopPropagation(); onDelete(r); }}><Trash2 size={14} /></button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

function CommandView({ feed, go }: { feed: FeedEntry[]; go: (v: View) => void }) {
  return (
    <div>
      <div className="view-head"><h2 className="display">Command</h2></div>
      {feed.length === 0 ? (
        <Empty title="The router is listening" sub={'Type a command in the gold bar above. Try "what needs attention today" or "show overdue invoices" or "draft follow-up for [customer]".'} />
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
                {e.res.goto && <button className="btn btn-sm" onClick={() => go(e.res.goto as View)}>Open {LABELS[e.res.goto] || e.res.goto} <ChevronRight size={12} /></button>}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function Outbox({ data, refresh, onAdd }: { data: BobData; refresh: () => Promise<void>; onAdd: () => void }) {
  const [copied, setCopied] = useState("");
  const setStatus = async (a: BobApproval, status: string) => {
    await apiFetch(`/api/approvals/${a.id}`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...a, status }) });
    await refresh();
  };
  const del = async (a: BobApproval) => {
    await apiFetch(`/api/approvals/${a.id}`, { method: "DELETE" });
    await refresh();
  };
  const copy = async (a: BobApproval) => {
    try { await navigator.clipboard.writeText(a.body); setCopied(a.id); setTimeout(() => setCopied(""), 1500); } catch { }
  };
  const groups: [string, string][] = [["pending", "Waiting for your approval"], ["approved", "Approved — ready to send manually"], ["rejected", "Rejected"]];
  return (
    <div>
      <div className="view-head"><h2 className="display">Approval Outbox</h2><button className="btn btn-gold" onClick={onAdd}><Plus size={14} /> New draft</button></div>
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
                  <div><div className="row-title">{a.subject || "(no subject)"} <Pill tone={toneFor(a.type)}>{a.type}</Pill></div><div className="row-sub">To: {a.recipient}</div></div>
                  <Pill tone={toneFor(a.status)}>{a.status}</Pill>
                </div>
                <div className="ob-body">{a.body}</div>
                <div className="btn-row">
                  {st === "pending" && <>
                    <button className="btn btn-green btn-sm" onClick={() => setStatus(a, "approved")}><Check size={13} /> Approve</button>
                    <button className="btn btn-sm" onClick={() => setStatus(a, "rejected")}><X size={13} /> Reject</button>
                  </>}
                  {st === "approved" && <>
                    <button className="btn btn-sm" onClick={() => copy(a)}><Copy size={13} /> {copied === a.id ? "Copied!" : "Copy message"}</button>
                    {(() => {
                      const phone = digits((String(a.recipient || "").match(/\(([^)]+)\)/) || [])[1] || "");
                      const cust = data.customers.find((x) => x.id === a.relatedId) || data.customers.find((x) => normName(x.name) && String(a.recipient || "").toLowerCase().includes(normName(x.name)));
                      if (a.type === "email" && cust?.email) return <a className="btn btn-gold btn-sm" href={`mailto:${cust.email}?subject=${encodeURIComponent(a.subject || "")}&body=${encodeURIComponent(a.body || "")}`}><Send size={13} /> Open in email</a>;
                      const ph = phone || digits(cust?.phone || "");
                      if (ph.length >= 7) return <a className="btn btn-gold btn-sm" href={`sms:${ph}?&body=${encodeURIComponent(a.body || "")}`}><Send size={13} /> Open in Messages</a>;
                      return null;
                    })()}
                  </>}
                  <button className="icon-btn" onClick={() => del(a)}><Trash2 size={13} /></button>
                </div>
              </div>
            ))}
          </div>
        );
      })}
    </div>
  );
}

function StrategyView({ data }: { data: BobData }) {
  const [msgs, setMsgs] = useState<{ role: string; content: string }[]>([]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const endRef = useRef<HTMLDivElement>(null);
  useEffect(() => { endRef.current?.scrollIntoView({ behavior: "smooth" }); }, [msgs, busy]);
  void data;
  const send = async () => {
    const q = input.trim();
    if (!q || busy) return;
    const next = [...msgs, { role: "user", content: q }];
    setMsgs(next); setInput(""); setBusy(true);
    try {
      const d = await apiFetch("/api/strategy", JSON_OPTS({ messages: next }));
      setMsgs((m) => [...m, { role: "assistant", content: d.text || "No answer — try again." }]);
    } catch {
      setMsgs((m) => [...m, { role: "assistant", content: "Strategy engine hit an error. Try again in a moment." }]);
    }
    setBusy(false);
  };
  return (
    <div>
      <div className="view-head"><h2 className="display">Strategy</h2></div>
      <div className="honesty">Live AI module. Answers are grounded only in the data you've fed BOB — thin data means thin strategy, so keep the engine fed.</div>
      {msgs.length === 0 && <Empty title="Think out loud" sub={'Ask things like "what has the highest ROI right now", "what should I delegate this week", or "where am I bleeding time or money".'} />}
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

function MiniRow({ title, sub, right, pill, onClick }: { title: string; sub?: string; right?: string; pill?: { t: string; v: string }; onClick?: () => void }) {
  return (
    <div className="row" onClick={onClick} style={onClick ? {} : { cursor: "default" }}>
      <div className="row-main"><div className="row-title">{title}</div>{sub && <div className="row-sub">{sub}</div>}</div>
      <div className="row-side">{right && <span className="mono row-right">{right}</span>}{pill && <Pill tone={pill.t}>{pill.v}</Pill>}</div>
    </div>
  );
}

function Dossier({ id, data, go, onEdit, onDraft }: { id: string; data: BobData; go: (v: View) => void; onEdit: (r: BobCustomer) => void; onDraft: (c: BobCustomer) => void }) {
  const c = data.customers.find((x) => x.id === id);
  if (!c) return <Empty title="Customer not found" sub="They may have been deleted." />;
  const jobs = data.jobs.filter((j) => j.customerId === id);
  const invs = data.invoices.filter((i) => i.customerId === id);
  const fups = data.followups.filter((f) => f.customerId === id);
  const drafts = data.approvals.filter((a) => a.relatedId === id);
  const mems = relatedMemories(data, c.name);
  const owed = invs.reduce((s, i) => s + bal(i), 0);
  const risk = custRisk(data, c);
  const tl = buildTimeline(data, id);
  const touch = daysSince(lastTouch(data, id));
  const Block = ({ title, children, count }: { title: string; children: React.ReactNode; count?: number }) => (
    <div className="dos-block"><div className="ob-label">{title}{typeof count === "number" ? ` · ${count}` : ""}</div>{children}</div>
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
            {c.email && c.address ? " · " : ""}{c.address || ""}
            {!c.phone && !c.email && !c.address ? "No contact info on file" : ""}
          </div>
          <div className="row-sub">{jobs.length} job{jobs.length !== 1 ? "s" : ""} · {fmt$(owed)} outstanding · last activity {touch === null ? "—" : touch === 0 ? "today" : touch + " days ago"}{c.tags ? " · " + c.tags : ""}</div>
        </div>
        <div className="btn-row">
          <button className="btn btn-gold btn-sm" onClick={() => onDraft(c)}><Send size={13} /> Draft follow-up</button>
          <button className="btn btn-sm" onClick={() => onEdit(c)}><Pencil size={13} /> Edit</button>
        </div>
      </div>
      {mems.length > 0 && (<div className="focus-card"><div className="focus-label">What BOB remembers</div>{mems.map((m) => <div key={m.id} className="focus-line"><span className="focus-num mono">●</span>{m.content}</div>)}</div>)}
      {c.notes && <div className="honesty">Notes: {c.notes}</div>}
      <Block title="Jobs" count={jobs.length}>
        {jobs.length === 0 ? <div className="row-sub">No jobs yet.</div> : <div className="rows">{jobs.map((j) => <MiniRow key={j.id} title={j.title} sub={(j.blockers || "").trim() ? "⚠ " + j.blockers : j.nextAction || j.scope || undefined} right={fmt$(j.amount)} pill={{ t: toneFor(j.status), v: j.status }} onClick={() => go("jobs")} />)}</div>}
      </Block>
      <Block title="Invoices" count={invs.length}>
        {invs.length === 0 ? <div className="row-sub">No invoices yet.</div> : <div className="rows">{invs.map((i) => { const st = invStatus(i); return <MiniRow key={i.id} title={`#${i.invoiceNumber || "—"} · ${fmt$(i.amount)}`} sub={`due ${dateStr(i.dueDate)}`} right={fmt$(bal(i)) + " open"} pill={{ t: toneFor(st), v: st }} onClick={() => go("invoices")} />; })}</div>}
      </Block>
      <Block title="Follow-ups" count={fups.length}>
        {fups.length === 0 ? <div className="row-sub">{owed > 0 ? "⚠ Money is owed and nothing is scheduled to chase it." : "None scheduled."}</div> : <div className="rows">{fups.map((f) => <MiniRow key={f.id} title={f.message} sub={"due " + dateStr(f.dueDate)} pill={{ t: toneFor(f.status === "done" ? "done" : f.priority), v: f.status === "done" ? "done" : f.priority }} onClick={() => go("followups")} />)}</div>}
      </Block>
      <Block title="Drafts" count={drafts.length}>
        {drafts.length === 0 ? <div className="row-sub">No drafts for this customer.</div> : <div className="rows">{drafts.map((a) => <MiniRow key={a.id} title={a.subject || a.type} sub={a.body} pill={{ t: toneFor(a.status), v: a.status }} onClick={() => go("approvals")} />)}</div>}
      </Block>
      <Block title="Timeline" count={tl.length}>
        <div className="tl">{tl.map((e, i) => <div key={i} className="tl-item"><span className="mono tl-date">{dateStr(e.date)}</span><span>{e.label}</span></div>)}</div>
      </Block>
    </div>
  );
}

function DataView({ data, refresh, go, onConfirm, onToast }: { data: BobData; refresh: () => Promise<void>; go: (v: View) => void; onConfirm?: (msg: string, fn: () => void) => void; onToast?: (text: string, type?: "success" | "error" | "info") => void }) {
  const [step, setStep] = useState(0);
  const [target, setTarget] = useState("customers");
  const [csv, setCsv] = useState<{ headers: string[]; rows: AnyRecord[] } | null>(null);
  const [mapping, setMapping] = useState<Record<string, string>>({});
  const [opts, setOpts] = useState({ allowDup: false, autoCreate: true });
  const [report, setReport] = useState<Record<string, number> & { target?: string } | null>(null);
  const [pasted, setPasted] = useState("");
  const [builderMsg, setBuilderMsg] = useState("");
  const [restoreMsg, setRestoreMsg] = useState("");
  const [restoreBusy, setRestoreBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const restoreRef = useRef<HTMLInputElement>(null);
  const health = useMemo(() => buildHealth(data), [data]);
  const ready = useMemo(() => readiness(data), [data]);
  const T = IMPORT_TARGETS[target];
  const mapFields = csv ? [...T.fields, ...(T.link ? LINK_FIELDS : [])] : [];

  const handleParse = (text: string) => {
    const p = Papa.parse(String(text).trim(), { header: true, skipEmptyLines: true });
    if (!p.data || !p.data.length) { setBuilderMsg("No rows found in that CSV — check the file and try again."); return; }
    const orig = (p.meta.fields || []) as string[];
    const lc = orig.map((x) => String(x).toLowerCase());
    let headers = [...orig], rows = p.data as AnyRecord[];
    const fI = lc.findIndex((x) => x.includes("first name")), lI = lc.findIndex((x) => x.includes("last name"));
    if (fI > -1 && lI > -1) { const fk = orig[fI], lk = orig[lI]; headers = [...headers, "Full Name (combined)"]; rows = rows.map((r) => ({ ...r, "Full Name (combined)": ((r[fk] || "") + " " + (r[lk] || "")).trim() })); }
    const sI = lc.findIndex((x) => x.includes("street") || x === "address 1" || x.includes("address line"));
    if (sI > -1) { const parts = [orig[sI], orig[lc.indexOf("city")], orig[lc.indexOf("state")], orig[lc.indexOf("zip")]].filter(Boolean); headers = [...headers, "Full Address (combined)"]; rows = rows.map((r) => ({ ...r, "Full Address (combined)": parts.map((k) => (r as AnyRecord)[k]).filter(Boolean).join(", ") })); }
    setCsv({ headers, rows }); setMapping(guessMapping(target, headers)); setBuilderMsg(""); setStep(2);
  };

  const mapped = csv && step >= 3 ? mapRows(target, csv, mapping, data) : [];
  const stats = mapped.length ? { ok: mapped.filter((r) => !(r.__errors as string[]).length && (!r.__dup || opts.allowDup)).length, err: mapped.filter((r) => (r.__errors as string[]).length).length, dup: mapped.filter((r) => r.__dup).length, warn: mapped.filter((r) => (r.__warns as string[]).length && !(r.__errors as string[]).length).length } : null;

  const doImport = async () => {
    const rows = mapRows(target, csv!, mapping, data);
    try {
      const res = await apiFetch("/api/import", JSON_OPTS({ target, rows, opts }));
      await refresh();
      setReport({ ...res, target });
      setStep(6);
    } catch (err) { setBuilderMsg("Import failed — " + String(err)); }
  };

  const runBuilder = async () => {
    try {
      const res = await apiFetch("/api/relationship-builder", { method: "POST" });
      await refresh();
      setBuilderMsg(res.linked ? `Relationship builder connected ${res.linked} record${res.linked > 1 ? "s" : ""} to customers.` : "No new connections found — unlinked records have no name/email/phone/address match yet.");
    } catch { setBuilderMsg("Relationship builder hit an error."); }
  };

  const doRestore = (file: File) => {
    const run = async () => {
      setRestoreBusy(true); setRestoreMsg("");
      try {
        const text = await file.text();
        const json = JSON.parse(text);
        await apiFetch("/api/restore", JSON_OPTS(json));
        await refresh();
        setRestoreMsg("Restore complete — BOB is now running on the backup data.");
        onToast?.("Restore complete.", "success");
      } catch (e) { setRestoreMsg("Restore failed: " + String(e)); }
      setRestoreBusy(false);
    };
    if (onConfirm) {
      onConfirm("Restore from backup? This will REPLACE all current BOB data with the contents of this file. This cannot be undone.", run);
    } else {
      if (window.confirm("Restore from backup? This will REPLACE all current BOB data. This cannot be undone.")) run();
    }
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
          <div className="bsec-head"><Database size={14} /><span>Backups &amp; exports</span></div>
          <p className="row-sub" style={{ lineHeight: 1.6 }}>BOB holds your real business data — protect it. Download a full backup after every work session.</p>
          <div className="btn-row">
            <button className="btn btn-gold btn-sm" onClick={async () => { const d = await apiFetch("/api/backup"); download(`bob-backup-${todayStr()}.json`, JSON.stringify(d, null, 2), "application/json"); }}>Full backup (JSON)</button>
            <button className="btn btn-sm" disabled={restoreBusy} onClick={() => restoreRef.current?.click()}>{restoreBusy ? "Restoring…" : "Restore from backup"}</button>
            <input ref={restoreRef} type="file" accept=".json,application/json" style={{ display: "none" }} onChange={(e) => { const f = e.target.files?.[0]; if (f) doRestore(f); e.target.value = ""; }} />
          </div>
          <div className="btn-row" style={{ marginTop: 6 }}>
            {(["customers", "jobs", "invoices"] as const).map((k) => (
              <button key={k} className="btn btn-sm" onClick={() => download(`bob-${k}-${todayStr()}.csv`, Papa.unparse(data[k] as unknown as object[]), "text/csv")}>{LABELS[k]} CSV</button>
            ))}
          </div>
          {restoreMsg && <div className="row-sub" style={{ marginTop: 8, color: restoreMsg.includes("failed") ? "var(--red)" : "var(--green)" }}>{restoreMsg}</div>}
        </div>
      </div>
      <div className="dos-block" style={{ marginTop: 18 }}>
        <div className="ob-label">Data health{health.length ? ` · ${health.length} issue${health.length > 1 ? "s" : ""}` : " · clean"}</div>
        {health.length === 0 ? <div className="row-sub">No data quality issues found.</div> : (
          <div className="rows">{health.map((h, i) => (
            <div key={i} className="row" onClick={() => go(h.goto as View)}>
              <div className="row-main"><div className="row-title"><AlertTriangle size={13} style={{ verticalAlign: "-2px", marginRight: 6 }} />{h.label}</div></div>
              <div className="row-side"><ChevronRight size={14} /></div>
            </div>
          ))}</div>
        )}
      </div>
      <div className="honesty">Housecall Pro: export Customers, Jobs, or Invoices as CSV from HCP, then import here. BOB maps HCP's column names automatically.</div>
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
            <option value="customers">Customers</option><option value="jobs">Jobs</option><option value="invoices">Invoices</option><option value="leads">Leads</option>
          </select>
          <div className="btn-row">
            <button className="btn btn-gold" onClick={() => fileRef.current?.click()}><Upload size={14} /> Choose CSV file</button>
            <input ref={fileRef} type="file" accept=".csv,text/csv" style={{ display: "none" }} onChange={(e) => { const f = e.target.files?.[0]; if (!f) return; const rd = new FileReader(); rd.onload = () => handleParse(rd.result as string); rd.readAsText(f); }} />
          </div>
          <div className="ob-label" style={{ margin: "16px 0 6px" }}>Or paste CSV text</div>
          <textarea className="wiz-paste" rows={6} value={pasted} onChange={(e) => setPasted(e.target.value)} placeholder={"Name,Mobile Phone,Email,Street,City\nMarcus Webb,754-555-0188,m.webb@example.com,123 Sunrise Blvd,Sunrise"} />
          <div className="btn-row"><button className="btn btn-gold btn-sm" disabled={!pasted.trim()} onClick={() => handleParse(pasted)}>Parse pasted CSV</button></div>
          {builderMsg && <div className="honesty" style={{ marginTop: 10 }}>{builderMsg}</div>}
        </div>
      )}
      {step === 2 && csv && (
        <div className="dos-block">
          <div className="row-sub" style={{ marginBottom: 12 }}>{csv.rows.length} rows found. Match BOB's fields to your CSV columns.</div>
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
        </div>
      )}
      {step === 3 && csv && (
        <div className="dos-block">
          <div className="row-sub" style={{ marginBottom: 10 }}>First {Math.min(8, mapped.length)} of {mapped.length} rows:</div>
          <div className="imp-wrap">
            <table className="imp-table"><thead><tr>{mapFields.filter((f) => mapping[f]).map((f) => <th key={f}>{f.replace(/_/g, " ")}</th>)}<th>flags</th></tr></thead>
              <tbody>{mapped.slice(0, 8).map((r, i) => (<tr key={i}>{mapFields.filter((f) => mapping[f]).map((f) => <td key={f}>{String(r[f] ?? "")}</td>)}<td>{(r.__errors as string[]).length ? "✗ " + (r.__errors as string[]).join("; ") : r.__dup ? "≈ duplicate" : (r.__warns as string[]).length ? "⚠" : "✓"}</td></tr>))}</tbody>
            </table>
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
            <div className="bsec bsec-green"><div className="bsec-head"><Check size={14} /><span>Ready</span></div><div className="score-num mono">{stats.ok}</div></div>
            <div className="bsec bsec-gold"><div className="bsec-head"><AlertTriangle size={14} /><span>Warnings</span></div><div className="score-num mono">{stats.warn}</div></div>
            <div className="bsec bsec-red"><div className="bsec-head"><X size={14} /><span>Skipped</span></div><div className="score-num mono">{stats.err + (opts.allowDup ? 0 : stats.dup)}</div></div>
          </div>
          {mapped.filter((r) => (r.__errors as string[]).length || (r.__warns as string[]).length).slice(0, 5).map((r, i) => (
            <div key={i} className="row-sub" style={{ marginBottom: 4 }}>Row: {String(r.name || r.title || r.invoice_number || "—")} — {[...(r.__errors as string[]), ...(r.__warns as string[])].join("; ")}</div>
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
          <h2 className="display" style={{ margin: "0 0 12px" }}>Import report — {LABELS[report.target as string]}</h2>
          <div className="bsec bsec-green" style={{ maxWidth: 420 }}>
            <div className="bline"><span>Records created</span><span className="mono">{report.created}</span></div>
            <div className="bline"><span>Linked to customers</span><span className="mono">{report.linked}</span></div>
            <div className="bline"><span>Customers auto-created</span><span className="mono">{report.autoCustomers}</span></div>
            <div className="bline"><span>Imported unlinked</span><span className="mono">{report.unlinked}</span></div>
            <div className="bline"><span>Skipped — duplicates</span><span className="mono">{report.skippedDup}</span></div>
            <div className="bline"><span>Skipped — errors</span><span className="mono">{report.skippedErr}</span></div>
            <div className="bline"><span>New readiness score</span><span className="mono">{readiness(data).score}</span></div>
          </div>
          <div className="btn-row" style={{ marginTop: 14 }}>
            {(report.unlinked as number) > 0 && <button className="btn btn-gold btn-sm" onClick={() => { runBuilder(); setStep(0); }}><Link2 size={13} /> Run relationship builder</button>}
            <button className="btn btn-sm" onClick={() => { setCsv(null); setPasted(""); setStep(1); }}><Upload size={13} /> Import another file</button>
            <button className="btn btn-sm" onClick={() => setStep(0)}>Done</button>
          </div>
        </div>
      )}
    </div>
  );
}

// ─── inbox view ───────────────────────────────────────────────────────────────

const SIGNAL_TONE: Record<string, string> = { lead: "cyan", cash_signal: "gold", customer_thread: "green", ignore: "dim" };
const SIGNAL_LABEL: Record<string, string> = { lead: "New lead", cash_signal: "Cash signal", customer_thread: "Customer thread", ignore: "Ignored" };

function InboxView({ signals, status, scanned, onScan, onDraft }: {
  signals: InboxSignal[] | null;
  status: "idle" | "scanning" | "done" | "error";
  scanned: number;
  onScan: () => void;
  onDraft: (a: Partial<BobApproval>) => void;
}) {
  const leads = (signals || []).filter((s) => s.category === "lead");
  const cash = (signals || []).filter((s) => s.category === "cash_signal");
  const threads = (signals || []).filter((s) => s.category === "customer_thread");

  return (
    <div>
      <div className="view-head">
        <h2 className="display">Inbox</h2>
        <button className="btn btn-gold" onClick={onScan} disabled={status === "scanning"}>
          {status === "scanning" ? <><RefreshCw size={14} className="spin" /> Scanning…</> : <><Mail size={14} /> Scan inbox</>}
        </button>
      </div>
      <div className="honesty">
        BOB reads your inbox — it <b>never sends, labels, archives, or deletes</b> anything. Drafts land in the outbox; nothing leaves without your approval.
      </div>

      {status === "idle" && !signals && (
        <div className="empty">
          <Mail size={22} strokeWidth={1.5} />
          <div className="empty-t">Inbox not yet scanned</div>
          <div className="empty-s">Tap Scan inbox — BOB reads the last 35 messages, identifies leads and cash signals, and drafts replies for your approval.</div>
          <button className="btn btn-gold" onClick={onScan}><Mail size={14} /> Scan inbox now</button>
        </div>
      )}

      {status === "error" && (
        <div className="honesty" style={{ color: "var(--red)", borderColor: "var(--red)" }}>
          Gmail isn&apos;t connected. Sign out and sign back in — when Google asks for permissions, approve &ldquo;Read your Gmail messages.&rdquo;
        </div>
      )}

      {signals && (
        <>
          <div className="bgrid" style={{ marginBottom: 16 }}>
            <div className="bsec bsec-cyan"><div className="bsec-head"><Target size={14} /><span>New leads</span></div><div className="score-num mono">{leads.length}</div></div>
            <div className="bsec bsec-gold"><div className="bsec-head"><FileText size={14} /><span>Cash signals</span></div><div className="score-num mono">{cash.length}</div></div>
            <div className="bsec bsec-green"><div className="bsec-head"><Users size={14} /><span>Customer threads</span></div><div className="score-num mono">{threads.length}</div></div>
          </div>
          <div className="ob-label">{scanned} messages scanned · {signals.length} signal{signals.length !== 1 ? "s" : ""} found</div>
          {signals.length === 0 && <div className="row-sub" style={{ marginTop: 8 }}>Nothing actionable in this batch — pipeline and inbox look clear.</div>}
          {(["lead", "cash_signal", "customer_thread"] as const).map((cat) => {
            const items = signals.filter((s) => s.category === cat);
            if (!items.length) return null;
            return (
              <div key={cat} className="ob-group">
                <div className="ob-label">{SIGNAL_LABEL[cat]}</div>
                {items.map((s) => (
                  <div key={s.messageId} className="ob-card">
                    <div className="ob-top">
                      <div>
                        <div className="row-title">
                          {s.subject || "(no subject)"}
                          {" "}<span className={`pill pill-${SIGNAL_TONE[s.category]}`}>{SIGNAL_LABEL[s.category]}</span>
                        </div>
                        <div className="row-sub">From: {s.from}{s.matchedCustomer ? ` · Matches: ${s.matchedCustomer}` : ""}</div>
                      </div>
                    </div>
                    <div className="inbox-summary">{s.summary}</div>
                    {s.suggestedAction && <div className="inbox-action"><AlertTriangle size={12} /> {s.suggestedAction}</div>}
                    {s.snippet && <div className="ob-body" style={{ marginTop: 8 }}>{s.snippet}</div>}
                    {s.draftBody && (
                      <div className="btn-row" style={{ marginTop: 10 }}>
                        <button className="btn btn-gold btn-sm" onClick={() => onDraft({
                          id: crypto.randomUUID(),
                          type: "email",
                          recipient: s.from,
                          subject: s.draftSubject || `Re: ${s.subject}`,
                          body: s.draftBody!,
                          relatedType: s.matchedCustomerId ? "customer" : null,
                          relatedId: s.matchedCustomerId || null,
                          status: "pending",
                        })}>
                          <Send size={13} /> Queue draft reply
                        </button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            );
          })}
        </>
      )}
    </div>
  );
}

// ─── chat view ────────────────────────────────────────────────────────────────

interface ChatMsg { role: "user" | "assistant"; content: string }

function ChatView() {
  const [history, setHistory] = useState<ChatMsg[]>([]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [muted, setMuted] = useState(false);
  const [isListening, setIsListening] = useState(false);
  const bottomRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const muteRef = useRef(false);
  useEffect(() => { muteRef.current = muted; }, [muted]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [history, busy]);

  const speak = useCallback((text: string) => {
    if (muteRef.current || typeof window === "undefined" || !window.speechSynthesis) return;
    window.speechSynthesis.cancel();
    const utt = new SpeechSynthesisUtterance(text);
    const loadAndSpeak = () => {
      const voices = window.speechSynthesis.getVoices();
      const preferred = [
        "Google UK English Male",
        "Microsoft David Desktop - English (United States)",
        "Microsoft Mark Desktop",
        "Daniel",
        "Alex",
      ];
      for (const name of preferred) {
        const v = voices.find((vx) => vx.name === name);
        if (v) { utt.voice = v; break; }
      }
      if (!utt.voice) {
        const fb = voices.find((v) => v.lang.startsWith("en") && v.name.toLowerCase().includes("male"))
          || voices.find((v) => v.lang.startsWith("en"));
        if (fb) utt.voice = fb;
      }
      utt.rate = 0.92;
      utt.pitch = 0.75;
      utt.volume = 1;
      window.speechSynthesis.speak(utt);
    };
    if (window.speechSynthesis.getVoices().length) {
      loadAndSpeak();
    } else {
      window.speechSynthesis.addEventListener("voiceschanged", loadAndSpeak, { once: true });
    }
  }, []);

  const send = useCallback(async (text?: string) => {
    const msg = (text ?? input).trim();
    if (!msg || busy) return;
    setInput("");
    const next: ChatMsg[] = [...history, { role: "user", content: msg }];
    setHistory(next);
    setBusy(true);
    try {
      const res = await apiFetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message: msg, history }),
      });
      const reply = res.text ?? "No response.";
      setHistory([...next, { role: "assistant", content: reply }]);
      speak(reply);
    } catch {
      setHistory([...next, { role: "assistant", content: "Connection error — check ANTHROPIC_API_KEY is configured in Vercel." }]);
    } finally {
      setBusy(false);
      setTimeout(() => inputRef.current?.focus(), 50);
    }
  }, [input, history, busy, speak]);

  const toggleListen = useCallback(() => {
    if (isListening) { setIsListening(false); return; }
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const SR = typeof window !== "undefined" && ((window as any).SpeechRecognition || (window as any).webkitSpeechRecognition);
    if (!SR) return;
    if (typeof window !== "undefined" && window.speechSynthesis) window.speechSynthesis.cancel();
    const rec = new SR();
    rec.lang = "en-US";
    rec.continuous = false;
    rec.interimResults = false;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    rec.onresult = (e: any) => {
      const t: string = e.results[0][0].transcript;
      setInput(t);
      setTimeout(() => send(t), 80);
    };
    rec.onerror = () => setIsListening(false);
    rec.onend = () => setIsListening(false);
    rec.start();
    setIsListening(true);
  }, [isListening, send]);

  const starters = [
    "What needs attention today?",
    "Who owes me money?",
    "What jobs are active?",
    "Draft a follow-up for my top open AR",
    "Which leads should I close this week?",
    "Give me a full business status summary",
  ];

  return (
    <div className="chat-view">
      <div className="chat-head">
        <Bot size={16} />
        <span>BOB AI — Conversational Brain</span>
        <span className="chat-context-note mono">live data · claude-sonnet-4-6</span>
        <span className={`chat-status mono${busy ? " chat-busy" : ""}`}>{busy ? "thinking…" : "ready"}</span>
        <button
          className={`chat-voice-btn${muted ? " muted" : ""}`}
          onClick={() => { setMuted((m) => !m); if (!muted && typeof window !== "undefined" && window.speechSynthesis) window.speechSynthesis.cancel(); }}
          title={muted ? "Voice muted — click to unmute" : "Voice on — click to mute"}
        >
          {muted ? <VolumeX size={14} /> : <Volume2 size={14} />}
        </button>
        <button
          className={`chat-mic-btn${isListening ? " active" : ""}`}
          onClick={toggleListen}
          title={isListening ? "Listening… click to stop" : "Speak to BOB"}
        >
          {isListening ? <MicOff size={14} /> : <Mic size={14} />}
        </button>
      </div>

      <div className="chat-messages">
        {history.length === 0 && (
          <div className="chat-empty">
            <div className="chat-empty-logo mono">B·O·B</div>
            <p>I have full access to your live business data — customers, jobs, invoices, AR, leads, follow-ups, and memories. Type or speak to BOB.</p>
            <div className="chat-starters">
              {starters.map((s) => (
                <button key={s} className="chat-starter-btn" onClick={() => send(s)}>{s}</button>
              ))}
            </div>
          </div>
        )}

        {history.map((msg, i) => (
          <div key={i} className={`bubble ${msg.role === "user" ? "bubble-user" : "bubble-bob"}`}>
            {msg.role === "assistant" && <div className="bubble-avatar mono">B</div>}
            <div className="bubble-body">{msg.content}</div>
          </div>
        ))}

        {busy && (
          <div className="bubble bubble-bob">
            <div className="bubble-avatar mono">B</div>
            <div className="bubble-thinking"><span /><span /><span /></div>
          </div>
        )}
        <div ref={bottomRef} />
      </div>

      <div className="chat-input-row">
        <input
          ref={inputRef}
          className="chat-input mono"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); send(); } }}
          placeholder={isListening ? "Listening… speak now" : "Ask BOB anything — or click the mic to speak…"}
          disabled={busy || isListening}
          autoFocus
        />
        <button className="btn btn-gold" onClick={() => send()} disabled={busy || !input.trim() || isListening}>Send</button>
        {history.length > 0 && (
          <button className="btn" onClick={() => { setHistory([]); if (typeof window !== "undefined" && window.speechSynthesis) window.speechSynthesis.cancel(); }} title="Clear conversation">Clear</button>
        )}
      </div>
    </div>
  );
}

// ─── briefing view ────────────────────────────────────────────────────────────

function BobBackground() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    let af: number, t = 0;
    const resize = () => { canvas.width = window.innerWidth; canvas.height = window.innerHeight; };
    resize();
    window.addEventListener("resize", resize);
    const sd = (i: number, s: number) => { const v = Math.sin(i * 127.1 + s * 311.7) * 43758.5453; return v - Math.floor(v); };

    // 250 stars — multi-color: gold, cyan, magenta, white, green
    const starColors = [
      [255,185,51],[62,197,240],[255,0,204],[255,255,255],[0,255,136],[200,100,255],[255,100,100],
    ];
    const stars = Array.from({ length: 250 }, (_, i) => ({
      x: sd(i,0)*window.innerWidth, y: sd(i,1)*window.innerHeight,
      size: 0.5+sd(i,2)*2.5, vx:(sd(i,3)-0.5)*0.10, vy:(sd(i,4)-0.5)*0.10,
      phase: sd(i,5)*Math.PI*2, twSpeed:0.012+sd(i,6)*0.035, baseOp:0.4+sd(i,7)*0.6,
      bright: sd(i,9)>0.82,
      c: starColors[Math.floor(sd(i,8)*starColors.length)],
    }));

    // 8 aurora blobs — full chromatic spectrum
    const auroras = [
      {cx:0.18,cy:0.22,ph:0.0,sp:0.20,c:[19,53,95],  i:0.28},
      {cx:0.82,cy:0.18,ph:1.8,sp:0.16,c:[139,0,255], i:0.20},
      {cx:0.50,cy:0.82,ph:3.2,sp:0.13,c:[0,200,100], i:0.16},
      {cx:0.10,cy:0.65,ph:0.9,sp:0.24,c:[255,0,170], i:0.14},
      {cx:0.90,cy:0.60,ph:2.4,sp:0.18,c:[62,197,240],i:0.20},
      {cx:0.50,cy:0.38,ph:4.6,sp:0.28,c:[19,40,80],  i:0.30},
      {cx:0.25,cy:0.50,ph:2.1,sp:0.10,c:[100,0,200], i:0.18},
      {cx:0.75,cy:0.45,ph:3.8,sp:0.11,c:[0,100,255], i:0.16},
    ];

    // Shooting stars — 10 streak particles
    const shooters = Array.from({ length: 10 }, (_, i) => ({
      x: -200, y: 0, vx: 0, vy: 0, len: 0, op: 0,
      delay: Math.floor(sd(i+50,7)*200),
    }));

    const draw = () => {
      const w = canvas.width, h = canvas.height;
      ctx.clearRect(0,0,w,h);

      // Deep space base
      const base = ctx.createLinearGradient(0,0,0,h);
      base.addColorStop(0,"#000310");
      base.addColorStop(0.5,"#000820");
      base.addColorStop(1,"#000510");
      ctx.fillStyle=base; ctx.fillRect(0,0,w,h);

      // Aurora blobs — wide, vivid, overlapping
      auroras.forEach((a) => {
        const ax=a.cx*w+Math.sin(t*a.sp+a.ph)*w*0.07, ay=a.cy*h+Math.cos(t*a.sp*0.7+a.ph)*h*0.07;
        const rr=(0.40+Math.sin(t*a.sp*0.5+a.ph)*0.07)*Math.min(w,h);
        const g=ctx.createRadialGradient(ax,ay,0,ax,ay,rr);
        g.addColorStop(0,`rgba(${a.c[0]},${a.c[1]},${a.c[2]},${a.i})`);
        g.addColorStop(0.35,`rgba(${a.c[0]},${a.c[1]},${a.c[2]},${a.i*0.35})`);
        g.addColorStop(0.75,`rgba(${a.c[0]},${a.c[1]},${a.c[2]},${a.i*0.08})`);
        g.addColorStop(1,"transparent");
        ctx.beginPath(); ctx.ellipse(ax,ay,rr*1.5,rr*0.70,t*0.018+a.ph,0,Math.PI*2);
        ctx.fillStyle=g; ctx.fill();
      });

      // Perspective grid — vivid, multi-shade
      const vpx=w*0.5, vpy=h*0.42, rows=16, cols=18;
      const off=(t*30)%((h-vpy)/rows);
      ctx.save();
      for(let c2=0;c2<=cols;c2++){
        const bx=((c2/cols)-0.5)*w*2.6+vpx;
        const hue = c2/cols; // shift color across columns
        const r2=Math.round(hue*62+(1-hue)*62);
        const g2=Math.round(hue*100+(1-hue)*197);
        const b2=Math.round(hue*200+(1-hue)*240);
        ctx.globalAlpha=0.30; ctx.strokeStyle=`rgba(${r2},${g2},${b2},0.85)`; ctx.lineWidth=0.55;
        ctx.beginPath(); ctx.moveTo(vpx,vpy); ctx.lineTo(bx,h); ctx.stroke();
      }
      for(let r3=0;r3<=rows;r3++){
        const fy=vpy+((r3/rows)*(h-vpy))+off-(h-vpy)/rows;
        if(fy<vpy||fy>h) continue;
        const pg=(fy-vpy)/(h-vpy);
        ctx.globalAlpha=pg*0.40;
        ctx.strokeStyle="rgba(62,197,240,0.9)"; ctx.lineWidth=0.55;
        ctx.beginPath(); ctx.moveTo(vpx+(0-vpx)*pg-(w*1.3)*pg,fy); ctx.lineTo(vpx+(w-vpx)*pg+(w*1.3)*pg,fy); ctx.stroke();
      }
      ctx.restore();

      t+=0.016;

      // Shooting stars
      shooters.forEach((s, i) => {
        s.delay--;
        if (s.delay<=0 && s.op<=0) {
          const seed=Math.floor(t*0.4+i*19);
          s.x=-100; s.y=(sd(seed,1)*0.85+0.08)*h;
          s.vx=5+sd(seed,2)*7; s.vy=(sd(seed,3)-0.5)*2.5;
          s.len=60+sd(seed,4)*120; s.op=1;
          s.delay=80+Math.floor(sd(seed,5)*350);
        }
        if (s.op>0) {
          s.x+=s.vx; s.y+=s.vy; s.op-=0.022;
          if(s.x>w+100) s.op=0;
          const tailX=s.x-s.vx*(s.len/Math.max(s.vx,1));
          const tailY=s.y-s.vy*(s.len/Math.max(s.vx,1));
          const grad=ctx.createLinearGradient(tailX,tailY,s.x,s.y);
          grad.addColorStop(0,"transparent");
          grad.addColorStop(0.6,`rgba(200,240,255,${Math.max(0,s.op)*0.35})`);
          grad.addColorStop(1,`rgba(255,255,255,${Math.max(0,s.op)})`);
          ctx.save(); ctx.strokeStyle=grad; ctx.lineWidth=1.8;
          ctx.beginPath(); ctx.moveTo(tailX,tailY); ctx.lineTo(s.x,s.y); ctx.stroke();
          ctx.shadowBlur=6; ctx.shadowColor="rgba(200,230,255,0.8)";
          ctx.beginPath(); ctx.arc(s.x,s.y,1.5,0,Math.PI*2);
          ctx.fillStyle=`rgba(255,255,255,${Math.max(0,s.op)})`; ctx.fill(); ctx.shadowBlur=0;
          ctx.restore();
        }
      });

      // Stars — multi-color, bright ones get chromatic aberration halos
      stars.forEach((s) => {
        s.phase+=s.twSpeed; s.x+=s.vx; s.y+=s.vy;
        if(s.x<-2)s.x=w+2; else if(s.x>w+2)s.x=-2;
        if(s.y<-2)s.y=h+2; else if(s.y>h+2)s.y=-2;
        const op=s.baseOp*(0.35+0.65*Math.abs(Math.sin(s.phase)));
        if(s.bright){
          // Chromatic aberration: R offset right, B offset left
          ctx.beginPath(); ctx.arc(s.x+1.5,s.y,s.size*0.8,0,Math.PI*2);
          ctx.fillStyle=`rgba(255,80,80,${op*0.45})`; ctx.fill();
          ctx.beginPath(); ctx.arc(s.x-1.5,s.y,s.size*0.8,0,Math.PI*2);
          ctx.fillStyle=`rgba(80,80,255,${op*0.45})`; ctx.fill();
          // Large glow halo
          const haloR=s.size*6;
          const halo=ctx.createRadialGradient(s.x,s.y,0,s.x,s.y,haloR);
          halo.addColorStop(0,`rgba(${s.c[0]},${s.c[1]},${s.c[2]},${op*0.35})`);
          halo.addColorStop(1,"transparent");
          ctx.beginPath(); ctx.arc(s.x,s.y,haloR,0,Math.PI*2);
          ctx.fillStyle=halo; ctx.fill();
        }
        ctx.shadowBlur=s.bright?16:s.size>1.8?7:0;
        ctx.shadowColor=`rgba(${s.c[0]},${s.c[1]},${s.c[2]},0.9)`;
        ctx.beginPath(); ctx.arc(s.x,s.y,s.size,0,Math.PI*2);
        ctx.fillStyle=`rgba(${s.c[0]},${s.c[1]},${s.c[2]},${op})`; ctx.fill();
      });
      ctx.shadowBlur=0;

      // Deep multi-color vignette
      const vig=ctx.createRadialGradient(w/2,h/2,h*0.12,w/2,h/2,h*0.92);
      vig.addColorStop(0,"transparent"); vig.addColorStop(0.7,"rgba(0,2,10,0.3)"); vig.addColorStop(1,"rgba(0,1,8,0.88)");
      ctx.fillStyle=vig; ctx.fillRect(0,0,w,h);

      af=requestAnimationFrame(draw);
    };
    draw();
    return () => { cancelAnimationFrame(af); window.removeEventListener("resize",resize); };
  }, []);
  return <canvas ref={canvasRef} style={{ position:"fixed",inset:0,width:"100%",height:"100%",zIndex:0,pointerEvents:"none" }} />;
}

function OrbParticles({ urgentMode }: { urgentMode: boolean }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const urgRef = useRef(urgentMode);
  useEffect(() => { urgRef.current = urgentMode; }, [urgentMode]);
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const S = 520; canvas.width = S; canvas.height = S;
    const cx = S/2, cy = S/2;
    let af: number, t = 0;
    let radarAngle = 0;

    // 72 orbital particles: gold, cyan, magenta, white, emerald at 6 radii
    const COLORS: Array<[number,number,number]> = [
      [255,185,51],[62,197,240],[255,0,204],[255,255,255],[0,255,136],[200,100,255],
    ];
    const particles = Array.from({ length: 72 }, (_, i) => ({
      r: ([62,86,110,134,158,182] as const)[i%6],
      angle: (i/72)*Math.PI*2,
      speed: ([0.013,-0.010,0.016,-0.008,0.012,-0.007] as const)[i%6],
      size: 2.2+(i%5)*0.7,
      c: COLORS[i%COLORS.length],
    }));

    // 6 concentric rings — full color spectrum
    const rings: Array<{r:number;c:[number,number,number];op:number;sp:number;d:number;lw:number}> = [
      {r:60,  c:[255,185,51], op:0.90,sp:0.35,  d:5,  lw:2.2},
      {r:84,  c:[62,197,240], op:0.88,sp:-0.26, d:0,  lw:2.0},
      {r:108, c:[200,100,255],op:0.75,sp:0.18,  d:9,  lw:1.6},
      {r:132, c:[0,255,136],  op:0.70,sp:-0.12, d:0,  lw:1.8},
      {r:156, c:[255,0,204],  op:0.60,sp:0.09,  d:15, lw:1.3},
      {r:180, c:[255,185,51], op:0.50,sp:-0.06, d:0,  lw:1.1},
    ];

    const draw = () => {
      const urg = urgRef.current; const spd = urg ? 3.0 : 1;
      t += 0.016*spd;
      ctx.clearRect(0,0,S,S);

      // ── Radar sweep ──────────────────────────────────────────────
      radarAngle += 0.028*spd;
      const RADAR_R = 195;
      const SWEEP_ARC = Math.PI * 0.38;
      ctx.save(); ctx.translate(cx,cy);
      // Swept wedge
      ctx.beginPath(); ctx.moveTo(0,0);
      ctx.arc(0,0,RADAR_R,radarAngle-SWEEP_ARC,radarAngle);
      ctx.closePath();
      const wedge=ctx.createRadialGradient(0,0,0,0,0,RADAR_R);
      wedge.addColorStop(0,"rgba(0,255,136,0.0)");
      wedge.addColorStop(0.6,"rgba(0,255,136,0.06)");
      wedge.addColorStop(1,"rgba(0,255,136,0.14)");
      ctx.fillStyle=wedge; ctx.fill();
      // Leading bright line
      ctx.beginPath(); ctx.moveTo(0,0);
      ctx.lineTo(Math.cos(radarAngle)*RADAR_R, Math.sin(radarAngle)*RADAR_R);
      ctx.strokeStyle="rgba(0,255,136,0.95)"; ctx.lineWidth=1.5;
      ctx.shadowBlur=12; ctx.shadowColor="rgba(0,255,136,1.0)"; ctx.stroke(); ctx.shadowBlur=0;
      // Radar circle
      ctx.beginPath(); ctx.arc(0,0,RADAR_R,0,Math.PI*2);
      ctx.strokeStyle="rgba(0,255,136,0.20)"; ctx.lineWidth=0.8; ctx.stroke();
      // Range rings
      [RADAR_R*0.33, RADAR_R*0.66].forEach(rr=>{
        ctx.beginPath(); ctx.arc(0,0,rr,0,Math.PI*2);
        ctx.strokeStyle="rgba(0,255,136,0.12)"; ctx.lineWidth=0.5; ctx.stroke();
      });
      // Crosshairs
      ctx.strokeStyle="rgba(0,255,136,0.10)"; ctx.lineWidth=0.4;
      ctx.beginPath(); ctx.moveTo(-RADAR_R,0); ctx.lineTo(RADAR_R,0); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(0,-RADAR_R); ctx.lineTo(0,RADAR_R); ctx.stroke();
      ctx.restore();

      // ── Plasma core glow ─────────────────────────────────────────
      const hue = t*0.5; // slowly cycling hue
      const pr=Math.round(128+127*Math.sin(hue)), pg2=Math.round(128+127*Math.sin(hue+2.094)), pb=Math.round(128+127*Math.sin(hue+4.189));
      const coreGrad=ctx.createRadialGradient(cx,cy,0,cx,cy,65);
      coreGrad.addColorStop(0,`rgba(${pr},${pg2},${pb},0.50)`);
      coreGrad.addColorStop(0.4,`rgba(${pr},${pg2},${pb},0.15)`);
      coreGrad.addColorStop(0.8,`rgba(${pr},${pg2},${pb},0.04)`);
      coreGrad.addColorStop(1,"transparent");
      ctx.beginPath(); ctx.arc(cx,cy,65,0,Math.PI*2);
      ctx.fillStyle=coreGrad; ctx.fill();

      // ── Electric arcs ────────────────────────────────────────────
      const arcColors: Array<[number,number,number]> = [[200,100,255],[62,197,240],[255,0,204],[0,255,136]];
      for(let a2=0;a2<6;a2++){
        const arcAngle=((a2/6)*Math.PI*2)+t*0.4+Math.sin(t*1.2+a2)*0.3;
        const arcR=55+Math.abs(Math.sin(t*2.5+a2*1.1))*35;
        const [ar,ag,ab]=arcColors[a2%arcColors.length];
        const arcOp=0.4+0.4*Math.abs(Math.sin(t*3+a2));
        ctx.save(); ctx.translate(cx,cy);
        ctx.beginPath(); ctx.moveTo(0,0);
        const steps=6;
        for(let step=1;step<=steps;step++){
          const prog=step/steps;
          const perp=Math.sin(t*7+a2*2.7+step*1.8)*(prog*(1-prog)*28);
          const nx=Math.cos(arcAngle)*arcR*prog + Math.cos(arcAngle+Math.PI/2)*perp;
          const ny=Math.sin(arcAngle)*arcR*prog + Math.sin(arcAngle+Math.PI/2)*perp;
          ctx.lineTo(nx,ny);
        }
        ctx.strokeStyle=`rgba(${ar},${ag},${ab},${arcOp})`;
        ctx.lineWidth=1.2; ctx.shadowBlur=10; ctx.shadowColor=`rgba(${ar},${ag},${ab},0.9)`;
        ctx.stroke(); ctx.shadowBlur=0; ctx.restore();
      }

      // ── Concentric rings ─────────────────────────────────────────
      rings.forEach((ring) => {
        const op=urg?Math.min(ring.op*1.35,1.0):ring.op;
        ctx.save(); ctx.translate(cx,cy); ctx.rotate(t*ring.sp);
        ctx.shadowBlur=urg?26:16; ctx.shadowColor=`rgba(${ring.c[0]},${ring.c[1]},${ring.c[2]},1.0)`;
        ctx.beginPath(); ctx.arc(0,0,ring.r,0,Math.PI*2);
        ctx.strokeStyle=`rgba(${ring.c[0]},${ring.c[1]},${ring.c[2]},${op})`;
        ctx.lineWidth=ring.lw;
        if(ring.d>0) ctx.setLineDash([ring.d,ring.d*1.4]);
        ctx.stroke(); ctx.setLineDash([]); ctx.shadowBlur=0; ctx.restore();
      });

      // ── Orbital particles with chromatic aberration halos ─────────
      particles.forEach((p) => {
        p.angle += p.speed*spd;
        const px=cx+Math.cos(p.angle)*p.r, py=cy+Math.sin(p.angle)*p.r;
        const pulse=0.45+0.55*Math.abs(Math.sin(t*3.0+p.angle*2.2));
        const a=(urg?1.0:0.88)*pulse;
        const [cr,cg,cb]=p.c;
        // Large diffuse halo
        const haloR=p.size*4.5;
        const halo=ctx.createRadialGradient(px,py,0,px,py,haloR);
        halo.addColorStop(0,`rgba(${cr},${cg},${cb},${a*0.45})`);
        halo.addColorStop(0.5,`rgba(${cr},${cg},${cb},${a*0.12})`);
        halo.addColorStop(1,"transparent");
        ctx.beginPath(); ctx.arc(px,py,haloR,0,Math.PI*2); ctx.fillStyle=halo; ctx.fill();
        // Chromatic aberration: split into R / G / B offsets
        const off2=p.size*0.7;
        ctx.globalAlpha=a*0.5;
        ctx.beginPath(); ctx.arc(px+off2,py-off2*0.5,p.size*0.7,0,Math.PI*2);
        ctx.fillStyle=`rgba(255,80,80,1)`; ctx.fill();
        ctx.beginPath(); ctx.arc(px-off2,py+off2*0.5,p.size*0.7,0,Math.PI*2);
        ctx.fillStyle=`rgba(80,80,255,1)`; ctx.fill();
        ctx.globalAlpha=1;
        // Core dot
        ctx.shadowBlur=32; ctx.shadowColor=`rgba(${cr},${cg},${cb},0.95)`;
        ctx.beginPath(); ctx.arc(px,py,p.size,0,Math.PI*2);
        ctx.fillStyle=`rgba(${Math.min(cr+60,255)},${Math.min(cg+60,255)},${Math.min(cb+60,255)},${a})`;
        ctx.fill(); ctx.shadowBlur=0;
      });

      // ── Expanding pulse rings ─────────────────────────────────────
      for(let pr3=0;pr3<3;pr3++){
        const pPhase=(t*0.5+pr3*(1/3))*Math.PI*2;
        const pulseR=40+((pPhase/(Math.PI*2))%1)*180;
        const pulseOp=0.5*(1-((pPhase/(Math.PI*2))%1));
        if(pulseOp<0.02) continue;
        ctx.beginPath(); ctx.arc(cx,cy,pulseR,0,Math.PI*2);
        ctx.strokeStyle=`rgba(62,197,240,${pulseOp})`; ctx.lineWidth=1.5;
        ctx.shadowBlur=8; ctx.shadowColor="rgba(62,197,240,0.9)"; ctx.stroke(); ctx.shadowBlur=0;
      }

      af=requestAnimationFrame(draw);
    };
    draw();
    return () => cancelAnimationFrame(af);
  }, []);
  return <canvas ref={canvasRef} style={{ position:"absolute",left:"50%",top:"50%",transform:"translate(-50%,-50%)",pointerEvents:"none",zIndex:3 }} />;
}

function LeftVisualizer() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const W=32, H=310;
    canvas.width=W; canvas.height=H;
    let af: number, t=0;
    const speeds=[0.8,1.3,0.6,1.7,0.9,1.1,0.5,1.4,0.75,1.0,0.65,1.25,0.9,1.15];
    const phases=[0,0.9,1.8,2.7,3.6,4.5,5.4,6.3,7.2,8.1,0.4,5.0,2.3,3.9];
    // Each bar gets a color across the spectrum: gold → cyan → magenta → green
    const barColors: Array<[number,number,number]> = [
      [255,185,51],[255,140,40],[220,80,255],[62,197,240],
      [0,255,136],[255,0,204],[255,185,51],[62,197,240],
      [200,100,255],[0,200,100],[255,185,51],[255,0,170],
      [62,197,240],[255,220,80],
    ];
    const draw=()=>{
      t+=0.052; ctx.clearRect(0,0,W,H);
      const barH=14, gap=H/speeds.length;
      speeds.forEach((s,i)=>{
        const barW=3+(0.5+0.5*Math.sin(t*s+phases[i]))*26;
        const y=i*gap+3;
        const [r,g,b]=barColors[i%barColors.length];
        // Glow pass
        ctx.shadowBlur=14; ctx.shadowColor=`rgba(${r},${g},${b},0.95)`;
        ctx.fillStyle=`rgba(${r},${g},${b},0.92)`;
        ctx.fillRect(3,y,barW,barH);
        ctx.shadowBlur=0;
        // Bright white core
        ctx.fillStyle=`rgba(255,255,255,0.65)`;
        ctx.fillRect(3,y,Math.min(barW*0.35,10),barH);
        // Dim trailing segment
        ctx.fillStyle=`rgba(${r},${g},${b},0.18)`;
        ctx.fillRect(3+barW,y,W-barW-3,barH);
      });
      af=requestAnimationFrame(draw);
    };
    draw();
    return () => cancelAnimationFrame(af);
  }, []);
  return <canvas ref={canvasRef} className="brief-left-viz" />;
}

function RightDataStream() {
  const [lines, setLines] = useState<Array<{text:string;color:string}>>([]);
  useEffect(() => {
    let counter=1;
    // Wider matrix chars
    const CHARS="0123456789ABCDEFabcdef!@#$%^*<>[]{}|~?/+=";
    const rand=(n:number,s:number)=>{
      const v=Math.abs(Math.sin(n*127.1+s*311.7)*43758.5453); return v-Math.floor(v);
    };
    const makeLine=(n:number)=>{
      const len=3+Math.floor(rand(n,0)*4);
      let text="";
      for(let c=0;c<len;c++) text+=CHARS[Math.floor(rand(n+c*7,1)*CHARS.length)];
      const hue=Math.floor(rand(n,2)*4);
      const color=hue===0?"#00ff88":hue===1?"#3ec5f0":hue===2?"#ff00cc":"#ffb933";
      return {text,color};
    };
    const update=()=>{ counter++; setLines(Array.from({length:32},(_,i)=>makeLine(counter+i*3))); };
    update(); const id=setInterval(update,90);
    return ()=>clearInterval(id);
  }, []);
  return (
    <div className="brief-right-stream mono">
      {lines.map((l,i)=><div key={i} style={{opacity:Math.max(0.12,0.80-i*0.022),color:l.color,textShadow:`0 0 8px ${l.color}80`}}>{l.text}</div>)}
    </div>
  );
}

function HudPanel({ corner, label, value, isMoney, icon, onClick, bootPhase, warning, sparkIndex }: {
  corner:"tl"|"tr"|"bl"|"br"; label:string; value:number; isMoney?:boolean;
  icon:React.ReactNode; onClick?:()=>void; bootPhase:number; warning?:string; sparkIndex:number;
}) {
  const [displayed, setDisplayed] = useState(0);
  useEffect(() => {
    if (bootPhase < 4) { setDisplayed(0); return; }
    let af2: number;
    const start=performance.now(), dur=1500;
    const tick=(now:number)=>{
      const p=Math.min((now-start)/dur,1), ease=1-Math.pow(1-p,3);
      setDisplayed(Math.round(ease*value));
      if(p<1) af2=requestAnimationFrame(tick);
    };
    af2=requestAnimationFrame(tick);
    return ()=>cancelAnimationFrame(af2);
  }, [bootPhase, value]);

  const slide=bootPhase>=4;
  const delay={tl:0,tr:100,bl:200,br:300}[corner];
  const from={tl:"translate(-110%,-90%)",tr:"translate(110%,-90%)",bl:"translate(-110%,90%)",br:"translate(110%,90%)"}[corner];
  const displayStr=isMoney?(displayed>=1000?`$${(displayed/1000).toFixed(1)}k`:`$${displayed}`):String(displayed);

  const sparkPts=Array.from({length:7},(_,i)=>{
    const base=value>0?value*0.55:0, range=value>0?value*0.65:1;
    return Math.max(0,base+range*Math.abs(Math.sin(sparkIndex*3.1+i*1.4)));
  });
  const max=Math.max(...sparkPts,1);
  const svgH=28,svgW=90;
  const pts=sparkPts.map((v,i)=>`${(i/6)*svgW},${svgH-(v/max)*svgH}`).join(" ");

  return (
    <div className={`hud-panel-new hud-panel-${corner}`}
      style={{opacity:slide?1:0,transform:slide?"translate(0,0)":from,transition:`opacity 0.4s ease ${delay}ms,transform 0.4s ease-out ${delay}ms`}}
      onClick={onClick}>
      <div className="hud-pi">{icon}</div>
      <div className="hud-pv mono">{displayStr}</div>
      <div className="hud-pl">{label}</div>
      {warning&&<div className="hud-pw">{warning}</div>}
      <svg className="hud-spark" viewBox={`0 0 ${svgW} ${svgH}`} preserveAspectRatio="none">
        <polyline points={pts} fill="none" stroke="rgba(255,185,51,0.55)" strokeWidth="1.5" strokeLinejoin="round"/>
        <polyline points={`0,${svgH} ${pts} ${svgW},${svgH}`} fill="rgba(255,185,51,0.07)" stroke="none"/>
      </svg>
    </div>
  );
}

function Briefing({ data, go, run, inboxSignals, calendarEvents, rippleTick, precomputed, clock }: { data: BobData; go: (v: View) => void; run: (text: string) => void; inboxSignals?: InboxSignal[] | null; calendarEvents?: CalendarEvent[] | null; rippleTick?: boolean; precomputed?: ReturnType<typeof buildBriefing>; clock?: string }) {
  void calendarEvents; void clock;
  const b = useMemo(() => precomputed ?? buildBriefing(data), [precomputed, data]);

  const [bootPhase, setBootPhase] = useState(0);
  const [liveClock, setLiveClock] = useState("");
  const [aiBrief, setAiBrief] = useState<string | null>(null);

  useEffect(() => {
    const timers = [
      setTimeout(()=>setBootPhase(1),300),
      setTimeout(()=>setBootPhase(2),600),
      setTimeout(()=>setBootPhase(3),1000),
      setTimeout(()=>setBootPhase(4),1500),
      setTimeout(()=>setBootPhase(5),2000),
    ];
    return () => timers.forEach(clearTimeout);
  }, []);

  useEffect(() => {
    try {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const AC: typeof AudioContext = (window as any).AudioContext || (window as any).webkitAudioContext;
      if (!AC) return;
      const ac=new AC(), osc=ac.createOscillator(), gain=ac.createGain();
      osc.type="sine";
      osc.frequency.setValueAtTime(55,ac.currentTime);
      osc.frequency.linearRampToValueAtTime(35,ac.currentTime+1);
      gain.gain.setValueAtTime(0,ac.currentTime);
      gain.gain.linearRampToValueAtTime(0.05,ac.currentTime+0.4);
      gain.gain.linearRampToValueAtTime(0,ac.currentTime+2);
      osc.connect(gain); gain.connect(ac.destination);
      osc.start(); osc.stop(ac.currentTime+2);
      return () => { try { ac.close(); } catch { /**/ } };
    } catch { /**/ }
  }, []);

  useEffect(() => {
    const tick=()=>{
      const now=new Date();
      setLiveClock(
        now.toLocaleDateString("en-US",{weekday:"long",month:"long",day:"numeric",year:"numeric"})+
        " — "+
        now.toLocaleTimeString("en-US",{hour:"2-digit",minute:"2-digit",second:"2-digit"})
      );
    };
    tick(); const id=setInterval(tick,1000);
    return ()=>clearInterval(id);
  }, []);

  useEffect(() => {
    apiFetch("/api/chat", {
      method:"POST", headers:{"Content-Type":"application/json"},
      body:JSON.stringify({message:"One sentence, max 20 words: the single most important thing about Lenny’s business right now. No greeting.",history:[]}),
    }).then((r)=>setAiBrief(r.text??null)).catch(()=>null);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const openAR = data.invoices.reduce((s,i)=>s+bal(i),0);
  const activeJobs = data.jobs.filter((j)=>j.status!=="done"&&j.status!=="cancelled").length;
  const openLeads = data.leads.filter((l)=>!["won","lost"].includes(l.status)).length;
  const followupsDue = data.followups.filter((f)=>f.status!=="done").length;
  const urgentCount = b.overdue.length+b.blockers.length+b.fupsDue.length;
  const urgentMode = urgentCount>0;
  const pipelineVal = data.leads.filter((l)=>!["won","lost"].includes(l.status)).reduce((s,l)=>s+(Number(l.estimatedValue)||0),0);
  const hour = new Date().getHours();
  const greet = hour<12?"Good morning":hour<18?"Good afternoon":"Good evening";
  const quickPrompts = ["What needs attention today?","Who owes me money?","What jobs are active?","Draft a follow-up for my top open AR"];

  const reticleVis = bootPhase>=1;
  const contentVis = bootPhase>=3;

  return (
    <div className="briefing-cmd">
      <BobBackground />

      {/* Boot black overlay */}
      <div className="brief-boot-overlay" style={{opacity:bootPhase<1?1:0,pointerEvents:bootPhase<1?"all":"none"}}/>

      {/* Corner reticles */}
      <div className="brief-reticle brief-reticle-tl" style={{opacity:reticleVis?1:0,transition:"opacity 0.3s ease"}}/>
      <div className="brief-reticle brief-reticle-tr" style={{opacity:reticleVis?1:0,transition:"opacity 0.3s ease 0.05s"}}/>
      <div className="brief-reticle brief-reticle-bl" style={{opacity:reticleVis?1:0,transition:"opacity 0.3s ease 0.1s"}}/>
      <div className="brief-reticle brief-reticle-br" style={{opacity:reticleVis?1:0,transition:"opacity 0.3s ease 0.15s"}}/>

      {bootPhase>=2&&<div className="brief-scan-line"/>}
      {bootPhase>=2&&<LeftVisualizer/>}
      {bootPhase>=2&&<RightDataStream/>}

      {/* Bottom ticker */}
      <div className="brief-ticker-bar mono" style={{opacity:bootPhase>=5?1:0,transition:"opacity 0.4s ease"}}>
        <div className="brief-ticker-inner">
          BOB // BUSINESS OPERATING BRAIN // ONLINE // LENNY REYNOSO // LENNYS DRYWALL SERVICE LLC // RENT A TRADE PLATFORM // ALL SYSTEMS NOMINAL // INTELLIGENCE ACTIVE // CUSTOMERS: {data.customers.length} // JOBS: {activeJobs} ACTIVE // AR: {fmt$(openAR)} // LEADS: {openLeads} OPEN //&nbsp;&nbsp;&nbsp;&nbsp;BOB // BUSINESS OPERATING BRAIN // ONLINE // LENNY REYNOSO // LENNYS DRYWALL SERVICE LLC // RENT A TRADE PLATFORM // ALL SYSTEMS NOMINAL // INTELLIGENCE ACTIVE // CUSTOMERS: {data.customers.length} // JOBS: {activeJobs} ACTIVE // AR: {fmt$(openAR)} // LEADS: {openLeads} OPEN //
        </div>
      </div>

      {/* Header */}
      <div className="brief-hdr" style={{opacity:contentVis?1:0,transform:contentVis?"translateY(0)":"translateY(-16px)",transition:"opacity 0.6s ease,transform 0.6s ease"}}>
        <h1 className="brief-greet display">{greet}, Lenny.</h1>
        <div className="brief-datetime mono">{liveClock}</div>
        {aiBrief&&<div className="brief-ai-line mono">▸ {aiBrief}</div>}
        <hr className="brief-rule"/>
      </div>

      {/* Main stage */}
      <div className="brief-stage">
        <div className="brief-orb-center"
          style={{opacity:contentVis?1:0,transform:contentVis?"scale(1)":"scale(0.2)",transition:"opacity 0.5s ease 0.1s,transform 0.5s cubic-bezier(0.34,1.56,0.64,1) 0.1s"}}>
          <div className="gyro-ring gyro-r1"/>
          <div className="gyro-ring gyro-r2"/>
          <div className="gyro-ring gyro-r3"/>
          <div className="gyro-ring gyro-r4"/>
          <div className={`orb-amber-glow${urgentMode?" urgent":""}`}/>
          <div className={`orb-breathe-wrap${urgentMode?" urgent":""}`}>
            <div className="sphere-canvas-wrap"><NeuralSphere data={data} ripple={rippleTick}/></div>
            <OrbParticles urgentMode={urgentMode}/>
          </div>
          <div className={`orb-navy-ring${urgentMode?" urgent":""}`}/>
          <div className={`orb-status-badge mono${urgentMode?" urgent":""}`}>
            {urgentCount>0?`! ${urgentCount} ITEMS NEED ATTENTION`:"ALL SYSTEMS NOMINAL"}
          </div>
        </div>

        <HudPanel corner="tl" label="ACTIVE JOBS" value={activeJobs} icon={<Hammer size={15}/>} onClick={()=>go("jobs")} bootPhase={bootPhase} warning={b.blockers.length>0?`${b.blockers.length} BLOCKED`:undefined} sparkIndex={0}/>
        <HudPanel corner="tr" label="OPEN AR" value={Math.round(openAR)} isMoney icon={<FileText size={15}/>} onClick={()=>go("invoices")} bootPhase={bootPhase} warning={b.overdue.length>0?`${b.overdue.length} OVERDUE`:undefined} sparkIndex={1}/>
        <HudPanel corner="bl" label="OPEN LEADS" value={openLeads} icon={<Target size={15}/>} onClick={()=>go("leads")} bootPhase={bootPhase} warning={`${fmt$(pipelineVal)} PIPELINE`} sparkIndex={2}/>
        <HudPanel corner="br" label="FOLLOWUPS DUE" value={followupsDue} icon={<BellRing size={15}/>} onClick={()=>go("followups")} bootPhase={bootPhase} warning={b.fupsDue.length>0?`${b.fupsDue.length} HIGH PRIORITY`:undefined} sparkIndex={3}/>
      </div>

      <div className="brief-chips" style={{opacity:contentVis?1:0,transition:"opacity 0.5s ease 0.3s"}}>
        {quickPrompts.map((p)=><button key={p} className="chip" onClick={()=>run(p)}>{p}</button>)}
      </div>

      {inboxSignals&&inboxSignals.length>0&&(
        <div className="bsec bsec-cyan" style={{cursor:"pointer",margin:"0 0 80px"}} onClick={()=>go("inbox")}>
          <div className="bsec-head"><Mail size={14}/><span>Inbox signals — {inboxSignals.length} detected</span><ChevronRight size={14} className="bsec-go"/></div>
        </div>
      )}
    </div>
  );
}

// ─── admin panel ─────────────────────────────────────────────────────────────

const AGENTS = [
  { name: "Command Router", role: "Fast-path + AI fallback", model: "claude-sonnet-4-6", desc: "Handles every command bar query. 20+ keyword fast-paths run instantly; anything ambiguous falls to Claude with your full business snapshot." },
  { name: "Gmail Classifier", role: "Inbox intelligence", model: "claude-sonnet-4-6", desc: "Classifies inbox threads as leads, cash signals, or customer threads. Drafts reply text for the outbox. Never touches Gmail — read-only." },
  { name: "Morning Report", role: "Daily CEO brief", model: "claude-sonnet-4-6", desc: "Reads every record in the business graph and writes a concise daily report: AR status, jobs, pipeline gaps, and top priorities." },
  { name: "Strategy Chat", role: "Business advisor", model: "claude-sonnet-4-6", desc: "Open-ended AI advisor grounded only in BOB data. Ask about ROI, delegation, pipeline risk, or anything strategic." },
];

function AdminPanel() {
  const [cfg, setCfg] = useState<Record<string, string>>({});
  const [saved, setSaved] = useState<string | null>(null);
  const [open, setOpen] = useState<Record<string, boolean>>({ profile: true, ai: false, agents: false, features: false, commands: false });

  useEffect(() => {
    apiFetch("/api/config").then((d) => setCfg(d)).catch(() => {});
  }, []);

  const save = async (key: string, value: string) => {
    setCfg((c) => ({ ...c, [key]: value }));
    try {
      await apiFetch("/api/config", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ key, value }) });
      setSaved(key);
      setTimeout(() => setSaved(null), 2200);
    } catch { /* non-fatal */ }
  };

  const toggle = (sec: string) => setOpen((o) => ({ ...o, [sec]: !o[sec] }));

  const Field = ({ k, label, desc, placeholder, textarea }: { k: string; label: string; desc?: string; placeholder?: string; textarea?: boolean }) => {
    const [local, setLocal] = useState(cfg[k] || "");
    useEffect(() => { setLocal(cfg[k] || ""); }, [k]);
    return (
      <div className="admin-row">
        <div className="admin-row-info">
          <span className="admin-row-label">{label}</span>
          {desc && <span className="admin-row-desc">{desc}</span>}
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          {textarea ? (
            <textarea className="admin-textarea" style={{ maxWidth: 340 }} value={local} placeholder={placeholder} onChange={(e) => setLocal(e.target.value)} onBlur={() => save(k, local)} />
          ) : (
            <input className="admin-input" value={local} placeholder={placeholder} onChange={(e) => setLocal(e.target.value)} onBlur={() => save(k, local)} />
          )}
          {saved === k && <span className="admin-save-indicator"><Check size={12} /> Saved</span>}
        </div>
      </div>
    );
  };

  const SelectField = ({ k, label, desc, opts }: { k: string; label: string; desc?: string; opts: string[] }) => {
    const cur = cfg[k] || opts[0];
    return (
      <div className="admin-row">
        <div className="admin-row-info">
          <span className="admin-row-label">{label}</span>
          {desc && <span className="admin-row-desc">{desc}</span>}
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <select className="admin-select" value={cur} onChange={(e) => save(k, e.target.value)}>
            {opts.map((o) => <option key={o} value={o}>{o}</option>)}
          </select>
          {saved === k && <span className="admin-save-indicator"><Check size={12} /> Saved</span>}
        </div>
      </div>
    );
  };

  const Toggle = ({ k, label, desc }: { k: string; label: string; desc?: string }) => {
    const on = cfg[k] !== "false";
    return (
      <div className="admin-row">
        <div className="admin-row-info">
          <span className="admin-row-label">{label}</span>
          {desc && <span className="admin-row-desc">{desc}</span>}
        </div>
        <label className="feature-toggle">
          <input type="checkbox" checked={on} onChange={(e) => save(k, String(e.target.checked))} />
          <span className="feature-toggle-track" />
        </label>
      </div>
    );
  };

  return (
    <div>
      <div className="view-head">
        <h2 className="display">Admin &amp; Configuration</h2>
      </div>
      <div className="honesty">Changes save immediately to the database. BOB reads them on the next request — no deploy needed.</div>
      <div className="admin-wrap">

        {/* Business Profile */}
        <div className="admin-section">
          <div className="admin-section-head" onClick={() => toggle("profile")}>
            <Building2 size={15} className="admin-section-icon" />
            <span className="admin-section-title">Business Profile</span>
            <span className="admin-section-sub">Company name, owner, contact info</span>
            <ChevronRight size={14} style={{ transform: open.profile ? "rotate(90deg)" : "none", transition: "transform .2s", color: "var(--dim)" }} />
          </div>
          {open.profile && (
            <div className="admin-body">
              <Field k="biz.name" label="Company name" placeholder="Lenny's Drywall Service LLC" />
              <Field k="biz.owner" label="Owner name" placeholder="Lenier Reynoso" />
              <Field k="biz.phone" label="Business phone" placeholder="(954) 305-0000" />
              <Field k="biz.email" label="Business email" placeholder="reynosolenier@icloud.com" />
              <Field k="biz.location" label="Service area" placeholder="South Florida" />
              <Field k="biz.tagline" label="Company tagline" placeholder="Lenny's Drywall Service LLC — Quality you can trust" />
            </div>
          )}
        </div>

        {/* AI Behavior */}
        <div className="admin-section">
          <div className="admin-section-head" onClick={() => toggle("ai")}>
            <Brain size={15} className="admin-section-icon" />
            <span className="admin-section-title">AI Behavior</span>
            <span className="admin-section-sub">Tone, response style, custom instructions</span>
            <ChevronRight size={14} style={{ transform: open.ai ? "rotate(90deg)" : "none", transition: "transform .2s", color: "var(--dim)" }} />
          </div>
          {open.ai && (
            <div className="admin-body">
              <SelectField k="ai.tone" label="Response tone" desc="How BOB talks to you in command responses" opts={["sharp", "conversational", "formal"]} />
              <SelectField k="ai.model" label="AI model" desc="Model used for command routing and drafts" opts={["claude-sonnet-4-6", "claude-haiku-4-5-20251001", "claude-opus-4-8"]} />
              <Field k="ai.maxItems" label="Max list items" desc="Maximum items BOB returns in a ranked list" placeholder="8" />
              <Field k="ai.systemNote" label="Custom instructions" desc="Extra instructions appended to every AI prompt (e.g. 'Always mention the invoice number')" placeholder="Additional context for BOB…" textarea />
            </div>
          )}
        </div>

        {/* Active Agents */}
        <div className="admin-section">
          <div className="admin-section-head" onClick={() => toggle("agents")}>
            <Zap size={15} className="admin-section-icon" />
            <span className="admin-section-title">Active Agents</span>
            <span className="admin-section-sub">4 AI agents powering BOB — all live</span>
            <ChevronRight size={14} style={{ transform: open.agents ? "rotate(90deg)" : "none", transition: "transform .2s", color: "var(--dim)" }} />
          </div>
          {open.agents && (
            <div className="admin-body">
              <div className="agent-grid">
                {AGENTS.map((a) => (
                  <div key={a.name} className="agent-card">
                    <div className="agent-name">{a.name}</div>
                    <div className="agent-role">{a.role}</div>
                    <div className="agent-desc">{a.desc}</div>
                    <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                      <span className="agent-status"><span className="sys-dot" style={{ width: 5, height: 5 }} /> LIVE</span>
                      <span className="agent-model-tag">{a.model}</span>
                    </div>
                  </div>
                ))}
              </div>
              <div className="honesty" style={{ marginTop: 12, marginBottom: 0 }}>
                To change an agent&apos;s system prompt or routing rules, use the AI Behavior section above or the Custom Commands section below. Model changes take effect on the next command.
              </div>
            </div>
          )}
        </div>

        {/* Custom Commands */}
        <div className="admin-section">
          <div className="admin-section-head" onClick={() => toggle("commands")}>
            <TerminalSquare size={15} className="admin-section-icon" />
            <span className="admin-section-title">Custom Command Rules</span>
            <span className="admin-section-sub">Keyword shortcuts that run before AI</span>
            <ChevronRight size={14} style={{ transform: open.commands ? "rotate(90deg)" : "none", transition: "transform .2s", color: "var(--dim)" }} />
          </div>
          {open.commands && (
            <div className="admin-body">
              <div className="row-sub" style={{ marginBottom: 10 }}>
                Add keyword shortcuts below. BOB checks these before sending to AI — great for business-specific phrases like &ldquo;call schedule&rdquo; or &ldquo;open AR&rdquo;.
                Enter as <code className="mono" style={{ fontSize: 11, padding: "1px 5px", background: "rgba(62,197,240,0.08)", borderRadius: 4 }}>keyword → response text</code>, one per line.
              </div>
              <Field k="commands.rules" label="Custom rules" desc='One rule per line, format: "keyword phrase → Response text to return"' placeholder={"call schedule → show active jobs with upcoming dates\nopen invoices → show invoices"} textarea />
              <div className="row-sub" style={{ marginTop: 8 }}>
                <b style={{ color: "var(--gold)" }}>Built-in fast commands:</b> today, revenue, overdue, high priority, blocked jobs, who to call, pipeline, this week, unread messages — these always work regardless of custom rules.
              </div>
            </div>
          )}
        </div>

        {/* Feature Flags */}
        <div className="admin-section">
          <div className="admin-section-head" onClick={() => toggle("features")}>
            <Settings size={15} className="admin-section-icon" />
            <span className="admin-section-title">Features &amp; Integrations</span>
            <span className="admin-section-sub">Toggle features on or off</span>
            <ChevronRight size={14} style={{ transform: open.features ? "rotate(90deg)" : "none", transition: "transform .2s", color: "var(--dim)" }} />
          </div>
          {open.features && (
            <div className="admin-body">
              <Toggle k="features.voiceReply" label="Voice replies" desc="BOB speaks command responses aloud" />
              <Toggle k="features.kanban" label="Kanban board" desc="Show jobs as a visual board (toggle in Jobs view)" />
              <Toggle k="features.ticker" label="Data ticker" desc="Scrolling ticker on the briefing screen" />
              <Toggle k="features.bootScreen" label="Boot sequence" desc="Show the animated boot screen on load" />
              <div className="admin-row" style={{ paddingTop: 12 }}>
                <div className="admin-row-info">
                  <span className="admin-row-label" style={{ color: "var(--dim)" }}>SMS webhook</span>
                  <span className="admin-row-desc">Route: /api/sms/webhook?secret=TWILIO_WEBHOOK_SECRET — set in Twilio console</span>
                </div>
                <span className="pill pill-cyan">CONFIGURED</span>
              </div>
              <div className="admin-row">
                <div className="admin-row-info">
                  <span className="admin-row-label" style={{ color: "var(--dim)" }}>Gmail read</span>
                  <span className="admin-row-desc">Scan inbox from the Inbox view — requires Google sign-in with Gmail permission</span>
                </div>
                <span className="pill pill-cyan">READ-ONLY</span>
              </div>
              <div className="admin-row">
                <div className="admin-row-info">
                  <span className="admin-row-label" style={{ color: "var(--dim)" }}>Auto-send (email/SMS)</span>
                  <span className="admin-row-desc">ALLOW_AUTO_SEND is permanently false — all outbound requires approval via outbox</span>
                </div>
                <span className="pill pill-red">LOCKED OFF</span>
              </div>
            </div>
          )}
        </div>

      </div>
    </div>
  );
}

// ─── main BobApp component ────────────────────────────────────────────────────

export default function BobApp() {
  const [data, setData] = useState<BobData | null>(null);
  const [view, setView] = useState<View>("briefing");
  const [modal, setModal] = useState<ModalState | null>(null);
  const [feed, setFeed] = useState<FeedEntry[]>([]);
  const [cmd, setCmd] = useState("");
  const [memQ, setMemQ] = useState("");
  const [dossier, setDossier] = useState<string | null>(null);
  const [inboxSignals, setInboxSignals] = useState<InboxSignal[] | null>(null);
  const [inboxStatus, setInboxStatus] = useState<"idle" | "scanning" | "done" | "error">("idle");
  const [inboxScanned, setInboxScanned] = useState(0);
  const [calendarEvents, setCalendarEvents] = useState<CalendarEvent[] | null>(null);
  const [isListening, setIsListening] = useState(false);
  const [voiceOn, setVoiceOn] = useState(() => typeof window !== "undefined" && localStorage.getItem("bobVoiceOn") === "true");
  const [voiceURI, setVoiceURI] = useState(() => typeof window !== "undefined" ? (localStorage.getItem("bobVoiceURI") || "") : "");
  const [showVoicePicker, setShowVoicePicker] = useState(false);
  const [rippleTick, setRippleTick] = useState(false);
  const [voiceSupported, setVoiceSupported] = useState(true);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [confirm, setConfirm] = useState<{ message: string; onConfirm: () => void } | null>(null);
  const [payment, setPayment] = useState<{ invoiceNum: string; balance: number; onConfirm: (n: number) => void } | null>(null);
  const [showSuggest, setShowSuggest] = useState(false);
  const [sideOpen, setSideOpen] = useState(false);
  const [clock, setClock] = useState(() => new Date().toLocaleTimeString("en-US", { hour: "2-digit", minute: "2-digit", second: "2-digit" }));
  const [showSearch, setShowSearch] = useState(false);
  const [showShortcuts, setShowShortcuts] = useState(false);
  const [jobsView, setJobsView] = useState<"list" | "board">("list");
  const histRef = useRef<string[]>([]);
  const histPos = useRef(-1);
  const inputRef = useRef<HTMLInputElement>(null);
  const recognitionRef = useRef<SpeechRecogInstance | null>(null);
  const continuousListenRef = useRef(false);
  const runCommandRef = useRef<(text: string) => Promise<void>>(async () => {});

  const refresh = useCallback(async () => {
    const d = await apiFetch("/api/data");
    setData({ ...EMPTY, ...d });
    setRippleTick((t) => !t);
  }, []);

  // Persist voice preferences
  useEffect(() => {
    if (typeof window !== "undefined") localStorage.setItem("bobVoiceOn", String(voiceOn));
  }, [voiceOn]);

  useEffect(() => {
    if (typeof window !== "undefined") localStorage.setItem("bobVoiceURI", voiceURI);
  }, [voiceURI]);

  // Real-time clock — 1s tick
  useEffect(() => {
    const iv = setInterval(() => setClock(new Date().toLocaleTimeString("en-US", { hour: "2-digit", minute: "2-digit", second: "2-digit" })), 1000);
    return () => clearInterval(iv);
  }, []);

  // Memoized engine computations — prevents re-running expensive functions on every render
  const briefing = useMemo(() => buildBriefing(data ?? EMPTY), [data]);
  const health = useMemo(() => buildHealth(data ?? EMPTY), [data]);

  const toast = useCallback((text: string, type: "success" | "error" | "info" = "success") => {
    const id = uid();
    setToasts((t) => [...t, { id, type, text }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 4200);
  }, []);

  const dismissToast = useCallback((id: string) => setToasts((t) => t.filter((x) => x.id !== id)), []);

  useEffect(() => { refresh(); }, [refresh]);

  useEffect(() => {
    // Fetch calendar in background — silent fail if not connected yet
    apiFetch("/api/calendar/events")
      .then((res) => { if (res.events) setCalendarEvents(res.events as CalendarEvent[]); })
      .catch(() => {});
  }, []);

  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      const tag = (document.activeElement as HTMLElement)?.tagName;
      const inInput = tag === "INPUT" || tag === "TEXTAREA";
      // Cmd+K / Ctrl+K → global search
      if ((e.metaKey || e.ctrlKey) && e.key === "k") { e.preventDefault(); setShowSearch(true); return; }
      // ? → shortcuts help
      if (e.key === "?" && !inInput) { e.preventDefault(); setShowShortcuts(true); return; }
      // / → focus command bar
      if (e.key === "/" && !inInput) { e.preventDefault(); inputRef.current?.focus(); return; }
      // Escape cascade
      if (e.key === "Escape") {
        if (showSearch) { setShowSearch(false); return; }
        if (showShortcuts) { setShowShortcuts(false); return; }
        setModal(null);
      }
    };
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, [showSearch, showShortcuts]);

  // ── Speech recognition setup ──
  useEffect(() => {
    if (typeof window === "undefined") return;
    const W = window as unknown as Record<string, new () => SpeechRecogInstance>;
    const SR = W.SpeechRecognition || W.webkitSpeechRecognition;
    if (!SR) { setVoiceSupported(false); return; }

    const rec = new SR();
    rec.continuous = true;           // Keep open across multiple commands
    rec.interimResults = true;       // Show live transcript in input
    rec.lang = "en-US";
    rec.maxAlternatives = 1;

    rec.onresult = (e) => {
      // Walk results from resultIndex forward, process only final ones
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const result = e.results[i];
        if (!result) continue;
        const transcript = result[0]?.transcript?.trim();
        if (!transcript) continue;
        if (result.isFinal) {
          setCmd("");
          runCommandRef.current(transcript);
        } else {
          // Show interim transcript in command bar
          setCmd(transcript);
        }
      }
    };

    rec.onend = () => {
      // `continuous=true` normally only fires onend if stopped, aborted, or on error.
      // If we're still supposed to be listening, restart after a brief delay.
      if (continuousListenRef.current) {
        setTimeout(() => {
          if (continuousListenRef.current) {
            try { rec.start(); } catch { /* already starting */ }
          }
        }, 120);
      } else {
        setIsListening(false);
      }
    };

    rec.onerror = (e) => {
      // 'no-speech' isn't a real error — ignore it, recognition stays open
      if (e.error === "no-speech") return;
      // 'aborted' happens when we call rec.stop() intentionally
      if (e.error === "aborted") return;
      // Any real error stops listening
      continuousListenRef.current = false;
      setIsListening(false);
    };

    recognitionRef.current = rec;
  }, []);

  const speak = useCallback((text: string) => {
    if (!voiceOn || typeof window === "undefined" || !window.speechSynthesis) return;
    window.speechSynthesis.cancel();
    const utt = new SpeechSynthesisUtterance(text.replace(/[$,]/g, (c) => c === "$" ? " dollars " : " ").slice(0, 400));
    utt.rate = 1.05;
    utt.pitch = 1;
    if (voiceURI) {
      const voices = window.speechSynthesis.getVoices();
      const v = voices.find((x) => x.voiceURI === voiceURI);
      if (v) utt.voice = v;
    }
    window.speechSynthesis.speak(utt);
  }, [voiceOn, voiceURI]);

  const toggleListen = useCallback(() => {
    const rec = recognitionRef.current;
    if (!rec) return;
    if (isListening) {
      continuousListenRef.current = false;
      try { rec.stop(); } catch { /* already stopped */ }
      setIsListening(false);
      setCmd("");
    } else {
      continuousListenRef.current = true;
      try { rec.start(); setIsListening(true); } catch { /* already running */ }
    }
  }, [isListening]);

  const go = useCallback((v: View) => setView(v), []);

  const saveRecord = async (type: string, form: AnyRecord) => {
    try {
      if (modal?.record) {
        await apiFetch(`/api/${type}/${modal.record.id}`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(form) });
      } else {
        await apiFetch(`/api/${type}`, JSON_OPTS(form));
      }
      await refresh();
      setModal(null);
      toast(modal?.record ? "Saved." : `${(LABELS[type] || type).replace(/s$/, "").toLowerCase()} added.`);
    } catch (e) { toast("Save failed: " + String(e), "error"); }
  };

  const deleteRecord = (type: string, r: AnyRecord) => {
    setConfirm({
      message: `Delete this ${(LABELS[type] || type).replace(/s$/, "").toLowerCase()}? This cannot be undone.`,
      onConfirm: async () => {
        setConfirm(null);
        try {
          await apiFetch(`/api/${type}/${r.id}`, { method: "DELETE" });
          await refresh();
          toast("Deleted.", "info");
        } catch (e) { toast("Delete failed: " + String(e), "error"); }
      },
    });
  };

  const markMessagesRead = useCallback(async (ids: string[]) => {
    try {
      await apiFetch("/api/messages", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(ids.length ? { ids } : { markAll: true }) });
      await refresh();
    } catch { /* non-fatal */ }
  }, [refresh]);

  const addToOutbox = useCallback(async (a: Partial<BobApproval>) => {
    try {
      await apiFetch("/api/approvals", JSON_OPTS(a));
      await refresh();
      go("approvals");
      toast("Draft added to outbox.");
    } catch (e) { toast("Failed to add to outbox: " + String(e), "error"); }
  }, [refresh, go, toast]);

  const runCommand = useCallback(async (text: string) => {
    if (!text.trim() || !data) return;
    histRef.current = [text, ...histRef.current.filter((h) => h !== text)].slice(0, 30);
    histPos.current = -1;
    setCmd("");
    const entryId = uid();
    setFeed((f) => [...f, { id: entryId, q: text, res: { text: "Routing…", pending: true } }]);
    setView("command");
    try {
      const res = await apiFetch("/api/command", JSON_OPTS({ text }));
      if (res.effect?.addApproval) { await apiFetch("/api/approvals", JSON_OPTS(res.effect.addApproval)); await refresh(); }
      if (res.effect?.addMemory) { await apiFetch("/api/memories", JSON_OPTS(res.effect.addMemory)); await refresh(); }
      if (res.effect?.openForm) { setModal({ type: res.effect.openForm }); setFeed((f) => f.filter((e) => e.id !== entryId)); return; }
      if (res.effect?.openDossier) { setDossier(res.effect.openDossier); setView("dossier"); setFeed((f) => f.filter((e) => e.id !== entryId)); return; }
      const goto = res.goto;
      const replyText = res.text || "Done.";
      setFeed((f) => f.map((e) => e.id === entryId ? { ...e, res: { text: replyText, items: res.items, goto } } : e));
      speak(replyText);
    } catch {
      const errText = "The router hit an error — try rephrasing, or say \"help\" for fast commands.";
      setFeed((f) => f.map((e) => e.id === entryId ? { ...e, res: { text: errText } } : e));
    }
  }, [data, refresh, speak]);

  // keep a stable ref so SpeechRecognition onresult can call the latest version
  useEffect(() => { runCommandRef.current = runCommand; }, [runCommand]);

  const scanInbox = useCallback(async () => {
    setInboxStatus("scanning");
    setView("inbox");
    try {
      const res = await apiFetch("/api/gmail/scan", { method: "POST" });
      if (res.error === "gmail_not_connected") {
        setInboxStatus("error");
        return;
      }
      setInboxSignals(res.signals || []);
      setInboxScanned(res.scanned || 0);
      setInboxStatus("done");
    } catch {
      setInboxStatus("error");
    }
  }, []);

  if (!data) {
    return (
      <div className="bob-root" style={{ alignItems: "center", justifyContent: "center" }}>
        <div className="init-screen">
          <div className="init-logo mono">B·O·B</div>
          <div className="init-sub mono">BUSINESS OPERATING BRAIN</div>
          <div className="init-bar"><div className="init-bar-fill" /></div>
          <div className="init-status mono">CONNECTING TO DATABASE…</div>
        </div>
      </div>
    );
  }

  const b = briefing;
  const memHits = memQ ? data.memories.filter((m) => (m.title + m.content + m.category).toLowerCase().includes(memQ.toLowerCase())) : data.memories;

  const inboxBadge = inboxSignals ? inboxSignals.filter((s) => s.category === "lead" || s.category === "cash_signal").length || "" : "";
  const msgUnread = data.messages.filter((m) => !m.isRead).length;

  const NAV: [View, string, React.ReactNode, string | number][] = [
    ["briefing", "Briefing", <LayoutDashboard key="b" size={16} />, b.overdue.length || b.blockers.length ? "!" : ""],
    ["chat", "AI Brain", <Bot key="ch" size={16} />, ""],
    ["command", "Command", <TerminalSquare key="c" size={16} />, ""],
    ["inbox", "Inbox", <Mail key="ibx" size={16} />, inboxBadge],
    ["messages", "Messages", <MessageSquare key="msgs" size={16} />, msgUnread || ""],
    ["customers", "Customers", <Users key="u" size={16} />, data.customers.length || ""],
    ["jobs", "Jobs", <Hammer key="j" size={16} />, b.atRisk.length || ""],
    ["invoices", "Invoices", <FileText key="inv" size={16} />, b.overdue.length || ""],
    ["leads", "Leads", <Target key="l" size={16} />, b.newLeads.length || ""],
    ["followups", "Follow-ups", <BellRing key="f" size={16} />, b.fupsDue.length || ""],
    ["specialists", "Rent A Trade", <Building2 key="rat" size={16} />, b.ratNeeds.length || ""],
    ["strategy", "Strategy", <Compass key="st" size={16} />, ""],
    ["memories", "Memory", <Brain key="mem" size={16} />, ""],
    ["approvals", "Outbox", <Send key="ap" size={16} />, b.drafts.length || ""],
    ["data", "Data Intake", <Database key="d" size={16} />, health.length || ""],
    ["admin", "Admin", <Settings key="adm" size={16} />, ""],
  ];

  const listProps = (type: string) => ({
    type, data,
    onAdd: () => setModal({ type }),
    onEdit: (r: AnyRecord) => setModal({ type, record: r }),
    onDelete: (r: AnyRecord) => deleteRecord(type, r),
    rowAction: rowActions[type],
  });

  const rowActions: Record<string, (r: AnyRecord) => Array<{ label: string; gold?: boolean; onClick: () => void }> | null> = {
    invoices: (r) => bal(r as unknown as BobInvoice) > 0 ? [
      {
        label: "Payment", onClick: () => {
          setPayment({
            invoiceNum: String(r.invoiceNumber || "—"),
            balance: bal(r as unknown as BobInvoice),
            onConfirm: async (n: number) => {
              setPayment(null);
              try {
                await apiFetch(`/api/invoices/${r.id}/payment`, JSON_OPTS({ amount: n }));
                await refresh();
                toast(`Payment of ${fmt$(n)} recorded.`);
              } catch (e) { toast("Payment failed: " + String(e), "error"); }
            },
          });
        }
      },
      { label: "Chase", gold: true, onClick: () => addToOutbox(composeCollection(data, r as unknown as BobInvoice)) },
    ] : null,
    followups: (r) => r.status !== "done" ? [
      {
        label: "Done", onClick: async () => {
          await apiFetch(`/api/followups/${r.id}`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...r, status: "done" }) });
          await refresh();
        }
      },
      {
        label: "+1wk", gold: true, onClick: async () => {
          const base = (r.dueDate && String(r.dueDate) > todayStr()) ? String(r.dueDate).slice(0, 10) : todayStr();
          const dt = new Date(base); dt.setDate(dt.getDate() + 7);
          await apiFetch(`/api/followups/${r.id}`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...r, dueDate: dt.toISOString().slice(0, 10) }) });
          await refresh();
        }
      },
    ] : null,
    leads: (r) => !["won", "lost"].includes(r.status as string) ? [
      { label: "Chase", gold: true, onClick: () => addToOutbox(composeEstimateChase(data, r as unknown as import("@/lib/types").BobLead)) },
      {
        label: "Won → Job", onClick: async () => {
          let custId = matchCustomer(data, r.name as string, r.email as string, r.phone as string)?.id;
          if (!custId) {
            const newCust = await apiFetch("/api/customers", JSON_OPTS({ name: r.name, phone: r.phone || "", email: r.email || "", source: "manual" }));
            custId = newCust.id;
          }
          await apiFetch("/api/jobs", JSON_OPTS({ customerId: custId, title: r.serviceNeeded || r.name + " — new job", amount: Number(r.estimatedValue) || undefined, status: "scheduled", paymentStatus: "unpaid", nextAction: "Collect deposit", source: "manual" }));
          await apiFetch(`/api/leads/${r.id}`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...r, status: "won" }) });
          await refresh();
        }
      },
    ] : null,
  };

  const draftFor = async (c: BobCustomer) => {
    await addToOutbox(composeFollowUp(data, c));
  };

  return (
    <div className="bob-root">
      <Boot data={data} />
      {sideOpen && <div className="side-backdrop open" onClick={() => setSideOpen(false)} />}
      <aside className={`side${sideOpen ? " open" : ""}`}>
        <div className="logo">
          <span className="logo-mark mono">B·O·B</span>
          <span className="logo-sub">Business Operating Brain</span>
        </div>
        <nav aria-label="BOB modules">
          {NAV.map(([id, label, icon, badge]) => (
            <button key={id} className={`nav-btn ${view === id ? "on" : ""}`} aria-current={view === id ? "page" : undefined} onClick={() => { setView(id); setSideOpen(false); }}>
              {icon}<span>{label}</span>{badge ? <span className="badge mono">{badge}</span> : null}
            </button>
          ))}
        </nav>
        <div className="side-foot">
          <div className={`sys-status ${health.length ? "warn" : ""}`}><span className="sys-dot" /> {health.length ? `${health.length} DATA FLAG${health.length > 1 ? "S" : ""}` : "SYSTEMS NOMINAL"}</div>
          <div className="src-note">Database: <b>live</b>. AI: <b>live</b>.<br />Gmail: <b>{inboxSignals ? "scanned" : "tap Inbox"}</b>. Calendar: <b>{calendarEvents ? `${calendarEvents.length} upcoming` : "pending re-auth"}</b>.<br />Backups: <b>nightly auto + manual</b>.</div>
          <button className="btn btn-sm" onClick={() => signOut({ callbackUrl: "/login" })}>Sign out</button>
        </div>
      </aside>

      <main className="main">
        <div className="hud-corners" aria-hidden="true"><span /><span /><span /><span /></div>
        <div className="datastream ds-l" aria-hidden="true" />
        <div className="datastream ds-r" aria-hidden="true" />
        <div className="cmdbar">
          <button className="menu-toggle" onClick={() => setSideOpen((o) => !o)} aria-label="Toggle navigation"><Menu size={16} /></button>
          <button className="search-trigger" onClick={() => setShowSearch(true)} title="Global search (Cmd+K)"><Search size={14} /></button>
          <span className="cmd-prompt mono">BOB&gt;</span>
          <div className="cmdbar-wrap">
            <input
              ref={inputRef}
              className="mono"
              aria-label="Command BOB"
              placeholder='Ask BOB anything — "/" to focus · "what needs attention" · "draft follow-up for [name]"'
              value={cmd}
              onChange={(e) => { setCmd(e.target.value); setShowSuggest(true); }}
              onFocus={() => setShowSuggest(true)}
              onBlur={() => setTimeout(() => setShowSuggest(false), 150)}
              onKeyDown={(e) => {
                if (e.key === "Enter") { setShowSuggest(false); runCommand(cmd); }
                else if (e.key === "Escape") { setShowSuggest(false); setCmd(""); }
                else if (e.key === "ArrowUp") { e.preventDefault(); const h = histRef.current; if (!h.length) return; histPos.current = Math.min(histPos.current + 1, h.length - 1); setCmd(h[histPos.current]); }
                else if (e.key === "ArrowDown") { e.preventDefault(); const h = histRef.current; if (histPos.current <= 0) { histPos.current = -1; setCmd(""); return; } histPos.current--; setCmd(h[histPos.current]); }
              }}
            />
            {showSuggest && cmd.trim() && (
              <CommandSuggestions input={cmd} history={histRef.current} onSelect={(s) => { setCmd(s); setShowSuggest(false); inputRef.current?.focus(); }} />
            )}
          </div>
          {voiceSupported ? (
            <>
              <button
                className={`mic-btn${isListening ? " mic-active" : ""}`}
                onClick={toggleListen}
                title={isListening ? "Listening — click to stop" : "Click to speak a command"}
                aria-label={isListening ? "Stop voice input" : "Start voice input"}
              >
                {isListening ? <MicOff size={15} /> : <Mic size={15} />}
              </button>
              <button
                className={`voice-toggle${voiceOn ? " on" : ""}`}
                onClick={() => setVoiceOn((v) => !v)}
                title={voiceOn ? "Voice replies on — click to silence" : "Voice replies off — click to enable"}
              >
                {voiceOn ? <Volume2 size={14} /> : <VolumeX size={14} />}
              </button>
              <button
                className="voice-toggle"
                onClick={() => setShowVoicePicker(true)}
                title="Choose BOB's voice"
                aria-label="Voice settings"
              >
                <Settings size={14} />
              </button>
            </>
          ) : (
            <span className="voice-no-support">Voice: Chrome only</span>
          )}
          <button className="btn btn-gold btn-sm" onClick={() => { setShowSuggest(false); runCommand(cmd); }}>Run</button>
          <button className="help-btn" onClick={() => setShowShortcuts(true)} title="Keyboard shortcuts (?)">?</button>
        </div>
        <div className="content">
          {view === "briefing" && <Briefing data={data} go={go} run={runCommand} inboxSignals={inboxSignals} calendarEvents={calendarEvents} rippleTick={rippleTick} precomputed={briefing} clock={clock} />}
          {view === "chat" && <ChatView />}
          {view === "command" && <CommandView feed={feed} go={go} />}
          {view === "inbox" && <InboxView signals={inboxSignals} status={inboxStatus} scanned={inboxScanned} onScan={scanInbox} onDraft={addToOutbox} />}
          {view === "messages" && <MessagesView messages={data.messages} data={data} onMarkRead={markMessagesRead} />}
          {view === "strategy" && <StrategyView data={data} />}
          {view === "customers" && <ListView {...listProps("customers")} onEdit={(r) => { setDossier(r.id as string); setView("dossier"); }} />}
          {view === "dossier" && dossier && <Dossier id={dossier} data={data} go={go} onEdit={(r) => setModal({ type: "customers", record: r as unknown as AnyRecord })} onDraft={draftFor} />}
          {view === "jobs" && (
            <>
              <div className="view-toggle-bar">
                <button className={`view-toggle-btn${jobsView === "list" ? " active" : ""}`} onClick={() => setJobsView("list")}><List size={13} /> List</button>
                <button className={`view-toggle-btn${jobsView === "board" ? " active" : ""}`} onClick={() => setJobsView("board")}><LayoutGrid size={13} /> Board</button>
              </div>
              {jobsView === "list" ? <ListView {...listProps("jobs")} /> : (
                <div>
                  <div className="view-head"><h2 className="display">Jobs — Board</h2><button className="btn btn-gold" onClick={() => setModal({ type: "jobs" })}><Plus size={14} /> Add</button></div>
                  <JobsBoard data={data} onEdit={(r) => setModal({ type: "jobs", record: r })} onDelete={(r) => deleteRecord("jobs", r)} />
                </div>
              )}
            </>
          )}
          {(["invoices", "leads", "followups", "specialists"] as View[]).includes(view) && <ListView {...listProps(view)} />}
          {view === "memories" && (
            <ListView {...listProps("memories")} extraHead={
              <div className="mem-search">
                <input placeholder="Search memory…" value={memQ} onChange={(e) => setMemQ(e.target.value)} />
                {memQ && <span className="hint">{memHits.length} match{memHits.length !== 1 ? "es" : ""}</span>}
              </div>
            } data={{ ...data, memories: memHits }} />
          )}
          {view === "approvals" && <Outbox data={data} refresh={refresh} onAdd={() => setModal({ type: "approvals" })} />}
          {view === "data" && <DataView data={data} refresh={refresh} go={go} onConfirm={(msg, fn) => setConfirm({ message: msg, onConfirm: fn })} onToast={toast} />}
          {view === "admin" && <AdminPanel />}
        </div>
      </main>

      {modal && (
        <EntityForm
          type={modal.type}
          record={modal.record}
          data={data}
          onClose={() => setModal(null)}
          onSave={(form) => saveRecord(modal.type, form)}
        />
      )}
      <VoiceBar active={isListening} />
      <Toasts toasts={toasts} dismiss={dismissToast} />
      {confirm && <ConfirmDialog message={confirm.message} onConfirm={confirm.onConfirm} onCancel={() => setConfirm(null)} />}
      {payment && <PaymentDialog invoiceNum={payment.invoiceNum} balance={payment.balance} onConfirm={payment.onConfirm} onCancel={() => setPayment(null)} />}
      {showVoicePicker && <VoicePicker current={voiceURI} onSelect={setVoiceURI} onClose={() => setShowVoicePicker(false)} />}
      {showSearch && data && <GlobalSearch data={data} onNavigate={go} onDossier={(id) => { setDossier(id); setView("dossier"); }} onClose={() => setShowSearch(false)} />}
      {showShortcuts && <ShortcutHelp onClose={() => setShowShortcuts(false)} />}
    </div>
  );
}
