// BOB — backup migration script
// Usage: node scripts/migrate-backup.mjs path/to/bob-backup-YYYY-MM-DD.json
// Ingests a prototype backup into Postgres via Prisma, preserving record IDs,
// converting date strings to DateTime, and backfilling the events timeline.
// Idempotent: re-running upserts by id, so no duplicates.

import { PrismaClient } from "@prisma/client";
import { readFileSync } from "fs";

const prisma = new PrismaClient();
const file = process.argv[2];
if (!file) { console.error("Usage: node scripts/migrate-backup.mjs <bob-backup.json>"); process.exit(1); }

const raw = JSON.parse(readFileSync(file, "utf8"));
const d = (s) => (s && String(s).trim() ? new Date(String(s).slice(0, 10) + "T12:00:00Z") : null);
const num = (v) => (v === "" || v === null || v === undefined ? null : Number(v));
const created = (r) => d(r.created_at) || new Date();

const stats = {};
const count = (k, n) => (stats[k] = (stats[k] || 0) + n);

async function up(model, rows, map) {
  for (const r of rows || []) {
    if (!r || !r.id) continue;
    const data = map(r);
    await model.upsert({ where: { id: r.id }, create: { id: r.id, ...data }, update: data });
  }
  count(model === prisma.customer ? "customers" : "rows", (rows || []).length);
}

async function main() {
  // Order matters: customers first so relations resolve.
  await up(prisma.customer, raw.customers, (r) => ({
    externalId: r.external_id || null, name: r.name || "Unnamed", phone: r.phone || null,
    email: r.email || null, address: r.address || null, tags: r.tags || null, notes: r.notes || null,
    source: r.source || "manual", createdAt: created(r)
  }));
  const custIds = new Set((raw.customers || []).map((c) => c.id));
  const link = (id) => (id && custIds.has(id) ? id : null);

  await up(prisma.job, raw.jobs, (r) => ({
    externalId: r.external_id || null, customerId: link(r.customer_id), title: r.title || "Untitled job",
    address: r.address || null, scope: r.scope || null, status: r.status || "scheduled",
    startDate: d(r.start_date), dueDate: d(r.due_date), crew: r.crew || null, amount: num(r.amount),
    paymentStatus: r.payment_status || "unpaid", nextAction: r.next_action || null,
    blockers: r.blockers || null, source: r.source || "manual", createdAt: created(r)
  }));
  await up(prisma.invoice, raw.invoices, (r) => ({
    externalId: r.external_id || null, customerId: link(r.customer_id), jobId: null,
    invoiceNumber: r.invoice_number || null, amount: num(r.amount) ?? 0, amountPaid: num(r.amount_paid) ?? 0,
    dueDate: d(r.due_date), status: r.status || "sent", notes: r.notes || null,
    unlinkedName: r.unlinked_name || null, source: r.source || "manual", createdAt: created(r)
  }));
  await up(prisma.lead, raw.leads, (r) => ({
    externalId: r.external_id || null, name: r.name || "Unnamed lead", source: r.source || null,
    phone: r.phone || null, email: r.email || null, serviceNeeded: r.service_needed || null,
    status: r.status || "new", estimatedValue: num(r.estimated_value), nextFollowUp: d(r.next_follow_up),
    notes: r.notes || null, createdAt: created(r)
  }));
  await up(prisma.followUp, raw.followups, (r) => ({
    customerId: link(r.customer_id), dueDate: d(r.due_date), priority: r.priority || "medium",
    message: r.message || "", status: r.status || "pending", source: r.source || "manual", createdAt: created(r)
  }));
  await up(prisma.memoryItem, raw.memories, (r) => ({
    category: r.category || "note", title: r.title || "Note", content: r.content || "",
    importance: r.importance || "medium", source: r.source || "manual", createdAt: created(r)
  }));
  await up(prisma.approvalItem, raw.approvals, (r) => ({
    type: r.type || "text", recipient: r.recipient || "", subject: r.subject || null, body: r.body || "",
    relatedType: r.related_type || null, relatedId: r.related_id || null,
    status: r.status || "pending", createdAt: created(r)
  }));
  await up(prisma.specialist, raw.specialists, (r) => ({
    name: r.name || "Unnamed", trade: r.trade || null, phone: r.phone || null,
    profileStatus: r.profile_status || "incomplete", onboarding: r.onboarding || "applied",
    nextAction: r.next_action || null, notes: r.notes || null, source: r.source || "manual", createdAt: created(r)
  }));

  // Timeline backfill (mirrors the prototype's derived timeline, made persistent).
  const ev = [];
  for (const c of raw.customers || []) ev.push({ entityType: "customer", entityId: c.id, customerId: c.id, label: "Customer added", occurredAt: created(c) });
  for (const j of raw.jobs || []) ev.push({ entityType: "job", entityId: j.id, customerId: link(j.customer_id), label: `Job created — ${j.title}`, occurredAt: created(j) });
  for (const i of raw.invoices || []) ev.push({ entityType: "invoice", entityId: i.id, customerId: link(i.customer_id), label: `Invoice #${i.invoice_number || "—"} created — $${i.amount}`, occurredAt: created(i) });
  for (const f of raw.followups || []) ev.push({ entityType: "followup", entityId: f.id, customerId: link(f.customer_id), label: `Follow-up created — ${(f.message || "").slice(0, 60)}`, occurredAt: created(f) });
  if (ev.length) await prisma.event.createMany({ data: ev, skipDuplicates: true });

  await prisma.auditLog.create({ data: { actor: "system", action: "imported", payload: JSON.stringify({ file, counts: Object.fromEntries(Object.keys(raw).map((k) => [k, (raw[k] || []).length || 0])) }) } });

  console.log("Migration complete:");
  for (const k of Object.keys(raw)) if (Array.isArray(raw[k])) console.log(`  ${k}: ${raw[k].length}`);
  console.log(`  events backfilled: ${ev.length}`);
}

main().catch((e) => { console.error(e); process.exit(1); }).finally(() => prisma.$disconnect());
