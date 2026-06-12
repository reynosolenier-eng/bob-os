"use client";

import React, { useState, useEffect, useRef, useCallback, useMemo } from "react";
import dynamic from "next/dynamic";
import {
  LayoutDashboard, TerminalSquare, Users, Hammer, FileText, Target,
  BellRing, Brain, Send, Building2, Plus, Check, X, Trash2, Pencil,
  AlertTriangle, Copy, Sparkles, Database, ChevronRight, Compass,
  Upload, Link2, Mail, RefreshCw, Calendar, Mic, MicOff, Volume2, VolumeX, Menu,
} from "lucide-react";

const NeuralSphere = dynamic(() => import("./NeuralSphere"), { ssr: false });
import Papa from "papaparse";
import { signOut } from "next-auth/react";
import {
  fmt$, bal, cName, invStatus, buildBriefing, buildInsights, buildHealth,
  buildTimeline, readiness, snapshot, matchCustomer, lastTouch, daysSince,
  custRisk, relatedMemories, todayStr,
} from "@/lib/engine";
import type {
  BobData, BobCustomer, BobInvoice, BobApproval, InboxSignal, CalendarEvent,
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
  | "briefing" | "command" | "customers" | "dossier" | "jobs" | "invoices"
  | "leads" | "followups" | "specialists" | "memories" | "approvals"
  | "strategy" | "data" | "inbox";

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
  followups: [], memories: [], approvals: [], specialists: [],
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
  "show blocked jobs", "which leads are worth the most", "draft follow-up for",
  "draft collection message for", "show customers with overdue invoices",
  "add customer", "add job", "add invoice", "add lead", "add follow-up",
  "how is business", "what should I prioritize", "show active jobs",
  "show pipeline value", "show all specialists", "show pending approvals",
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

// ─── briefing view ────────────────────────────────────────────────────────────

function Briefing({ data, go, run, inboxSignals, calendarEvents, rippleTick, precomputed }: { data: BobData; go: (v: View) => void; run: (text: string) => void; inboxSignals?: InboxSignal[] | null; calendarEvents?: CalendarEvent[] | null; rippleTick?: boolean; precomputed?: ReturnType<typeof buildBriefing> }) {
  const b = useMemo(() => precomputed ?? buildBriefing(data), [precomputed, data]);
  const insights = useMemo(() => buildInsights(data), [data]);
  const healthFlagCount = useMemo(() => buildHealth(data).length, [data]);
  const hour = new Date().getHours();
  const greet = hour < 12 ? "Good morning" : hour < 18 ? "Good afternoon" : "Good evening";
  const totalRecords = Object.values(data).reduce((s, a) => s + (a as unknown[]).length, 0);

  if (totalRecords === 0) return (
    <div>
      <h1 className="display brief-greet">{greet}, Lenny.</h1>
      <p className="brief-sub">BOB's engine is live and connected to your database. Use the sidebar to add records, or import a CSV from Housecall Pro in Data Intake.</p>
      <div className="btn-row">
        <button className="btn btn-gold" onClick={() => go("customers")}><Plus size={14} /> Add first customer</button>
        <button className="btn" onClick={() => go("data")}><Database size={14} /> Import CSV</button>
      </div>
    </div>
  );

  const Section = ({ icon, title, tone, children, onClick }: { icon: React.ReactNode; title: string; tone?: string; children: React.ReactNode; onClick?: () => void }) => (
    <div className={`bsec bsec-${tone || "dim"}`} onClick={onClick} style={onClick ? { cursor: "pointer" } : {}}>
      <div className="bsec-head">{icon}<span>{title}</span>{onClick && <ChevronRight size={14} className="bsec-go" />}</div>
      {children}
    </div>
  );
  const Line = ({ l, r }: { l: string; r: string | number }) => <div className="bline"><span>{l}</span><span className="mono">{r}</span></div>;

  const aging: Record<string, number> = { "Current": 0, "1–30 late": 0, "31–60 late": 0, "60+ late": 0 };
  data.invoices.forEach((i) => {
    const v = bal(i); if (v <= 0) return;
    const t = i.dueDate ? daysSince(i.dueDate) : 0;
    if (!t || t <= 0) aging["Current"] += v;
    else if (t <= 30) aging["1–30 late"] += v;
    else if (t <= 60) aging["31–60 late"] += v;
    else aging["60+ late"] += v;
  });
  const pipe: Record<string, number> = {};
  data.leads.filter((l) => !["won", "lost"].includes(l.status)).forEach((l) => { pipe[l.status] = (pipe[l.status] || 0) + (Number(l.estimatedValue) || 0); });
  const maxA = Math.max(1, ...Object.values(aging));
  const maxP = Math.max(1, ...Object.values(pipe));
  const tones = ["green", "gold", "red", "red"];

  return (
    <div>
      <div className="hud mono">
        <span className="hud-tag">◤ BOB OS</span>
        <span>{todayStr()}</span>
        <span>AR {fmt$(data.invoices.reduce((s, i) => s + bal(i), 0))}</span>
        <span>PIPE {fmt$(data.leads.filter((l) => !["won", "lost"].includes(l.status)).reduce((s, l) => s + (Number(l.estimatedValue) || 0), 0))}</span>
        <span>JOBS {b.active.length}</span>
        <span className="hud-cursor">▮</span>
      </div>
      <h1 className="display brief-greet">{greet}, Lenny. Here&apos;s what needs attention.</h1>
      <div className="chips">
        {["Who owes me money", "What is blocked", "Which leads are worth the most", "Customers with overdue invoices"].map((c) => (
          <button key={c} className="chip" onClick={() => run(c)}>{c}</button>
        ))}
      </div>
      {inboxSignals && inboxSignals.length > 0 && (
        <div className="bsec bsec-cyan" style={{ marginBottom: 14, cursor: "pointer" }} onClick={() => go("inbox")}>
          <div className="bsec-head"><Mail size={14} /><span>Inbox signals</span><ChevronRight size={14} className="bsec-go" /></div>
          {(() => {
            const leads = inboxSignals.filter((s) => s.category === "lead").length;
            const cash = inboxSignals.filter((s) => s.category === "cash_signal").length;
            const threads = inboxSignals.filter((s) => s.category === "customer_thread").length;
            return (
              <>
                {leads > 0 && <div className="bline"><span>New leads in inbox</span><span className="mono">{leads}</span></div>}
                {cash > 0 && <div className="bline"><span>Cash signals</span><span className="mono">{cash}</span></div>}
                {threads > 0 && <div className="bline"><span>Customer threads</span><span className="mono">{threads}</span></div>}
                <div className="bline"><span>Top signal</span><span className="mono" style={{ maxWidth: 220, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{inboxSignals[0].subject.slice(0, 36)}</span></div>
              </>
            );
          })()}
        </div>
      )}
      {calendarEvents && calendarEvents.length > 0 && (
        <div className="bsec bsec-dim" style={{ marginBottom: 14 }}>
          <div className="bsec-head"><Calendar size={14} /><span>Upcoming — next {calendarEvents.length} event{calendarEvents.length !== 1 ? "s" : ""}</span></div>
          {calendarEvents.slice(0, 5).map((ev) => {
            const dt = ev.allDay
              ? ev.start
              : new Date(ev.start).toLocaleString("en-US", { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
            return (
              <div key={ev.id} className="bline">
                <span>{ev.summary.slice(0, 44)}</span>
                <span className="mono" style={{ fontSize: "0.72rem", opacity: 0.7 }}>{String(dt)}</span>
              </div>
            );
          })}
        </div>
      )}
      <MorningReport data={data} />
      <Ticker data={data} />
      <div className="bsec sphere-panel">
        <div className="bsec-head"><Compass size={14} /><span>Neural Operations Sphere — South Florida grid</span></div>
        <div className="sphere-wrap">
          <div className="sphere-canvas-wrap">
            <NeuralSphere data={data} ripple={rippleTick} />
          </div>
          <div className="globe-stats mono">
            <div className="gs-line"><span>NODES</span><span><Count v={data.customers.length} /></span></div>
            <div className="gs-line"><span>OPEN OPS</span><span><Count v={data.jobs.filter((j) => j.status !== "done").length} /></span></div>
            <div className="gs-line"><span>OPEN AR</span><span><Count money v={data.invoices.reduce((s, i) => s + bal(i), 0)} /></span></div>
            <div className="gs-line"><span>PIPELINE</span><span><Count money v={data.leads.filter((l) => !["won", "lost"].includes(l.status)).reduce((s, l) => s + (Number(l.estimatedValue) || 0), 0)} /></span></div>
            <div className="gs-div" />
            <div className="gs-sub">TOP AR SIGNALS — TARGET LOCKED</div>
            {(() => {
              const topAR = data.customers.map((c) => ({ c, owed: data.invoices.filter((i) => i.customerId === c.id).reduce((s, i) => s + bal(i), 0) })).filter((x) => x.owed > 0).sort((a, b) => b.owed - a.owed).slice(0, 3);
              return topAR.length === 0 ? <div className="gs-line"><span>ALL CLEAR</span><span>✓</span></div> : topAR.map((x) => (<div key={x.c.id} className="gs-line gold"><span>{x.c.name.slice(0, 18).toUpperCase()}</span><span>{fmt$(x.owed)}</span></div>));
            })()}
          </div>
        </div>
      </div>
      <div className="focus-card">
        <div className="focus-label">Recommended focus</div>
        {b.focus.map((f, i) => <div key={i} className="focus-line"><span className="focus-num mono">{i + 1}</span>{f}</div>)}
      </div>
      {insights.length > 0 && (
        <div className="bsec bsec-cyan" style={{ marginBottom: 20 }}>
          <div className="bsec-head"><Sparkles size={14} /><span>Operator insights — gaps BOB sees across the graph</span></div>
          {insights.map((t, i) => <div key={i} className="bline"><span>{t}</span></div>)}
        </div>
      )}
      <div className="bgrid">
        <div className="bsec core-panel">
          <div className="bsec-head"><Compass size={14} /><span>System core</span></div>
          <div className="core-row">
            <div className="core-gauge-wrap"><Gauge value={readiness(data).score} label="READINESS" /></div>
            <div className="core-stats">
              <div className="bline"><span>Open AR</span><span className="mono"><Count money v={data.invoices.reduce((s, i) => s + bal(i), 0)} /></span></div>
              <div className="bline"><span>Pipeline</span><span className="mono"><Count money v={data.leads.filter((l) => !["won", "lost"].includes(l.status)).reduce((s, l) => s + (Number(l.estimatedValue) || 0), 0)} /></span></div>
              <div className="bline"><span>Active jobs</span><span className="mono"><Count v={b.active.length} /></span></div>
              <div className="bline"><span>Data flags</span><span className="mono"><Count v={healthFlagCount} /></span></div>
            </div>
          </div>
        </div>
        <Section icon={<FileText size={14} />} title="Cash" tone={b.overdueTotal ? "red" : "green"} onClick={() => go("invoices")}>
          <Line l="Overdue" r={`${fmt$(b.overdueTotal)} · ${b.overdue.length} inv`} />
          <Line l="Expected (7 days)" r={fmt$(b.dueSoonTotal)} />
          {b.overdue.slice(0, 2).map((i) => <Line key={i.id} l={cName(data, i.customerId)} r={fmt$(bal(i)) + " overdue"} />)}
        </Section>
        <Section icon={<Hammer size={14} />} title="Jobs" tone={b.blockers.length ? "red" : "cyan"} onClick={() => go("jobs")}>
          <Line l="Active" r={b.active.length} />
          <Line l="At risk / blocked" r={b.atRisk.length} />
          {b.blockers.slice(0, 2).map((j) => <Line key={j.id} l={j.title.slice(0, 28)} r="blocked" />)}
        </Section>
        <Section icon={<Target size={14} />} title="Leads & follow-ups" tone={b.fupsDue.length ? "gold" : "dim"} onClick={() => go("leads")}>
          <Line l="New leads" r={b.newLeads.length} />
          <Line l="Follow-ups due" r={b.fupsDue.length + b.leadFups.length} />
          <Line l="Pipeline value" r={fmt$(data.leads.filter((l) => !["won", "lost"].includes(l.status)).reduce((s, l) => s + (Number(l.estimatedValue) || 0), 0))} />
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
          {b.blockers.length === 0 ? <Line l="None" r="✓" /> : b.blockers.slice(0, 3).map((j) => <Line key={j.id} l={j.blockers?.slice(0, 30) || ""} r={j.title.slice(0, 16)} />)}
        </Section>
      </div>
      {(Object.values(aging).some((v) => v > 0) || Object.keys(pipe).length > 0) && (
        <div className="bgrid" style={{ marginTop: 12 }}>
          <div className="bsec">
            <div className="bsec-head"><FileText size={14} /><span>Receivables aging</span></div>
            {Object.entries(aging).map(([k, v], i) => (<div key={k} className="bar-row"><span className="bar-label">{k}</span><div className="bar-track"><div className={`bar-fill bar-${tones[i]}`} style={{ width: (v / maxA * 100) + "%" }} /></div><span className="mono bar-val">{fmt$(v)}</span></div>))}
          </div>
          <div className="bsec">
            <div className="bsec-head"><Target size={14} /><span>Pipeline value by stage</span></div>
            {Object.keys(pipe).length === 0 ? <div className="row-sub">No open leads in the pipeline.</div> : Object.entries(pipe).map(([k, v]) => (<div key={k} className="bar-row"><span className="bar-label">{k}</span><div className="bar-track"><div className="bar-fill bar-cyan" style={{ width: (v / maxP * 100) + "%" }} /></div><span className="mono bar-val">{fmt$(v)}</span></div>))}
          </div>
        </div>
      )}
      <div className="dos-block" style={{ marginTop: 20 }}>
        <div className="ob-label">Business history — recent</div>
        <div className="tl">{buildTimeline(data).slice(0, 10).map((e, i) => <div key={i} className="tl-item"><span className="mono tl-date">{dateStr(e.date)}</span><span>{e.label}{e.who ? " · " + e.who : ""}</span></div>)}</div>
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
  const [rippleTick, setRippleTick] = useState(false);
  const [voiceSupported, setVoiceSupported] = useState(true);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [confirm, setConfirm] = useState<{ message: string; onConfirm: () => void } | null>(null);
  const [payment, setPayment] = useState<{ invoiceNum: string; balance: number; onConfirm: (n: number) => void } | null>(null);
  const [showSuggest, setShowSuggest] = useState(false);
  const [sideOpen, setSideOpen] = useState(false);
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

  // Persist voice preference
  useEffect(() => {
    if (typeof window !== "undefined") localStorage.setItem("bobVoiceOn", String(voiceOn));
  }, [voiceOn]);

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
      if (e.key === "/" && tag !== "INPUT" && tag !== "TEXTAREA") { e.preventDefault(); inputRef.current?.focus(); }
      if (e.key === "Escape") setModal(null);
    };
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, []);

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
    window.speechSynthesis.speak(utt);
  }, [voiceOn]);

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
        <div className="loading mono">BOB · spinning up the engine…</div>
      </div>
    );
  }

  const b = briefing;
  const memHits = memQ ? data.memories.filter((m) => (m.title + m.content + m.category).toLowerCase().includes(memQ.toLowerCase())) : data.memories;

  const inboxBadge = inboxSignals ? inboxSignals.filter((s) => s.category === "lead" || s.category === "cash_signal").length || "" : "";

  const NAV: [View, string, React.ReactNode, string | number][] = [
    ["briefing", "Briefing", <LayoutDashboard key="b" size={16} />, b.overdue.length || b.blockers.length ? "!" : ""],
    ["command", "Command", <TerminalSquare key="c" size={16} />, ""],
    ["inbox", "Inbox", <Mail key="ibx" size={16} />, inboxBadge],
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
            </>
          ) : (
            <span className="voice-no-support">Voice: Chrome only</span>
          )}
          <button className="btn btn-gold btn-sm" onClick={() => { setShowSuggest(false); runCommand(cmd); }}>Run</button>
        </div>
        <div className="content">
          {view === "briefing" && <Briefing data={data} go={go} run={runCommand} inboxSignals={inboxSignals} calendarEvents={calendarEvents} rippleTick={rippleTick} precomputed={briefing} />}
          {view === "command" && <CommandView feed={feed} go={go} />}
          {view === "inbox" && <InboxView signals={inboxSignals} status={inboxStatus} scanned={inboxScanned} onScan={scanInbox} onDraft={addToOutbox} />}
          {view === "strategy" && <StrategyView data={data} />}
          {view === "customers" && <ListView {...listProps("customers")} onEdit={(r) => { setDossier(r.id as string); setView("dossier"); }} />}
          {view === "dossier" && dossier && <Dossier id={dossier} data={data} go={go} onEdit={(r) => setModal({ type: "customers", record: r as unknown as AnyRecord })} onDraft={draftFor} />}
          {(["jobs", "invoices", "leads", "followups", "specialists"] as View[]).includes(view) && <ListView {...listProps(view)} />}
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
    </div>
  );
}
