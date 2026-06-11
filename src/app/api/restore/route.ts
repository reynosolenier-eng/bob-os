import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/api-helpers";
import { prisma } from "@/lib/prisma";

const d = (s?: string) => (s && String(s).trim() ? new Date(String(s).slice(0, 10) + "T12:00:00Z") : null);
const num = (v: unknown) => (v === "" || v === null || v === undefined ? null : Number(v));
const created = (r: Record<string, unknown>) => d(r.created_at as string) || new Date();

export async function POST(req: NextRequest) {
  const err = await requireAuth(); if (err) return err;

  const raw = await req.json() as Record<string, unknown[]>;
  if (!raw || !Array.isArray(raw.customers)) {
    return NextResponse.json({ error: "Not a valid BOB backup" }, { status: 400 });
  }

  const custIds = new Set((raw.customers || []).map((c) => (c as Record<string, unknown>).id as string));
  const link = (id: unknown) => (id && custIds.has(id as string) ? (id as string) : null);

  // Wipe and restore in a transaction
  await prisma.$transaction(async (tx) => {
    await tx.auditLog.deleteMany();
    await tx.event.deleteMany();
    await tx.approvalItem.deleteMany();
    await tx.followUp.deleteMany();
    await tx.memoryItem.deleteMany();
    await tx.specialist.deleteMany();
    await tx.lead.deleteMany();
    await tx.invoice.deleteMany();
    await tx.job.deleteMany();
    await tx.customer.deleteMany();

    for (const r of (raw.customers || []) as Record<string, unknown>[]) {
      if (!r || !r.id) continue;
      await tx.customer.upsert({
        where: { id: r.id as string },
        create: { id: r.id as string, externalId: r.external_id as string || null, name: r.name as string || "Unnamed", phone: r.phone as string || null, email: r.email as string || null, address: r.address as string || null, tags: r.tags as string || null, notes: r.notes as string || null, source: r.source as string || "manual", createdAt: created(r) },
        update: { name: r.name as string || "Unnamed" },
      });
    }

    for (const r of (raw.jobs || []) as Record<string, unknown>[]) {
      if (!r || !r.id) continue;
      await tx.job.upsert({
        where: { id: r.id as string },
        create: { id: r.id as string, externalId: r.external_id as string || null, customerId: link(r.customer_id), title: r.title as string || "Untitled", address: r.address as string || null, scope: r.scope as string || null, status: r.status as string || "scheduled", startDate: d(r.start_date as string), dueDate: d(r.due_date as string), crew: r.crew as string || null, amount: num(r.amount), paymentStatus: r.payment_status as string || "unpaid", nextAction: r.next_action as string || null, blockers: r.blockers as string || null, source: r.source as string || "manual", createdAt: created(r) },
        update: { title: r.title as string || "Untitled" },
      });
    }

    for (const r of (raw.invoices || []) as Record<string, unknown>[]) {
      if (!r || !r.id) continue;
      await tx.invoice.upsert({
        where: { id: r.id as string },
        create: { id: r.id as string, externalId: r.external_id as string || null, customerId: link(r.customer_id), invoiceNumber: r.invoice_number as string || null, amount: num(r.amount) ?? 0, amountPaid: num(r.amount_paid) ?? 0, dueDate: d(r.due_date as string), status: r.status as string || "sent", notes: r.notes as string || null, unlinkedName: r.unlinked_name as string || null, source: r.source as string || "manual", createdAt: created(r) },
        update: { amount: num(r.amount) ?? 0 },
      });
    }

    for (const r of (raw.leads || []) as Record<string, unknown>[]) {
      if (!r || !r.id) continue;
      await tx.lead.upsert({
        where: { id: r.id as string },
        create: { id: r.id as string, name: r.name as string || "Unnamed", source: r.source as string || null, phone: r.phone as string || null, email: r.email as string || null, serviceNeeded: r.service_needed as string || null, status: r.status as string || "new", estimatedValue: num(r.estimated_value), nextFollowUp: d(r.next_follow_up as string), notes: r.notes as string || null, createdAt: created(r) },
        update: { name: r.name as string || "Unnamed" },
      });
    }

    for (const r of (raw.followups || []) as Record<string, unknown>[]) {
      if (!r || !r.id) continue;
      await tx.followUp.upsert({
        where: { id: r.id as string },
        create: { id: r.id as string, customerId: link(r.customer_id), dueDate: d(r.due_date as string), priority: r.priority as string || "medium", message: r.message as string || "", status: r.status as string || "pending", source: r.source as string || "manual", createdAt: created(r) },
        update: { message: r.message as string || "" },
      });
    }

    for (const r of (raw.memories || []) as Record<string, unknown>[]) {
      if (!r || !r.id) continue;
      await tx.memoryItem.upsert({
        where: { id: r.id as string },
        create: { id: r.id as string, category: r.category as string || "note", title: r.title as string || "Note", content: r.content as string || "", importance: r.importance as string || "medium", source: r.source as string || "manual", createdAt: created(r) },
        update: { title: r.title as string || "Note" },
      });
    }

    for (const r of (raw.approvals || []) as Record<string, unknown>[]) {
      if (!r || !r.id) continue;
      await tx.approvalItem.upsert({
        where: { id: r.id as string },
        create: { id: r.id as string, type: r.type as string || "text", recipient: r.recipient as string || "", subject: r.subject as string || null, body: r.body as string || "", relatedType: r.related_type as string || null, relatedId: r.related_id as string || null, status: r.status as string || "pending", createdAt: created(r) },
        update: { body: r.body as string || "" },
      });
    }

    for (const r of (raw.specialists || []) as Record<string, unknown>[]) {
      if (!r || !r.id) continue;
      await tx.specialist.upsert({
        where: { id: r.id as string },
        create: { id: r.id as string, name: r.name as string || "Unnamed", trade: r.trade as string || null, phone: r.phone as string || null, profileStatus: r.profile_status as string || "incomplete", onboarding: r.onboarding as string || "applied", nextAction: r.next_action as string || null, notes: r.notes as string || null, source: r.source as string || "manual", createdAt: created(r) },
        update: { name: r.name as string || "Unnamed" },
      });
    }

    await tx.auditLog.create({ data: { actor: "system", action: "imported", payload: JSON.stringify({ source: "restore", counts: Object.fromEntries(Object.keys(raw).map((k) => [k, Array.isArray(raw[k]) ? raw[k].length : 0])) }) } });
  });

  return NextResponse.json({ ok: true });
}
