import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/api-helpers";
import { prisma } from "@/lib/prisma";
import { todayStr } from "@/lib/engine";

const d = (s?: string) => (s && String(s).trim() ? new Date(String(s).slice(0, 10) + "T12:00:00Z") : null);

export async function POST(req: NextRequest) {
  const err = await requireAuth();
  if (err) return err;

  const { target, rows, opts } = await req.json() as {
    target: string;
    rows: Record<string, unknown>[];
    opts: { allowDup?: boolean; autoCreate?: boolean };
  };

  const result = { created: 0, updated: 0, linked: 0, autoCustomers: 0, skippedDup: 0, unlinked: 0, skippedErr: 0 };

  for (const r of rows) {
    if ((r.__errors as string[] | undefined)?.length) { result.skippedErr++; continue; }

    const extId = r.external_id ? String(r.external_id).trim() : "";

    // If dup flag set and no externalId anchor, respect allowDup opt
    if (r.__dup && !extId && !opts.allowDup) { result.skippedDup++; continue; }

    try {
      if (target === "customers") {
        const existing = extId ? await prisma.customer.findFirst({ where: { externalId: extId } }) : null;
        if (existing) {
          await prisma.customer.update({
            where: { id: existing.id },
            data: {
              externalId: extId || null,
              name: String(r.name || "Unnamed"),
              phone: r.phone as string || null,
              email: r.email as string || null,
              address: r.address as string || null,
              tags: r.tags as string || null,
              notes: r.notes as string || null,
            },
          });
          result.updated++;
        } else {
          await prisma.customer.create({
            data: {
              id: extId ? `hcp-${extId}` : crypto.randomUUID(),
              externalId: extId || null,
              name: String(r.name || "Unnamed"),
              phone: r.phone as string || null,
              email: r.email as string || null,
              address: r.address as string || null,
              tags: r.tags as string || null,
              notes: r.notes as string || null,
              source: "imported",
              createdAt: new Date(todayStr()),
            },
          });
          result.created++;
        }
      } else if (target === "jobs") {
        const cid = r.customer_id as string | undefined;
        const existing = extId ? await prisma.job.findFirst({ where: { externalId: extId } }) : null;
        if (existing) {
          await prisma.job.update({
            where: { id: existing.id },
            data: {
              customerId: cid || existing.customerId,
              title: String(r.title || existing.title),
              address: (r.address as string) || existing.address,
              scope: (r.scope as string) || existing.scope,
              status: (r.status as string) || existing.status,
              startDate: d(r.start_date as string) ?? existing.startDate,
              dueDate: d(r.due_date as string) ?? existing.dueDate,
              crew: (r.crew as string) || existing.crew,
              amount: r.amount !== undefined ? Number(r.amount) : existing.amount,
              paymentStatus: (r.payment_status as string) || existing.paymentStatus,
              nextAction: (r.next_action as string) || existing.nextAction,
              blockers: (r.blockers as string) || existing.blockers,
            },
          });
          result.updated++;
          if (cid) result.linked++;
        } else {
          await prisma.job.create({
            data: {
              id: crypto.randomUUID(),
              externalId: extId || null,
              customerId: cid || null,
              title: String(r.title || "Untitled"),
              address: r.address as string || null,
              scope: r.scope as string || null,
              status: r.status as string || "scheduled",
              startDate: d(r.start_date as string),
              dueDate: d(r.due_date as string),
              crew: r.crew as string || null,
              amount: r.amount ? Number(r.amount) : null,
              paymentStatus: r.payment_status as string || "unpaid",
              nextAction: r.next_action as string || null,
              blockers: r.blockers as string || null,
              source: "imported",
            },
          });
          result.created++;
          if (cid) result.linked++;
        }
      } else if (target === "invoices") {
        const cid = r.customer_id as string | undefined;
        const existing = extId ? await prisma.invoice.findFirst({ where: { externalId: extId } }) : null;
        if (existing) {
          await prisma.invoice.update({
            where: { id: existing.id },
            data: {
              customerId: cid || existing.customerId,
              invoiceNumber: (r.invoice_number as string) || existing.invoiceNumber,
              amount: r.amount !== undefined ? Number(r.amount) : existing.amount,
              amountPaid: r.amount_paid !== undefined ? Number(r.amount_paid) : existing.amountPaid,
              dueDate: d(r.due_date as string) ?? existing.dueDate,
              status: (r.status as string) || existing.status,
              notes: (r.notes as string) || existing.notes,
              unlinkedName: (r.unlinked_name as string) || existing.unlinkedName,
            },
          });
          result.updated++;
          if (cid) result.linked++;
        } else {
          await prisma.invoice.create({
            data: {
              id: crypto.randomUUID(),
              externalId: extId || null,
              customerId: cid || null,
              invoiceNumber: r.invoice_number as string || null,
              amount: r.amount ? Number(r.amount) : 0,
              amountPaid: r.amount_paid ? Number(r.amount_paid) : 0,
              dueDate: d(r.due_date as string),
              status: r.status as string || "sent",
              notes: r.notes as string || null,
              unlinkedName: r.unlinked_name as string || null,
              source: "imported",
            },
          });
          result.created++;
          if (cid) result.linked++;
          else result.unlinked++;
        }
      } else if (target === "leads") {
        const existing = extId ? await prisma.lead.findFirst({ where: { externalId: extId } }) : null;
        if (existing) {
          await prisma.lead.update({
            where: { id: existing.id },
            data: {
              name: String(r.name || existing.name),
              source: (r.source as string) || existing.source,
              phone: (r.phone as string) || existing.phone,
              email: (r.email as string) || existing.email,
              serviceNeeded: (r.service_needed as string) || existing.serviceNeeded,
              status: (r.status as string) || existing.status,
              estimatedValue: r.estimated_value !== undefined ? Number(r.estimated_value) : existing.estimatedValue,
              nextFollowUp: d(r.next_follow_up as string) ?? existing.nextFollowUp,
              notes: (r.notes as string) || existing.notes,
            },
          });
          result.updated++;
        } else {
          await prisma.lead.create({
            data: {
              id: crypto.randomUUID(),
              externalId: extId || null,
              name: String(r.name || "Unnamed"),
              source: r.source as string || null,
              phone: r.phone as string || null,
              email: r.email as string || null,
              serviceNeeded: r.service_needed as string || null,
              status: r.status as string || "new",
              estimatedValue: r.estimated_value ? Number(r.estimated_value) : null,
              nextFollowUp: d(r.next_follow_up as string),
              notes: r.notes as string || null,
            },
          });
          result.created++;
        }
      }
    } catch (e) {
      console.error("Import row error:", e);
      result.skippedErr++;
    }
  }

  await prisma.auditLog.create({
    data: { actor: "lenny", action: "imported", payload: JSON.stringify({ target, ...result }) },
  });

  return NextResponse.json(result);
}
